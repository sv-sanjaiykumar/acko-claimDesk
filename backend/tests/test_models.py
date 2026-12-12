"""Database model tests for ClaimDesk.

Runs against the isolated `claimdesk_test` PostgreSQL database (never the dev
database): tables are created from the models' metadata and dropped at the
end of the session. Run with:

    cd backend && ./venv/bin/pytest tests/ -v
"""

import os

import pytest
from sqlalchemy import inspect, text

from app.config import get_settings
from app.database import Base, SessionLocal
import models  # noqa: F401 — registers all models on Base.metadata
from models.claim import Claim
from models.claim_document import ClaimDocument
from models.claim_document_requirement import ClaimDocumentRequirement
from models.claim_event import ClaimEvent
from models.claim_photo import ClaimPhoto
from models.estimate_line import EstimateLine
from models.garage import Garage
from models.notification import Notification
from models.policy import Policy
from models.user import User

TEST_DB_URL = os.environ.get(
    "TEST_DATABASE_URL",
    get_settings().database_url.replace("/claimdesk", "/claimdesk_test"),
)

EXPECTED_TABLES = {
    "users",
    "policies",
    "garages",
    "claims",
    "claim_documents",
    "claim_document_requirements",
    "claim_photos",
    "estimate_lines",
    "claim_events",
    "notifications",
    "event_outbox",
    # Level 2 automation (migration e1a2b3c4d5f6)
    "claim_triage_results",
    "claim_automation_decisions",
    "payout_calculations",
    "sla_tracking",
    "automation_run_state",
}


@pytest.fixture(scope="session")
def test_engine():
    """Engine bound to the isolated test database, with schema created/dropped."""
    import sqlalchemy as sa

    # Create the test database if it does not exist (connect to dev DB to do so).
    admin_engine = sa.create_engine(
        get_settings().database_url.replace("/claimdesk", "/postgres"), isolation_level="AUTOCOMMIT"
    )
    with admin_engine.connect() as conn:
        exists = conn.execute(
            text("SELECT 1 FROM pg_database WHERE datname = 'claimdesk_test'")
        ).scalar()
        if not exists:
            conn.execute(text("CREATE DATABASE claimdesk_test"))
    admin_engine.dispose()

    engine = sa.create_engine(TEST_DB_URL)
    Base.metadata.create_all(engine)
    yield engine
    engine.dispose()
    Base.metadata.drop_all(engine)


@pytest.fixture()
def db(test_engine):
    """A session over the test database, rolled back after each test."""
    connection = test_engine.connect()
    transaction = connection.begin()
    session = SessionLocal(bind=connection)
    yield session
    session.close()
    transaction.rollback()
    connection.close()


# ---------------------------------------------------------------- table checks


def test_all_model_tables_registered():
    assert set(Base.metadata.tables) == EXPECTED_TABLES


def test_connection_succeeds(test_engine):
    with test_engine.connect() as conn:
        assert conn.execute(text("SELECT 1")).scalar() == 1


def test_tables_exist_after_create(test_engine):
    inspector = inspect(test_engine)
    assert EXPECTED_TABLES.issubset(set(inspector.get_table_names()))


# ------------------------------------------------------------ constraint checks


def test_unique_constraints_present(test_engine):
    """Uniqueness is enforced via unique indexes (unique=True, index=True)."""
    inspector = inspect(test_engine)
    for table, column in [("users", "email"), ("policies", "policy_no"),
                          ("garages", "garage_code"), ("claims", "public_id")]:
        unique_indexes = [ix for ix in inspector.get_indexes(table) if ix["unique"]]
        unique_cols = {c for ix in unique_indexes for c in ix["column_names"]}
        unique_constraints = {c for u in inspector.get_unique_constraints(table)
                              for c in u["column_names"]}
        assert column in unique_cols | unique_constraints, \
            f"{table}.{column} must have a unique index or constraint"


def test_foreign_keys_valid(test_engine):
    inspector = inspect(test_engine)
    fks = inspector.get_foreign_keys("claims")
    referred = {(fk["referred_table"], tuple(fk["referred_columns"])) for fk in fks}
    assert ("policies", ("policy_no",)) in referred
    assert ("garages", ("garage_code",)) in referred
    assert ("users", ("id",)) in referred
    # Children cascade from claims (ondelete lives under fk["options"] in SA 2.1)
    for table in ("claim_documents", "claim_document_requirements", "claim_photos",
                  "estimate_lines", "claim_events"):
        child_fks = inspector.get_foreign_keys(table)
        assert any(fk["referred_table"] == "claims"
                   and fk.get("options", {}).get("ondelete") == "CASCADE"
                   for fk in child_fks), f"{table} must cascade from claims"


