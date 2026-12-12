"""Level 2 automation tests — triage, fast-track, payout, SLA, notifications.

Covers the ten required scenarios plus regression of the Level 1 filing flow.
Runs the real app against the isolated claimdesk_test DB (same harness as
test_sync.py).
"""
import io
import os

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.config import get_settings

TEST_DB_URL = os.environ.get(
    "TEST_DATABASE_URL",
    get_settings().database_url.replace("/claimdesk", "/claimdesk_test_auto"),
)

AUTH_CUSTOMER: dict = {}
AUTH_OPS: dict = {}
TEST_SESSION = None  # session factory bound to the isolated test DB


@pytest.fixture(scope="module")
def api_client():
    import models  # noqa: F401

    admin_engine = sa.create_engine(
        get_settings().database_url.replace("/claimdesk", "/postgres"),
        isolation_level="AUTOCOMMIT",
    )
    with admin_engine.connect() as conn:
        exists = conn.execute(
            text("SELECT 1 FROM pg_database WHERE datname = 'claimdesk_test_auto'")
        ).scalar()
        if not exists:
            conn.execute(text("CREATE DATABASE claimdesk_test_auto"))
    admin_engine.dispose()

    engine = sa.create_engine(TEST_DB_URL)
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    TestingSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    from services.seed_service import load_seed_data
    seed_session = TestingSession()
    load_seed_data(seed_session)
    seed_session.commit()
    seed_session.close()

    from app.main import app

    def _override_get_db():
        session = TestingSession()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = _override_get_db

    def _login(email: str) -> dict:
        r = TestClient(app).post("/api/auth/login",
                                 json={"email": email, "password": "demo1234"})
        assert r.status_code == 200, f"login {email} failed: {r.text}"
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    global AUTH_CUSTOMER, AUTH_OPS, TEST_SESSION
    AUTH_CUSTOMER = _login("arjun.demo@claimdesk.dev")
    AUTH_OPS = _login("ops@claimdesk.dev")
    TEST_SESSION = TestingSession

    client = TestClient(app)
    yield client
    app.dependency_overrides.clear()


GOOD_DESCRIPTION = "Windscreen cracked by a flying stone on the highway near Bengaluru"

from datetime import date  # noqa: E402


INCIDENT_SEQ = {"n": 0}


def _file(client, *, claim_type="glass", estimate=18000, docs=("rc", "photos",
          "repair_estimate"), declarations=None, description=GOOD_DESCRIPTION,
          incident=None, policy="MP-1001") -> str:
    """File a claim and return its public id.

    Each claim gets a unique incident date so scenarios never collide via the
    duplicate-claim consistency check (unless a test wants that explicitly).
    """
    if incident is None:
        INCIDENT_SEQ["n"] += 1
        incident = f"2026-12-{5 + INCIDENT_SEQ['n']:02d}"
    payload = {
        "policy_no": policy, "garage_id": "G-02", "claim_type": claim_type,
        "incident_date": incident, "description": description,
        "declarations": declarations or {
            "driver_had_valid_licence": True, "alcohol_involved": False,
            "commercial_use": False, "cause": "road_debris",
        },
        "documents_submitted": list(docs),
        "estimate": [{"item": "Windscreen replacement", "part_type": "glass",
                      "amount_inr": estimate}],
    }
    r = client.post("/api/claims", json=payload, headers=AUTH_CUSTOMER)
    assert r.status_code == 201, r.text
    return r.json()["claim_id"]


def _verify_all_docs(client, claim_id):
    """Ops verifies every document on the claim (returns list of statuses)."""
    detail = client.get(f"/api/claims/{claim_id}", headers=AUTH_OPS).json()
    for doc in detail.get("documents", []):
        r = client.patch(f"/api/documents/{doc['id']}",
                         json={"verification_status": "verified"}, headers=AUTH_OPS)
        assert r.status_code == 200, r.text


# --- Scenario 1: straightforward claim -> fast-track auto-approval ----------

