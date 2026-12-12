"""Deterministic payout estimation (Level 2).

Decimal arithmetic only — never float. All terms come from the policy row or
the versioned ruleset; a missing term routes the claim to manual review
instead of being silently treated as zero. The estimate is stored as history
(never overwritten) and, when the claim is approved, surfaced on
claim.estimated_payable_inr.

The customer sees only the approved amount — never this breakdown or any
internal calculation.
"""

from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy.orm import Session

from constants import automation_rules as rules
from models.automation import PayoutCalculation
from models.claim import Claim

TWO_PLACES = Decimal("0.01")


def _pct(rate: int) -> Decimal:
    return Decimal(rate) / Decimal(100)


def calculate_breakdown(claim: Claim) -> tuple[dict | None, list[dict]]:
    """Pure calculation. Returns (result_dict|None, breakdown_lines).

    result_dict is None when a required policy term is missing — that yields
    a requires_manual_review record instead of a guessed number.
    """
    breakdown: list[dict] = []
    policy = claim.policy

    estimate = Decimal(int(claim.estimated_repair_inr or 0))
    breakdown.append({
        "step": "repair_estimate",
        "amount": str(estimate),
        "explanation": "Approved repair estimate total from submitted lines",
    })

    if policy is None:
        return None, breakdown + [{
            "step": "error",
            "explanation": "Policy record missing — payout cannot be computed",
        }]

    # Coverage limit: the policy's insured declared value.
    coverage_limit = Decimal(int(policy.idv_inr or 0))
    if coverage_limit <= 0:
        return None, breakdown + [{
            "step": "error",
            "explanation": "Policy IDV missing or zero — payout cannot be computed",
        }]
    breakdown.append({
        "step": "coverage_limit",
        "amount": str(coverage_limit),
        "explanation": f"Policy IDV for {policy.reg_no} caps the payable amount",
    })

    # Deductible: configured per claim type; absent config -> manual review.
    ded_config = rules.PAYOUT["deductible_inr"].get(claim.claim_type.value)
    if ded_config is None:
        return None, breakdown + [{
            "step": "error",
            "explanation": f"No deductible configured for claim type "
                           f"'{claim.claim_type.value}' — manual review required",
        }]
    deductible = Decimal(ded_config)
    if deductible:
        breakdown.append({
            "step": "deductible",
            "amount": str(-deductible),
            "explanation": f"Standard deductible for {claim.claim_type.value} claims",
        })

    # Depreciation per estimate line by part material. Zero-dep add-on waives
    # it for all parts except those explicitly excluded (glass).
    depreciation = Decimal("0")
    dep_lines = []
    zero_dep = bool(policy.zero_dep_addon)
    for line in claim.estimate_lines:
        line_total = Decimal(int(line.line_total_inr or 0))
        part = (line.part_type or "").lower()
        rate = rules.PAYOUT["depreciation_percent"].get(part)
        if rate is None:
            # Unknown material: cannot compute depreciation deterministically.
            return None, breakdown + [{
                "step": "error",
                "explanation": f"Estimate line '{line.item}' has unknown part type "
                               f"'{line.part_type}' — manual review required",
            }]
        applicable = "0" if (zero_dep and part not in rules.PAYOUT["zero_dep_excluded_parts"]) \
            else str(rate)
        line_dep = (line_total * _pct(int(applicable))).quantize(TWO_PLACES, ROUND_HALF_UP)
        depreciation += line_dep
        dep_lines.append({
            "item": line.item, "part_type": part,
            "amount": str(line_total), "depreciation_percent": applicable,
            "depreciation_amount": str(line_dep),
        })
    if dep_lines:
        breakdown.append({
            "step": "depreciation",
            "amount": str(-depreciation),
            "explanation": "Applied per part material"
                           + (" (zero-dep add-on waives most parts)" if zero_dep else ""),
            "lines": dep_lines,
        })

    # Cap at the coverage limit, then subtract deductible/depreciation.
    capped = min(estimate, coverage_limit)
    if capped < estimate:
        breakdown.append({
            "step": "coverage_cap",
            "amount": str(capped - estimate),
            "explanation": "Estimate exceeded the policy IDV and was capped",
        })
    payout = (capped - deductible - depreciation).quantize(TWO_PLACES, ROUND_HALF_UP)
    if payout < 0:
        payout = Decimal("0")
        breakdown.append({
            "step": "floor",
            "explanation": "Deductions exceeded the payable base — payout floored at ₹0",
        })
    breakdown.append({
        "step": "estimated_payout",
        "amount": str(payout),
        "explanation": "Estimate (capped) − deductible − depreciation",
    })

    return {
        "repair_estimate": estimate,
        "deductible": deductible,
        "depreciation": depreciation,
        "coverage_limit": coverage_limit,
        "estimated_payout": payout,
        "requires_manual_review": False,
    }, breakdown


def calculate_estimate(db: Session, claim: Claim, persist: bool = True) -> dict:
    """Compute (and by default store) the payout estimate for a claim.

    On success also mirrors the amount onto claim.estimated_payable_inr —
    the customer-visible approved-amount field. No float anywhere.
    """
    result, breakdown = calculate_breakdown(claim)
    requires_review = result is None

    if requires_review:
        result = {
            "repair_estimate": Decimal(int(claim.estimated_repair_inr or 0)),
            "deductible": None, "depreciation": None, "coverage_limit": None,
            "estimated_payout": None, "requires_manual_review": True,
        }

    row = PayoutCalculation(
        claim_id=claim.id,
        repair_estimate=result["repair_estimate"],
        deductible=result["deductible"],
        depreciation=result["depreciation"],
        coverage_limit=result["coverage_limit"],
        estimated_payout=result["estimated_payout"],
        calculation_breakdown={"lines": breakdown},
        calculation_version=rules.PAYOUT["calculation_version"],
        requires_manual_review=requires_review,
    )
    if persist:
        db.add(row)
        if not requires_review:
            claim.estimated_payable_inr = result["estimated_payout"]
        db.flush()

    out = dict(result)
    out["calculation_breakdown"] = breakdown
    out["calculation_version"] = rules.PAYOUT["calculation_version"]
    out["claim_id"] = claim.public_id
    # Decimals are not JSON-serialisable — normalise to str/int for transport.
    for key in ("repair_estimate", "deductible", "depreciation",
                "coverage_limit", "estimated_payout"):
        value = out.get(key)
        if value is not None:
            out[key] = int(value) if Decimal(value) == value.to_integral_value() else float(value)
    return out


def latest(db: Session, claim: Claim) -> PayoutCalculation | None:
    from sqlalchemy import select
    return db.scalar(
        select(PayoutCalculation)
        .where(PayoutCalculation.claim_id == claim.id)
        .order_by(PayoutCalculation.created_at.desc(), PayoutCalculation.id.desc())
        .limit(1)
    )
