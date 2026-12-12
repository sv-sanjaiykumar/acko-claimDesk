"""Link policies to customer users (demo identity scoping).

The customer portals must show one customer's data, not the whole dataset.
This migration gives every policy holder a customer `users` row (no login
yet — placeholder password) and points `policies.user_id` at it, so list
endpoints can scope by customer.

Revision ID: b8d3f21c74e5
Revises: a4c1f9d23b70
Create Date: 2026-12-12
"""

from alembic import op
import sqlalchemy as sa

revision = "b8d3f21c74e5"
down_revision = "a4c1f9d23b70"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "policies",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
    )
    op.create_index("ix_policies_user_id", "policies", ["user_id"])

    # One customer user per distinct holder; policies sharing a holder name
    # share the user (email is derived deterministically from the name).
    op.execute("""
        INSERT INTO users (full_name, email, hashed_password, role, is_active)
        SELECT DISTINCT
            p.holder_first_name,
            lower(regexp_replace(p.holder_first_name, '[^A-Za-z]', '', 'g'))
                || '.demo@claimdesk.local',
            '!',
            'customer',
            true
        FROM policies p
        WHERE NOT EXISTS (
            SELECT 1 FROM users u WHERE u.full_name = p.holder_first_name
        )
    """)
    op.execute("""
        UPDATE policies p
        SET user_id = u.id
        FROM users u
        WHERE u.full_name = p.holder_first_name AND p.user_id IS NULL
    """)


def downgrade() -> None:
    op.drop_index("ix_policies_user_id", table_name="policies")
    op.drop_column("policies", "user_id")
    op.execute("DELETE FROM users WHERE email LIKE '%.demo@claimdesk.local'")
