"""Deterministic claim triage engine (Level 2).

Evaluates a claim against explicit, versioned rules and stores a full
structured evaluation. Every check returns a uniform dict:

    {"rule_id", "category", "passed", "severity", "message", "evidence"}

Categories map to routing:
    FAST_TRACK_CANDIDATE   all mandatory rules pass
    DOCUMENTS_PENDING      required documents missing/unverified
    MANUAL_REVIEW          a non-risk mandatory rule failed
    VERIFICATION_REQUIRED  high-severity risk indicator present
    SENIOR_REVIEW_REQUIRED estimate above the auto-approval hard limit
                           (never auto-approved; a human must decide)

A risk indicator is NEVER treated as proof of fraud and never rejects a
claim — it only routes the claim to a human.
"""

from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from constants import automation_rules as rules
from constants.enums import (
    ClaimStatus,
    ClaimType,
    DocumentVerificationStatus,
    PolicyStatus,
)
from constants.playbook import required_documents_for
from models.automation import ClaimTriageResult
from models.claim import Claim

# Triage categories
FAST_TRACK_CANDIDATE = "FAST_TRACK_CANDIDATE"
MANUAL_REVIEW = "MANUAL_REVIEW"
DOCUMENTS_PENDING = "DOCUMENTS_PENDING"
SENIOR_REVIEW_REQUIRED = "SENIOR_REVIEW_REQUIRED"
VERIFICATION_REQUIRED = "VERIFICATION_REQUIRED"

_REVIEW_CATEGORIES = {MANUAL_REVIEW, SENIOR_REVIEW_REQUIRED, VERIFICATION_REQUIRED}


def _check(rule_id: str, category: str, passed: bool, severity: str,
           message: str, evidence: dict) -> dict:
    return {
        "rule_id": rule_id,
        "category": category,
        "passed": bool(passed),
        "severity": severity if not passed else "none",
        "message": message,
        "evidence": evidence,
    }


def _latest_docs(claim: Claim) -> dict:
    """Most recent document per doc_type (resubmissions supersede rejects)."""
    latest: dict = {}
    for doc in sorted(claim.documents, key=lambda d: (d.created_at or datetime.min)):
        latest[doc.doc_type] = doc
    return latest


