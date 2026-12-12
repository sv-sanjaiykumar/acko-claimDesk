"""Level 2 automation: triage results, decisions, payout history, SLA tracking.

Empty new tables only — no existing table is touched.

Revision ID: e1a2b3c4d5f6
Revises: d9f0c82e3a61
Create Date: 2026-12-12
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "e1a2b3c4d5f6"
down_revision = "d9f0c82e3a61"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "claim_triage_results",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("claim_id", sa.Integer(),
                  sa.ForeignKey("claims.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("triage_category", sa.String(40), nullable=False, index=True),
        sa.Column("recommended_action", sa.String(60), nullable=False),
        sa.Column("ruleset_version", sa.String(20), nullable=False),
        sa.Column("evaluation_result", JSONB, nullable=False),
        sa.Column("evaluated_at", sa.DateTime(timezone=True), server_default=sa.func.now(),
                  nullable=False),
    )

    op.create_table(
        "claim_automation_decisions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("claim_id", sa.Integer(),
                  sa.ForeignKey("claims.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("decision_type", sa.String(40), nullable=False, index=True),
        sa.Column("decision_source", sa.String(10), nullable=False),
        sa.Column("decision_status", sa.String(20), nullable=False),
        sa.Column("reason", sa.Text()),
        sa.Column("ruleset_version", sa.String(20), nullable=False),
        sa.Column("authorized_by", sa.Integer(), sa.ForeignKey("users.id")),
        sa.Column("decision_data", JSONB),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(),
                  nullable=False),
    )

    op.create_table(
        "payout_calculations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("claim_id", sa.Integer(),
                  sa.ForeignKey("claims.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("repair_estimate", sa.Numeric(12, 2)),
        sa.Column("deductible", sa.Numeric(12, 2)),
        sa.Column("depreciation", sa.Numeric(12, 2)),
        sa.Column("coverage_limit", sa.Numeric(12, 2)),
        sa.Column("estimated_payout", sa.Numeric(12, 2)),
        sa.Column("calculation_breakdown", JSONB),
        sa.Column("calculation_version", sa.String(20), nullable=False),
        sa.Column("requires_manual_review", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(),
                  nullable=False),
    )

    op.create_table(
        "sla_tracking",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("claim_id", sa.Integer(),
                  sa.ForeignKey("claims.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("workflow_stage", sa.String(40), nullable=False, index=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deadline_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True)),
        sa.Column("sla_status", sa.String(20), nullable=False, server_default="running",
                  index=True),
        sa.Column("escalated_at", sa.DateTime(timezone=True)),
        sa.Column("warned_at", sa.DateTime(timezone=True)),
        sa.Column("context", JSONB),
    )

    op.create_table(
        "automation_run_state",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("run_key", sa.String(120), nullable=False, unique=True, index=True),
        sa.Column("action", sa.String(40), nullable=False),
        sa.Column("result", sa.String(40)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(),
                  nullable=False),
    )


def downgrade() -> None:
    op.drop_table("automation_run_state")
    op.drop_table("sla_tracking")
    op.drop_table("payout_calculations")
    op.drop_table("claim_automation_decisions")
    op.drop_table("claim_triage_results")