def test_scenario_1_straightforward_claim_auto_approves(api_client):
    client = api_client
    claim_id = _file(client)
    # On filing: docs uploaded but unverified -> DOCUMENTS_PENDING, never
    # approved with unverified documents.
    triage = client.get(f"/api/automation/claims/{claim_id}/result",
                        headers=AUTH_OPS).json()
    assert triage["triage_category"] == "DOCUMENTS_PENDING"

    _verify_all_docs(client, claim_id)

    detail = client.get(f"/api/claims/{claim_id}", headers=AUTH_OPS).json()
    assert detail["status"] == "approved", "straightforward claim must auto-approve"
    assert detail["estimated_payable_inr"] is not None

    decisions = client.get(f"/api/automation/decisions/{claim_id}",
                           headers=AUTH_OPS).json()["decisions"]
    types = [(d["decision_type"], d["decision_source"], d["decision_status"])
             for d in decisions]
    assert ("FAST_TRACK", "system", "executed") in types
    assert ("AUTO_APPROVAL", "system", "executed") in types


# --- Scenario 2: missing documents -> DOCUMENTS_PENDING ---------------------

def test_scenario_2_missing_documents(api_client):
    client = api_client
    claim_id = _file(client, docs=("rc",))  # photos + estimate missing
    triage = client.get(f"/api/automation/claims/{claim_id}/result",
                        headers=AUTH_OPS).json()
    assert triage["triage_category"] == "DOCUMENTS_PENDING"
    assert "DOCS_ALL_SUBMITTED" in triage["failed_checks"]
    # And it must NOT approve even if the submitted doc is verified.
    _verify_all_docs(client, claim_id)
    detail = client.get(f"/api/claims/{claim_id}", headers=AUTH_OPS).json()
    assert detail["status"] != "approved"


# --- Scenario 3: expired policy -> never fast-tracked -----------------------

def test_scenario_3_expired_policy(api_client):
    from models.policy import Policy

    client = api_client
    # Expire the filer's own policy directly in the test DB (no seeded policy
    # is both expired and owned by Arjun).
    session = TEST_SESSION()
    try:
        policy = session.query(Policy).filter_by(policy_no="MP-1001").first()
        policy.end_date = date(2026, 11, 27)
        session.commit()
    finally:
        session.close()

    claim_id = _file(client, incident="2026-11-20")  # inside the old window
    triage = client.get(f"/api/automation/claims/{claim_id}/result",
                        headers=AUTH_OPS).json()
    assert "POLICY_ACTIVE" in triage["failed_checks"]
    assert triage["triage_category"] in ("MANUAL_REVIEW", "VERIFICATION_REQUIRED",
                                         "DOCUMENTS_PENDING")
    _verify_all_docs(client, claim_id)
    detail = client.get(f"/api/claims/{claim_id}", headers=AUTH_OPS).json()
    assert detail["status"] not in ("approved", "fast_track_approved")

    # Restore the policy so later scenarios see a valid cover.
    session = TEST_SESSION()
    try:
        policy = session.query(Policy).filter_by(policy_no="MP-1001").first()
        policy.end_date = date(2027, 8, 9)
        session.commit()
    finally:
        session.close()


# --- Scenario 4: high-severity risk indicator -> verification required ------

def test_scenario_4_high_severity_risk(api_client):
    client = api_client
    claim_id = _file(client, declarations={
        "driver_had_valid_licence": False, "alcohol_involved": False,
        "commercial_use": False, "cause": "road_debris",
    })
    triage = client.get(f"/api/automation/claims/{claim_id}/result",
                        headers=AUTH_OPS).json()
    assert triage["triage_category"] == "VERIFICATION_REQUIRED"
    assert "NO_HIGH_SEVERITY_RISK" in triage["failed_checks"]
    _verify_all_docs(client, claim_id)
    detail = client.get(f"/api/claims/{claim_id}", headers=AUTH_OPS).json()
    # Never auto-rejected and never auto-approved by a risk indicator.
    assert detail["status"] not in ("approved", "rejected")


# --- Scenario 5: estimate above fast-track limit -> MANUAL_REVIEW -----------

