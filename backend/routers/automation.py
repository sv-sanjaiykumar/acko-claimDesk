"""Automation endpoints — triage, fast-track, payout, SLA, rules.

Security model:
- everything here requires a signed-in user;
- internal automation data (risk indicators, rule checks, breakdowns) is
  OPS-ONLY — customers never see it;
- status mutations still run through claim_service's state machine with
  expected_version protection (409 on conflict).
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.auth_deps import get_current_user, require_ops
from app.dependencies import get_db
from constants.enums import ClaimStatus
from models.automation import (
    AutomationDecision,
    ClaimTriageResult,
    PayoutCalculation,
)
from models.claim import Claim
from models.user import User
from repositories.claim_repository import ClaimRepository
from schemas.claim_schema import ClaimResponse
from services import (
    fast_track_service,
    payout_service,
    sla_service,
    triage_service,
)

router = APIRouter(prefix="/api/automation", tags=["automation"])


def _claim_or_404(db: Session, claim_id: str) -> Claim:
    claim = ClaimRepository(db).get_by_public_id(claim_id)
    if claim is None:
        raise HTTPException(status_code=404, detail=f"Claim {claim_id} not found")
    return claim


def _forbid_customer_claim(claim: Claim, user: User) -> None:
    """Customers may only touch their own claims' automation endpoints."""
    if user.role == "ops":
        return
    if claim.customer_id != user.id:
        raise HTTPException(status_code=403, detail="This claim belongs to another customer")


class FastTrackRequest(BaseModel):
    """Ops authorization to fast-track (customer requests are rejected)."""
    expected_version: int | None = Field(default=None)


class FastTrackResponse(BaseModel):
    claim_id: str
    status: str
    decision_source: str
    estimated_payout: int | None = None
    note: str


@router.post("/claims/{claim_id}/evaluate", response_model=dict)
def evaluate_claim(claim_id: str, db: Session = Depends(get_db),
                   _ops: User = Depends(require_ops)) -> dict:
    """Run the deterministic triage engine and store the evaluation (ops)."""
    claim = _claim_or_404(db, claim_id)
    result = triage_service.evaluate(db, claim, persist=True)
    db.commit()
    return result


@router.get("/claims/{claim_id}/result", response_model=dict)
def triage_result(claim_id: str, db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)) -> dict:
    """Latest triage result. Ops only — risk data never reaches customers."""
    claim = _claim_or_404(db, claim_id)
    if user.role != "ops":
        raise HTTPException(status_code=403,
                            detail="Triage details are internal to the ops team")
    row = triage_service.latest_result(db, claim)
    if row is None:
        raise HTTPException(status_code=404, detail="Claim has not been evaluated yet")
    return row.evaluation_result


@router.get("/fast-track/queue", response_model=dict)
def fast_track_queue(db: Session = Depends(get_db),
                     _ops: User = Depends(require_ops)) -> dict:
    """Claims currently recommended for fast-track (candidate decisions)."""
    rows = list(db.scalars(
        select(Claim).join(AutomationDecision, AutomationDecision.claim_id == Claim.id)
        .where(AutomationDecision.decision_type == "FAST_TRACK",
               AutomationDecision.decision_status == "recommended",
               Claim.status == ClaimStatus.MANUAL_REVIEW)
        .order_by(AutomationDecision.created_at.desc())
    ))
    items = []
    for claim in rows:
        triage = triage_service.latest_result(db, claim)
        items.append({
            "claim_id": claim.public_id,
            "customer": (claim.customer.full_name if claim.customer
                         else claim.policy.holder_first_name),
            "vehicle": f"{claim.policy.make_model} ({claim.policy.reg_no})",
            "estimate_inr": int(claim.estimated_repair_inr or 0),
            "triage_category": triage.triage_category if triage else None,
            "reasons": (triage.evaluation_result.get("reasons", []) if triage else []),
        })
    return {"claims": items, "total": len(items)}


@router.post("/claims/{claim_id}/fast-track", response_model=FastTrackResponse)
def fast_track(claim_id: str, payload: FastTrackRequest,
               db: Session = Depends(get_db),
               user: User = Depends(get_current_user)) -> FastTrackResponse:
    """Authorize the fast-track workflow.

    Ops confirms a recommendation (or fast-tracks directly). Customers cannot
    call this. Honors expected_version for concurrent-update protection.
    """
    if user.role != "ops":
        raise HTTPException(status_code=403, detail="Only ops can authorize fast-track")
    claim = _claim_or_404(db, claim_id)
    if payload.expected_version is not None and payload.expected_version != claim.version:
        raise HTTPException(status_code=409,
                            detail="Claim was modified by someone else — reload and retry")
    try:
        result = fast_track_service.confirm_by_ops(db, claim, user)
    except fast_track_service.FastTrackNotAllowedError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return FastTrackResponse(
        claim_id=claim.public_id,
        status=claim.status.value,
        decision_source="ops",
        estimated_payout=result["payout"]["estimated_payout"],
        note=result["note"],
    )


