"""Auth phase: real password hashes for seeded users + one ops account.

Seeded customer accounts all get the demo password (demo1234) so reviewers
can sign in as any policy holder. Registration creates accounts with their
own hashed passwords from here on.

Revision ID: d9f0c82e3a61
Revises: c7e5a94b1f20
Create Date: 2026-12-12
"""

from alembic import op
import sqlalchemy as sa

from app.security import hash_password  # noqa: E402
from services.seed_service import DEMO_PASSWORD, OPS_EMAIL  # noqa: E402

revision = "d9f0c82e3a61"
down_revision = "c7e5a94b1f20"
branch_labels = None
depends_on = None


def upgrade() -> None:
    demo_hash = hash_password(DEMO_PASSWORD)

    # Replace placeholder hashes on seeded customer accounts.
    op.execute(
        sa.text(
            "UPDATE users SET email = "
            "replace(email, '.demo@claimdesk.local', '.demo@claimdesk.dev'), "
            "hashed_password = :h "
            "WHERE email LIKE '%.demo@claimdesk.local'"
        ).bindparams(h=demo_hash)
    )

    # One ops account for the ops portal.
    users = sa.table(
        "users",
        sa.column("full_name"),
        sa.column("email"),
        sa.column("hashed_password"),
        sa.column("role"),
        sa.column("is_active"),
    )
    op.execute(
        users.insert().values(
            full_name="Ops Desk",
            email=OPS_EMAIL,
            hashed_password=demo_hash,
            role="ops",
            is_active=True,
        )
    )


def downgrade() -> None:
    op.execute(
        "DELETE FROM users WHERE role = 'ops' AND email = '" + OPS_EMAIL + "'"
    )
