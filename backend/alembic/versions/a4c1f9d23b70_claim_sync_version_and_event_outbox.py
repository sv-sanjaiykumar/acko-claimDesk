"""Claim synchronization: version column + event outbox.

- claims.version: optimistic concurrency for two-writer protection.
- event_outbox: transactional outbox. Rows are inserted in the SAME database
  transaction as the change they announce, then delivered to WebSocket
  subscribers after commit. A failed delivery never invalidates the change.
"""

import sqlalchemy as sa
from alembic import op

revision = "a4c1f9d23b70"
down_revision = "67b84b47a5a8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "claims",
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
    )

    op.create_table(
        "event_outbox",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "claim_id",
            sa.Integer(),
            sa.ForeignKey("claims.id", ondelete="CASCADE"),
            index=True,
            nullable=False,
        ),
        # Public claim id, so consumers never need to join claims to route.
        sa.Column("claim_public_id", sa.String(20), nullable=False),
        sa.Column("event_type", sa.String(40), nullable=False),
        sa.Column("entity_id", sa.String(40)),
        sa.Column("message", sa.Text),
        # customer | ops | all — mirrors EventVisibility values.
        sa.Column("audience", sa.String(20), nullable=False, default="all"),
        sa.Column("payload", sa.Text),  # optional JSON blob (metadata only)
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("delivered_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_event_outbox_undelivered", "event_outbox", ["claim_id", "delivered_at"])


def downgrade() -> None:
    op.drop_index("ix_event_outbox_undelivered", table_name="event_outbox")
    op.drop_table("event_outbox")
    op.drop_column("claims", "version")