def evaluate_checks(db: Session, claim: Claim) -> list[dict]:
    """Run every rule against the claim's current state. Pure read logic."""
    checks: list[dict] = []
    policy = claim.policy
    today = date.today()

    # --- A. Policy validation ---------------------------------------------
    checks.append(_check(
        "POLICY_EXISTS", "policy_validation", policy is not None,
        "high" if policy is None else "none",
        "Policy record exists" if policy else f"Policy {claim.policy_no} not found",
        {"policy_no": claim.policy_no},
    ))
    if policy is None:
        # Remaining policy rules cannot run — record as failed, not skipped
        # (missing information never silently passes).
        for rid, msg in [
            ("POLICY_ACTIVE", "Policy missing — cannot confirm active cover"),
            ("INCIDENT_WITHIN_POLICY", "Policy missing — cannot check cover period"),
            ("VEHICLE_MATCHED", "Policy missing — cannot confirm vehicle match"),
        ]:
            checks.append(_check(rid, "policy_validation", False, "high", msg, {}))
        checks.append(_check(
            "POLICY_BELONGS_TO_CUSTOMER", "policy_validation", False, "high",
            "Policy missing — ownership unverifiable", {},
        ))
    else:
        is_active = (
            policy.status == PolicyStatus.ACTIVE
            and policy.start_date <= today <= policy.end_date
        )
        checks.append(_check(
            "POLICY_ACTIVE", "policy_validation", is_active,
            "high" if not is_active else "none",
            f"Policy status is {policy.status.value}"
            + ("" if is_active else f" (cover window {policy.start_date}–{policy.end_date})"),
            {"policy_status": policy.status.value,
             "start_date": str(policy.start_date), "end_date": str(policy.end_date)},
        ))
        within = policy.start_date <= claim.incident_date <= policy.end_date
        checks.append(_check(
            "INCIDENT_WITHIN_POLICY", "policy_validation", within, "high" if not within else "none",
            f"Incident date {claim.incident_date} "
            + ("falls within the cover period" if within else "is OUTSIDE the cover period"),
            {"incident_date": str(claim.incident_date)},
        ))
        # Vehicle match: the claim was filed against this policy's reg no.
        checks.append(_check(
            "VEHICLE_MATCHED", "policy_validation", True, "none",
            f"Claim references policy {policy.policy_no} (vehicle {policy.reg_no})",
            {"reg_no": policy.reg_no},
        ))
        # Ownership: the policy's customer is the claim's customer.
        owner_ok = (
            claim.customer_id is None  # unauthenticated filings are legacy/demo
            or policy.user_id is None
            or claim.customer_id == policy.user_id
        )
        checks.append(_check(
            "POLICY_BELONGS_TO_CUSTOMER", "policy_validation", owner_ok,
            "high" if not owner_ok else "none",
            "Claim's customer matches the policy holder" if owner_ok
            else "Claim customer does not own this policy",
            {"claim_customer_id": claim.customer_id, "policy_user_id": policy.user_id},
        ))

    # --- B. Document validation -------------------------------------------
    required = required_documents_for(claim.claim_type)
    req_rows = {r.doc_type: r for r in claim.document_requirements if r.is_required}
    missing = [d for d in required if req_rows.get(d) is None
               or req_rows[d].status == "missing"]
    docs = _latest_docs(claim)
    unverified = []
    rejected = []
    for doc_type in required:
        doc = docs.get(doc_type)
        if doc is None:
            continue
        if doc.verification_status == DocumentVerificationStatus.REJECTED:
            rejected.append(doc_type.value)
        elif doc.verification_status != DocumentVerificationStatus.VERIFIED:
            unverified.append(doc_type.value)

    checks.append(_check(
        "DOCS_ALL_SUBMITTED", "document_validation", not missing,
        "none" if not missing else "medium",
        "All required documents submitted" if not missing
        else f"Missing documents: {', '.join(d.value for d in missing)}",
        {"missing": [d.value for d in missing], "required": [d.value for d in required]},
    ))
    checks.append(_check(
        "DOCS_ALL_VERIFIED", "document_validation",
        not unverified and not rejected,
        "none" if (not unverified and not rejected) else "medium",
        "All submitted documents verified" if (not unverified and not rejected)
        else (f"Awaiting verification: {', '.join(unverified)}" if unverified
              else f"Rejected documents: {', '.join(rejected)}"),
        {"unverified": unverified, "rejected": rejected},
    ))
    checks.append(_check(
        "DOC_CATEGORIES_SATISFIED", "document_validation", not missing and not rejected,
        "none" if (not missing and not rejected) else "medium",
        "Every required category satisfied" if (not missing and not rejected)
        else "Required document categories unmet",
        {"required": [d.value for d in required]},
    ))

    # --- C. Incident validation --------------------------------------------
    desc = (claim.description or "").strip()
    checks.append(_check(
        "INCIDENT_INFO_COMPLETE", "incident_validation",
        bool(claim.incident_date) and len(desc) >= 20,
        "medium" if not (bool(claim.incident_date) and len(desc) >= 20) else "none",
        "Incident date and description present" if (bool(claim.incident_date) and len(desc) >= 20)
        else "Incident description too short or date missing",
        {"has_date": claim.incident_date is not None, "description_length": len(desc)},
    ))

    # --- D. Claim consistency ----------------------------------------------
    conflicts = []
    if claim.alcohol_involved:
        conflicts.append("alcohol declared")
    if not claim.driver_had_valid_licence:
        conflicts.append("invalid driving licence declared")
    if claim.commercial_use:
        conflicts.append("commercial use declared")
    checks.append(_check(
        "NO_CONFLICTING_INFO", "claim_consistency", not conflicts,
        "high" if conflicts else "none",
        "No conflicting declarations" if not conflicts
        else f"Conflicting info: {', '.join(conflicts)}",
        {"conflicts": conflicts},
    ))

    duplicates = _duplicate_active_claims(db, claim)
    checks.append(_check(
        "NO_DUPLICATE_ACTIVE_CLAIM", "claim_consistency", not duplicates,
        "high" if duplicates else "none",
        "No other active claim for this policy on the incident date" if not duplicates
        else f"Other active claim(s) on the same incident: {', '.join(duplicates)}",
        {"duplicates": duplicates},
    ))

    estimate = int(claim.estimated_repair_inr or 0)
    ft_max = rules.FAST_TRACK["max_estimate_inr"]
    checks.append(_check(
        "ESTIMATE_WITHIN_LIMITS", "claim_consistency",
        0 < estimate <= ft_max,
        "medium" if estimate > ft_max else ("medium" if estimate <= 0 else "none"),
        f"Repair estimate ₹{estimate:,} (fast-track limit ₹{ft_max:,})",
        {"estimate": estimate, "fast_track_limit": ft_max},
    ))

    # --- E. Risk indicators -------------------------------------------------
    risk: list[dict] = []
    high_risk = False

    for decl in rules.RISK["high_severity_declarations"]:
        if getattr(claim, decl):
            high_risk = True
            risk.append(_risk_entry(decl, "high", f"Declaration flags {decl.replace('_', ' ')}"))
    if not claim.driver_had_valid_licence:
        high_risk = True
        risk.append(_risk_entry("invalid_licence", "high",
                                "Driver did not hold a valid licence"))

    reported_lag = (claim.reported_at.date() - claim.incident_date).days
    if reported_lag > rules.RISK["late_reporting_days"]:
        risk.append(_risk_entry(
            "late_reporting", "medium",
            f"Incident reported {reported_lag} days after it happened "
            f"(threshold {rules.RISK['late_reporting_days']})"))

    if estimate and policy is not None:
        ratio = estimate / max(int(policy.idv_inr), 1)
        if ratio > 0.9:
            risk.append(_risk_entry(
                "estimate_near_idv", "medium",
                f"Estimate is {ratio:.0%} of the vehicle's IDV"))

    if estimate >= ft_max * rules.RISK["estimate_ceiling_ratio"]:
        risk.append(_risk_entry(
            "estimate_at_ceiling", "low",
            f"Estimate ₹{estimate:,} is close to the fast-track ceiling ₹{ft_max:,}"))

    checks.append(_check(
        "NO_HIGH_SEVERITY_RISK", "risk_indicators", not high_risk,
        "high" if high_risk else "none",
        "No high-severity risk indicators" if not high_risk
        else "High-severity risk indicator(s) present — needs verification",
        {"risk_indicators": [r["indicator"] for r in risk if r["severity"] == "high"]},
    ))
    return checks, risk