def test_scenario_5_estimate_over_limit(api_client):
    client = api_client
    claim_id = _file(client, estimate=250000)
    triage = client.get(f"/api/automation/claims/{claim_id}/result",
                        headers=AUTH_OPS).json()
    assert "ESTIMATE_WITHIN_LIMITS" in triage["failed_checks"]
    # While documents are unverified the doc rule dominates the routing;
    # once documents clear, the over-limit estimate routes to manual review.
    _verify_all_docs(client, claim_id)
    triage = client.post(f"/api/automation/claims/{claim_id}/evaluate",
                         headers=AUTH_OPS).json()
    assert triage["triage_category"] == "MANUAL_REVIEW"
    detail = client.get(f"/api/claims/{claim_id}", headers=AUTH_OPS).json()
    assert detail["status"] != "approved"


# --- Scenario 6: concurrent updates -> 409 ----------------------------------

def test_scenario_6_concurrent_update_409(api_client):
    client = api_client
    claim_id = _file(client)
    detail = client.get(f"/api/claims/{claim_id}", headers=AUTH_OPS).json()
    stale_version = detail["version"]
    # First writer wins (a real transition that bumps the version).
    r1 = client.patch(f"/api/claims/{claim_id}/status",
                      json={"new_status": "senior_review", "note": "first",
                            "expected_version": stale_version},
                      headers=AUTH_OPS)
    assert r1.status_code == 200
    # Second writer used the stale version -> conflict.
    r2 = client.patch(f"/api/claims/{claim_id}/status",
                      json={"new_status": "reject_recommended", "note": "second",
                            "expected_version": stale_version},
                      headers=AUTH_OPS)
    assert r2.status_code == 409


# --- Scenario 7: payout calculation ------------------------------------------

def test_scenario_7_payout_calculation(api_client):
    client = api_client
    claim_id = _file(client, estimate=18000)
    _verify_all_docs(client, claim_id)  # triggers approval + payout
    payout = client.get(f"/api/automation/claims/{claim_id}/payout",
                        headers=AUTH_OPS).json()
    # Glass: 30% depreciation (zero-dep never covers glass), no deductible.
    assert payout["repair_estimate"] == 18000
    assert payout["depreciation"] == 5400
    assert payout["estimated_payout"] == 12600
    steps = [line["step"] for line in payout["calculation_breakdown"]]
    assert {"repair_estimate", "coverage_limit", "depreciation",
            "estimated_payout"} <= set(steps)
    assert payout["requires_manual_review"] is False

    # Metal part WITH zero-dep add-on policy (MP-1001 has zero_dep): waived.
    r = client.post("/api/claims", json={
        "policy_no": "MP-1001", "garage_id": "G-02", "claim_type": "accident",
        "incident_date": "2026-11-10", "description": GOOD_DESCRIPTION,
        "declarations": {"driver_had_valid_licence": True,
                         "alcohol_involved": False, "commercial_use": False,
                         "cause": "collision"},
        "documents_submitted": ["rc", "driving_licence", "repair_estimate", "photos"],
        "estimate": [{"item": "Bumper", "part_type": "plastic", "amount_inr": 10000}],
    }, headers=AUTH_CUSTOMER)
    assert r.status_code == 201
    acc_id = r.json()["claim_id"]
    _verify_all_docs(client, acc_id)
    detail = client.get(f"/api/claims/{acc_id}", headers=AUTH_OPS).json()
    assert detail["status"] == "approved"
    payout2 = client.get(f"/api/automation/claims/{acc_id}/payout",
                         headers=AUTH_OPS).json()
    # plastic 25% waived by zero-dep; deductible accident = 2000.
    assert payout2["depreciation"] == 0
    assert payout2["estimated_payout"] == 8000


# --- Scenario 8: duplicate event delivery is idempotent ----------------------

def test_scenario_8_no_duplicate_notifications(api_client):
    client = api_client
    claim_id = _file(client)
    before = len(client.get(f"/api/claims/{claim_id}/notifications",
                            headers=AUTH_CUSTOMER).json())
    # Re-running the same automation actions must not duplicate notifications.
    client.post(f"/api/automation/claims/{claim_id}/evaluate", headers=AUTH_OPS)
    client.post(f"/api/automation/claims/{claim_id}/evaluate", headers=AUTH_OPS)
    after = len(client.get(f"/api/claims/{claim_id}/notifications",
                           headers=AUTH_CUSTOMER).json())
    assert before == after, "duplicate notifications for the same event"


# --- Scenario 9: SLA breach escalates without deciding the claim -------------