@router.post("/claims/{claim_id}/recalculate-payout", response_model=dict)
def recalculate_payout(claim_id: str, db: Session = Depends(get_db),
                       _ops: User = Depends(require_ops)) -> dict:
    """Recompute the payout estimate from current inputs (ops)."""
    claim = _claim_or_404(db, claim_id)
    result = payout_service.calculate_estimate(db, claim, persist=True)
    db.commit()
    return result


@router.get("/claims/{claim_id}/payout", response_model=dict)
def payout_detail(claim_id: str, db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)) -> dict:
    """Latest payout calculation.

    Ops sees the full breakdown; customers (own claims) get only the
    approved amount and confirmation status — never internal calculations.
    """
    claim = _claim_or_404(db, claim_id)
    _forbid_customer_claim(claim, user)
    row = payout_service.latest(db, claim)
    if row is None:
        raise HTTPException(status_code=404, detail="No payout calculation yet")
    if user.role == "ops":
        return {
            "claim_id": claim.public_id,
            "repair_estimate": int(row.repair_estimate or 0),
            "deductible": int(row.deductible or 0) if row.deductible is not None else None,
            "depreciation": int(row.depreciation or 0) if row.depreciation is not None else None,
            "coverage_limit": int(row.coverage_limit or 0) if row.coverage_limit is not None else None,
            "estimated_payout": int(row.estimated_payout or 0)
                                if row.estimated_payout is not None else None,
            "calculation_breakdown": (row.calculation_breakdown or {}).get("lines", []),
            "calculation_version": row.calculation_version,
            "requires_manual_review": row.requires_manual_review,
        }
    return {
        "claim_id": claim.public_id,
        "estimated_payout": int(row.estimated_payout or 0)
                            if row.estimated_payout is not None else None,
        "status": claim.status.value,
    }


@router.get("/sla/overview", response_model=dict)
def sla_overview(db: Session = Depends(get_db),
                 _ops: User = Depends(require_ops)) -> dict:
    """All SLA clocks with states, for the ops SLA dashboard."""
    return sla_service.overview(db)


@router.get("/sla/breaches", response_model=dict)
def sla_breaches(db: Session = Depends(get_db),
                 _ops: User = Depends(require_ops)) -> dict:
    return {"breaches": sla_service.breaches(db)}


@router.get("/rules", response_model=dict)
def automation_rules(_ops: User = Depends(require_ops)) -> dict:
    """The active, versioned ruleset (transparency for ops)."""
    from constants import automation_rules as rules
    return {
        "ruleset_version": rules.RULESET_VERSION,
        "fast_track": rules.FAST_TRACK,
        "risk": rules.RISK,
        "payout": rules.PAYOUT,
        "sla": rules.SLA,
    }


@router.get("/decisions/{claim_id}", response_model=dict)
def decision_history(claim_id: str, db: Session = Depends(get_db),
                     _ops: User = Depends(require_ops)) -> dict:
    """Every automated/authorized decision for a claim (audit view)."""
    claim = _claim_or_404(db, claim_id)
    rows = list(db.scalars(
        select(AutomationDecision)
        .where(AutomationDecision.claim_id == claim.id)
        .order_by(AutomationDecision.created_at.desc(), AutomationDecision.id.desc())
    ))
    return {"claim_id": claim.public_id, "decisions": [
        {
            "id": r.id,
            "decision_type": r.decision_type,
            "decision_source": r.decision_source,
            "decision_status": r.decision_status,
            "reason": r.reason,
            "ruleset_version": r.ruleset_version,
            "authorized_by": r.authorized_by,
            "decision_data": r.decision_data,
            "created_at": r.created_at.isoformat(),
        } for r in rows
    ]}


@router.get("/dashboard", response_model=dict)
def automation_dashboard(db: Session = Depends(get_db),
                         _ops: User = Depends(require_ops)) -> dict:
    """KPI counts for the ops automation dashboard."""
    total_evaluated = db.scalar(select(func.count()).select_from(ClaimTriageResult)) or 0
    by_category: dict[str, int] = {}
    for row in db.execute(
            select(ClaimTriageResult.triage_category,
                   func.count()).group_by(ClaimTriageResult.triage_category)):
        by_category[row[0]] = row[1]
    fast_tracked = db.scalar(select(func.count()).select_from(AutomationDecision)
                             .where(AutomationDecision.decision_type == "FAST_TRACK",
                                    AutomationDecision.decision_status == "executed")) or 0
    auto_approved = db.scalar(select(func.count()).select_from(AutomationDecision)
                              .where(AutomationDecision.decision_type == "AUTO_APPROVAL",
                                     AutomationDecision.decision_source == "system")) or 0
    sla = sla_service.overview(db)
    return {
        "total_evaluated": total_evaluated,
        "by_triage_category": by_category,
        "fast_tracked": fast_tracked,
        "auto_approved": auto_approved,
        "sla": sla["counts"],
    }
