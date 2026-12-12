"""Automation models — triage results, decisions, payout history, SLA tracking.

These tables are append-only evidence stores: every evaluation/decision keeps
its row (history is never overwritten), so any automated outcome can be
explained after the fact.
"""

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from constants.enums import ClaimStatus


class ClaimTriageResult(Base):
    """One run of the deterministic triage engine for a claim."""

    __tablename__ = "claim_triage_results"

    id: Mapped[int] = mapped_column(primary_key=True)
    claim_id: Mapped[int] = mapped_column(
        ForeignKey("claims.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # FAST_TRACK_CANDIDATE / MANUAL_REVIEW / DOCUMENTS_PENDING /
    # SENIOR_REVIEW_REQUIRED / VERIFICATION_REQUIRED
    triage_category: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    recommended_action: Mapped[str] = mapped_column(String(60), nullable=False)
    ruleset_version: Mapped[str] = mapped_column(String(20), nullable=False)
    # Full evaluation: {"checks": [ {rule_id, category, passed, severity,
    # message, evidence}, ... ], "reasons": [...], "risk_indicators": [...]}
    evaluation_result: Mapped[dict] = mapped_column(JSONB, nullable=False)
    evaluated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    claim: Mapped["Claim"] = relationship()  # noqa: F821


class AutomationDecision(Base):
    """An automated or ops-authorized decision (fast-track, payout, escalation).

    decision_source: "system" (rule engine) or "ops" (employee authorized).
    decision_status: "executed" / "recommended" / "blocked".
    """

    __tablename__ = "claim_automation_decisions"

    id: Mapped[int] = mapped_column(primary_key=True)
    claim_id: Mapped[int] = mapped_column(
        ForeignKey("claims.id", ondelete="CASCADE"), index=True, nullable=False
    )
    decision_type: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    decision_source: Mapped[str] = mapped_column(String(10), nullable=False)
    decision_status: Mapped[str] = mapped_column(String(20), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text)
    ruleset_version: Mapped[str] = mapped_column(String(20), nullable=False)
    # Ops employee who authorized the decision, when applicable.
    authorized_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    # Eligibility evidence snapshot (passed/failed rule ids at decision time).
    decision_data: Mapped[dict | None] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    claim: Mapped["Claim"] = relationship()  # noqa: F821
    authorizer: Mapped["User | None"] = relationship()  # noqa: F821


class PayoutCalculation(Base):
    """One payout estimate run (history; never overwritten)."""

    __tablename__ = "payout_calculations"

    id: Mapped[int] = mapped_column(primary_key=True)
    claim_id: Mapped[int] = mapped_column(
        ForeignKey("claims.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # All money columns are NUMERIC — Decimal in, Decimal out, never float.
    repair_estimate: Mapped[int | None] = mapped_column(Numeric(12, 2))
    deductible: Mapped[int | None] = mapped_column(Numeric(12, 2))
    depreciation: Mapped[int | None] = mapped_column(Numeric(12, 2))
    coverage_limit: Mapped[int | None] = mapped_column(Numeric(12, 2))
    estimated_payout: Mapped[int | None] = mapped_column(Numeric(12, 2))
    calculation_breakdown: Mapped[dict | None] = mapped_column(JSONB)
    calculation_version: Mapped[str] = mapped_column(String(20), nullable=False)
    # True when a term was missing/unusual and an authorized review is needed.
    requires_manual_review: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    claim: Mapped["Claim"] = relationship()  # noqa: F821


class SlaTracking(Base):
    """One SLA clock for a claim's workflow stage.

    Rows are created when a stage starts and completed when the claim leaves
    the stage. breached/escalated state is updated by the monitor job only —
    expiry never changes claim status by itself.
    """

    __tablename__ = "sla_tracking"

    id: Mapped[int] = mapped_column(primary_key=True)
    claim_id: Mapped[int] = mapped_column(
        ForeignKey("claims.id", ondelete="CASCADE"), index=True, nullable=False
    )
    workflow_stage: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    deadline_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # "running" / "completed" / "breached"
    sla_status: Mapped[str] = mapped_column(String(20), default="running", index=True)
    escalated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    warned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # e.g. {"target_hours": 24, "claim_type": "accident"}
    context: Mapped[dict | None] = mapped_column(JSONB)

    claim: Mapped["Claim"] = relationship()  # noqa: F821


class AutomationRunState(Base):
    """Idempotency ledger for scheduled/retried automation actions.

    A row with the same (run_key) is never executed twice — the monitor job
    and notification writers check-or-insert inside their transaction.
    """

    __tablename__ = "automation_run_state"

    id: Mapped[int] = mapped_column(primary_key=True)
    run_key: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    # SLA_WARNING / SLA_BREACH / NOTIFICATION / FAST_TRACK ...
    action: Mapped[str] = mapped_column(String(40), nullable=False)
    result: Mapped[str | None] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