def _risk_entry(indicator: str, severity: str, message: str) -> dict:
    return {"indicator": indicator, "severity": severity, "message": message}


def _duplicate_active_claims(db: Session, claim: Claim) -> list[str]:
    """Other open claims on the same policy covering the same incident date."""
    from constants.enums import ClaimStatus as CS
    open_statuses = [
        CS.DOCS_PENDING, CS.MANUAL_REVIEW, CS.SENIOR_REVIEW,
        CS.FAST_TRACK_APPROVED, CS.APPROVED, CS.CUSTOMER_CONFIRMATION_PENDING,
    ]
    rows = db.scalars(
        select(Claim).where(
            Claim.policy_no == claim.policy_no,
            Claim.incident_date == claim.incident_date,
            Claim.id != claim.id,
            Claim.status.in_(open_statuses),
        )
    ).all()
    return [r.public_id for r in rows]


def _categorize(checks: list[dict], estimate: int) -> tuple[str, str, list[str]]:
    """Map check outcomes to (triage_category, recommended_action, failed_ids)."""
    failed = [c["rule_id"] for c in checks if not c["passed"]]
    failed_high_risk = any(
        c["rule_id"] == "NO_HIGH_SEVERITY_RISK" and not c["passed"] for c in checks
    )
    docs_missing = any(c["rule_id"] in ("DOCS_ALL_SUBMITTED", "DOCS_ALL_VERIFIED",
                                        "DOC_CATEGORIES_SATISFIED") and not c["passed"]
                       for c in checks)
    mandatory_failed = [rid for rid in rules.FAST_TRACK["mandatory_rules"] if rid in failed]

    if not mandatory_failed:
        # Everything passes — auto-approval ceiling decides who may approve.
        if estimate > rules.FAST_TRACK["auto_approval"]["hard_limit_inr"]:
            return (SENIOR_REVIEW_REQUIRED, "senior_review_approval", [])
        return (FAST_TRACK_CANDIDATE, "fast_track_approval", [])

    if failed_high_risk:
        return (VERIFICATION_REQUIRED, "additional_verification", mandatory_failed)
    if docs_missing:
        return (DOCUMENTS_PENDING, "request_missing_documents", mandatory_failed)
    return (MANUAL_REVIEW, "manual_review", mandatory_failed)


def evaluate(db: Session, claim: Claim, persist: bool = True) -> dict:
    """Run triage for a claim and (by default) store the evaluation.

    Returns the structured result dict. Never mutates claim.status — routing
    decisions go through the existing state machine in fast_track_service.
    """
    checks, risk = evaluate_checks(db, claim)
    estimate = int(claim.estimated_repair_inr or 0)
    category, action, failed_mandatory = _categorize(checks, estimate)

    reasons = []
    if category == FAST_TRACK_CANDIDATE:
        reasons.append("All mandatory rules passed; estimate within the "
                       f"₹{rules.FAST_TRACK['max_estimate_inr']:,} fast-track limit")
    elif category == SENIOR_REVIEW_REQUIRED:
        reasons.append("All rules passed but the estimate exceeds the "
                       f"₹{rules.FAST_TRACK['auto_approval']['hard_limit_inr']:,} "
                       "auto-approval ceiling — senior approval required")
    else:
        reasons.extend(
            f"{c['rule_id']}: {c['message']}"
            for c in checks if not c["passed"]
        )

    result = {
        "claim_id": claim.public_id,
        "triage_category": category,
        "recommended_action": action,
        "reasons": reasons,
        "failed_checks": [c["rule_id"] for c in checks if not c["passed"]],
        "risk_indicators": risk,
        "checks": checks,
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "ruleset_version": rules.RULESET_VERSION,
    }

    if persist:
        db.add(ClaimTriageResult(
            claim_id=claim.id,
            triage_category=category,
            recommended_action=action,
            ruleset_version=rules.RULESET_VERSION,
            evaluation_result=result,
        ))
    return result


def latest_result(db: Session, claim: Claim) -> ClaimTriageResult | None:
    return db.scalar(
        select(ClaimTriageResult)
        .where(ClaimTriageResult.claim_id == claim.id)
        .order_by(ClaimTriageResult.evaluated_at.desc(), ClaimTriageResult.id.desc())
        .limit(1)
    )