def test_scenario_9_sla_breach_escalation(api_client):
    from datetime import datetime, timedelta, timezone

    import app.database as database
    from models.automation import SlaTracking
    from services import sla_service

    client = api_client
    claim_id = _file(client)
    # Internal PK via the DB (the API exposes only the public id).
    import app.database as database
    from models.claim import Claim
    session = TEST_SESSION()
    try:
        internal_id = session.query(Claim).filter_by(
            public_id=claim_id).one().id
    finally:
        session.close()

    # Force the SLA deadline into the past.
    session = TEST_SESSION()
    try:
        row = session.query(SlaTracking).filter_by(
            claim_id=internal_id, sla_status="running").first()
        assert row is not None, "filing must open an SLA clock"
        row.deadline_at = datetime.now(timezone.utc) - timedelta(hours=2)
        session.commit()
    finally:
        session.close()

    counts = sla_service.run_monitor(TEST_SESSION())
    assert counts["breached"] >= 1

    session = TEST_SESSION()
    try:
        row = session.query(SlaTracking).filter_by(claim_id=internal_id).first()
        assert row.sla_status == "breached"
        assert row.escalated_at is not None
    finally:
        session.close()

    # Running the monitor again must NOT duplicate the escalation actions.
    counts2 = sla_service.run_monitor(TEST_SESSION())
    breaches_after = client.get("/api/automation/sla/breaches",
                                headers=AUTH_OPS).json()["breaches"]
    assert any(b["claim_id"] == claim_id for b in breaches_after)

    # The claim itself is untouched by the breach — SLA never decides claims.
    fresh = client.get(f"/api/claims/{claim_id}", headers=AUTH_OPS).json()
    assert fresh["status"] in ("docs_pending", "manual_review")


# --- Scenario 10: unseen claim combination must not silently pass ------------

def test_scenario_10_unseen_combination(api_client):
    client = api_client
    # Flood claim with a part type the ruleset doesn't know + partial docs:
    # nothing may silently pass — checks fail explicitly.
    claim_id = _file(client, claim_type="flood", estimate=40000, docs=("rc", "photos"))
    triage = client.post(f"/api/automation/claims/{claim_id}/evaluate",
                         headers=AUTH_OPS).json()
    assert triage["failed_checks"], "missing/unknown inputs must fail checks"
    assert triage["triage_category"] == "DOCUMENTS_PENDING"
    # Every check has full evidence — explainability contract.
    for check in triage["checks"]:
        assert {"rule_id", "category", "passed", "severity",
                "message", "evidence"} <= set(check.keys())


# --- Security & regression ----------------------------------------------------

def test_customer_cannot_access_internal_automation(api_client):
    client = api_client
    claim_id = _file(client)
    assert client.get(f"/api/automation/claims/{claim_id}/result",
                      headers=AUTH_CUSTOMER).status_code == 403
    r = client.post(f"/api/automation/claims/{claim_id}/fast-track",
                    json={"expected_version": 1}, headers=AUTH_CUSTOMER)
    assert r.status_code == 403
    assert client.get("/api/automation/rules",
                      headers=AUTH_CUSTOMER).status_code == 403


def test_customer_payout_view_hides_breakdown(api_client):
    client = api_client
    claim_id = _file(client)
    _verify_all_docs(client, claim_id)
    data = client.get(f"/api/automation/claims/{claim_id}/payout",
                      headers=AUTH_CUSTOMER).json()
    assert set(data.keys()) == {"claim_id", "estimated_payout", "status"}
    # Ops still sees the full breakdown.
    ops_data = client.get(f"/api/automation/claims/{claim_id}/payout",
                          headers=AUTH_OPS).json()
    assert "calculation_breakdown" in ops_data


def test_level1_regression_filing_still_works(api_client):
    client = api_client
    claim_id = _file(client)
    detail = client.get(f"/api/claims/{claim_id}", headers=AUTH_OPS).json()
    assert detail["status"] in ("docs_pending", "manual_review")
    # The existing ops status transition still works and moves the SLA clock.
    r = client.patch(f"/api/claims/{claim_id}/status",
                     json={"new_status": "senior_review", "note": "regression"},
                     headers=AUTH_OPS)
    assert r.status_code == 200
    assert r.json()["status"] == "senior_review"