def test_money_columns_use_numeric_not_float(test_engine):
    inspector = inspect(test_engine)
    money_columns = {
        "policies": ["idv_inr", "base_od_premium_inr"],
        "claims": ["estimated_repair_inr", "estimated_payable_inr"],
        "estimate_lines": ["unit_price_inr", "line_total_inr"],
    }
    for table, columns in money_columns.items():
        cols = {c["name"]: c for c in inspector.get_columns(table)}
        for name in columns:
            col_type = str(cols[name]["type"])
            assert col_type.startswith("NUMERIC"), f"{table}.{name} is {col_type}, want NUMERIC"
            assert "FLOAT" not in col_type.upper()


# ------------------------------------------------------- relationship behaviour


def test_relationships_roundtrip(db):
    """Create a full claim graph and navigate every relationship."""
    user = User(full_name="Arjun Rao", email="arjun@example.com",
                hashed_password="x" * 60, role="customer")
    policy = Policy(policy_no="MP-9999", holder_first_name="Arjun", reg_no="KA-01-ZZ-9999",
                    make_model="Hyundai i20", idv_inr=650000,
                    start_date="2026-08-10", end_date="2027-08-09",
                    zero_dep_addon=True, ncb_percent=20, base_od_premium_inr=14000)
    garage = Garage(garage_code="G-99", name="Test Motors", city="Bengaluru", is_network=True)
    db.add_all([user, policy, garage])
    db.flush()

    claim = Claim(public_id="CL-9999", policy_no=policy.policy_no, garage_code=garage.garage_code,
                  customer_id=user.id, claim_type="accident", status="docs_pending",
                  incident_date="2026-12-01", reported_at="2026-12-01T20:00:00+00:00",
                  description="Reversed into a pole.")
    db.add(claim)
    db.flush()

    claim.documents.append(ClaimDocument(doc_type="rc", verification_status="uploaded",
                                         uploaded_at="2026-12-01T20:05:00+00:00"))
    claim.document_requirements.append(ClaimDocumentRequirement(doc_type="repair_estimate"))
    claim.photos.append(ClaimPhoto(file_name="dmg.jpg", file_path="uploads/claims/dmg.jpg",
                                   mime_type="image/jpeg", file_size=1024))
    claim.estimate_lines.append(EstimateLine(item="Rear bumper", part_type="plastic",
                                             quantity=1, unit_price_inr=7000, line_total_inr=7000))
    claim.events.append(ClaimEvent(event_type="claim_created", new_status="docs_pending",
                                   visibility="customer"))
    claim.notifications.append(Notification(title="Claim received", notification_type="ack"))
    db.flush()

    # Navigate relationships from both ends
    assert claim.policy.holder_first_name == "Arjun"
    assert claim.garage.is_network is True
    assert claim.customer.claims == [claim]
    assert policy.claims == [claim]
    assert garage.claims == [claim]
    assert len(claim.documents) == 1
    assert len(claim.document_requirements) == 1
    assert len(claim.photos) == 1
    assert len(claim.estimate_lines) == 1
    assert len(claim.events) == 1
    assert len(claim.notifications) == 1


def test_claim_status_update_keeps_history(db):
    """Updating the claim's status must not overwrite or delete past events."""
    claim = _minimal_claim(db)
    db.flush()

    old_status = claim.status
    claim.status = "manual_review"
    claim.events.append(ClaimEvent(event_type="status_changed", previous_status=old_status,
                                   new_status=claim.status))
    db.flush()
    db.expire(claim, ["events"])
    db.refresh(claim)

    assert claim.status == "manual_review"
    assert len(claim.events) == 2, "historical events must never be overwritten"
    assert {e.event_type for e in claim.events} == {"claim_created", "status_changed"}


def test_deleting_claim_cascades_children(db):
    """Deleting a claim removes its children but leaves policies/users intact."""
    claim = _minimal_claim(db)
    db.flush()
    policy_no = claim.policy_no

    db.delete(claim)
    db.flush()

    assert db.query(Claim).count() == 0
    assert db.query(ClaimDocument).count() == 0
    assert db.query(ClaimEvent).count() == 0
    assert db.query(Policy).filter_by(policy_no=policy_no).count() == 1, \
        "policy must survive claim deletion"


# ---------------------------------------------------------------------- helpers


def _minimal_claim(db):
    policy = Policy(policy_no="MP-8888", holder_first_name="Test", reg_no="KA-01-YY-8888",
                    make_model="Maruti Swift", idv_inr=420000,
                    start_date="2026-03-15", end_date="2027-03-14")
    garage = Garage(garage_code="G-88", name="Garage 88", city="Pune", is_network=False)
    db.add_all([policy, garage])
    db.flush()
    claim = Claim(public_id="CL-8888", policy_no=policy.policy_no, garage_code=garage.garage_code,
                  claim_type="accident", status="docs_pending",
                  incident_date="2026-12-10", reported_at="2026-12-10T18:00:00+00:00",
                  description="Test claim.")
    db.add(claim)
    claim.documents.append(ClaimDocument(doc_type="rc"))
    claim.events.append(ClaimEvent(event_type="claim_created"))
    return claim


def test_dev_database_not_used_by_tests():
    """Guard: the test run must target the test database, not the dev one."""
    assert "claimdesk_test" in TEST_DB_URL, "tests must run against claimdesk_test"
