"""Theft claims have no garage — claims.garage_code becomes nullable.

A stolen car is not repaired, so the filing wizard drops the garage step and
the claim stores no garage reference.

Revision ID: c7e5a94b1f20
Revises: b8d3f21c74e5
Create Date: 2026-12-12
"""

from alembic import op

revision = "c7e5a94b1f20"
down_revision = "b8d3f21c74e5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("claims", "garage_code", nullable=True)


def downgrade() -> None:
    # Only safe when no theft claims (NULL garages) exist.
    op.alter_column("claims", "garage_code", nullable=False)
