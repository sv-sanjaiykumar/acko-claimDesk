"""Two-way sync acceptance tests (Scenarios A–E from the sync brief).

Runs the full FastAPI app (TestClient) against the isolated claimdesk_test DB.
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
    get_settings().database_url.replace("/claimdesk", "/claimdesk_test"),
)


@pytest.fixture(scope="module")
def api_client():
    """The real app wired to the isolated test database."""
    import models  # noqa: F401  — must be imported BEFORE create_all so the
    # metadata knows every table (importing app.main would also do it, but
    # the schema must exist before the app serves its first request).

    admin_engine = sa.create_engine(
        get_settings().database_url.replace("/claimdesk", "/postgres"),
        isolation_level="AUTOCOMMIT",
    )
    with admin_engine.connect() as conn:
        exists = conn.execute(
            text("SELECT 1 FROM pg_database WHERE datname = 'claimdesk_test'")
        ).scalar()
        if not exists:
            conn.execute(text("CREATE DATABASE claimdesk_test"))
    admin_engine.dispose()

    engine = sa.create_engine(TEST_DB_URL)
    # Deterministic start: drop everything, recreate, then seed. Leftover
    # state from any previous run (crashed or not) cannot break the seed.
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    TestingSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    # Seed policies/garages (kit data) so claims can reference them.
    from services.seed_service import load_seed_data
    seed_session = TestingSession()
    load_seed_data(seed_session)
    seed_session.commit()
    seed_session.close()

    from app.main import app  # import AFTER the schema exists

    def _override_get_db():
        """Yield a session and always close it (mirrors the real dependency)."""
        session = TestingSession()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = _override_get_db

    # Bearer tokens for the two demo identities the tests act as.
    def _login(email: str) -> dict:
        r = TestClient(app).post("/api/auth/login",
                                 json={"email": email, "password": "demo1234"})
        assert r.status_code == 200, f"login {email} failed: {r.text}"
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    global AUTH_CUSTOMER, AUTH_OPS
    AUTH_CUSTOMER = _login("arjun.demo@claimdesk.dev")
    AUTH_OPS = _login("ops@claimdesk.dev")

    # No context manager: skips the startup lifespan (ensure_seeded against
    # the dev DB is irrelevant here — tests create their own claims).
    client = TestClient(app)
    yield client
    app.dependency_overrides.clear()
    engine.dispose()
    Base.metadata.drop_all(engine)


def _jpg() -> bytes:
    return b"\xff\xd8\xff\xe0" + b"x" * 32


def _file_claim(client, description="sync test") -> dict:
    """File as Arjun (the claim's customer) and return the detail payload."""
    r = client.post("/api/claims", json={
        "policy_no": "MP-1001", "garage_id": "G-01", "claim_type": "accident",
        "incident_date": "2026-12-10", "description": description,
        "declarations": {"driver_had_valid_licence": True, "alcohol_involved": False,
                         "commercial_use": False, "cause": "collision"},
        "documents_submitted": [], "estimate": [],
    }, headers=AUTH_CUSTOMER)
    assert r.status_code == 201, f"POST /api/claims -> {r.status_code}: {r.text}"
    # Version lives on the detail response, not the created envelope.
    return client.get(f"/api/claims/{r.json()['claim_id']}",
                      headers=AUTH_CUSTOMER).json()


def test_outbox_event_recorded_on_document_upload(api_client):
    """Scenario A: customer uploads -> audit event, claim id unchanged, version bumped."""
    created = _file_claim(api_client)
    claim_id = created["claim_id"]
    version_before = created["version"]

    r2 = api_client.post(f"/api/claims/{claim_id}/documents",
                         files={"file": ("licence.jpg", io.BytesIO(_jpg()), "image/jpeg")},
                         data={"doc_type": "driving_licence"},
                         headers=AUTH_CUSTOMER)
    assert r2.status_code == 201

    detail = api_client.get(f"/api/claims/{claim_id}", headers=AUTH_CUSTOMER).json()
    assert detail["claim_id"] == claim_id  # same claim, never a new row
    assert detail["version"] == version_before + 1
    assert any(e["event_type"] == "document_uploaded" for e in detail["events"])


def test_verification_rejection_resets_requirement_and_resubmit(api_client):
    """Scenario B/C: reject -> requirement reopens -> resubmit keeps history."""
    created = _file_claim(api_client, "verify test")
    claim_id = created["claim_id"]

    up = api_client.post(f"/api/claims/{claim_id}/documents",
                         files={"file": ("rc.jpg", io.BytesIO(_jpg()), "image/jpeg")},
                         data={"doc_type": "rc"}, headers=AUTH_CUSTOMER)
    assert up.status_code == 201

    docs = api_client.get("/api/documents?verification_status=uploaded",
                          headers=AUTH_OPS).json()["documents"]
    doc_id = [d["id"] for d in docs if d["claim_id"] == claim_id and d["doc_type"] == "rc"][0]

    rej = api_client.patch(f"/api/documents/{doc_id}",
                           json={"verification_status": "rejected", "remarks": "Blurry"},
                           headers=AUTH_OPS)
    assert rej.status_code == 200, f"PATCH /api/documents/{doc_id} -> {rej.status_code}: {rej.text}"

    detail = api_client.get(f"/api/claims/{claim_id}", headers=AUTH_CUSTOMER).json()
    assert "rc" in detail["missing_documents"]  # requirement re-opened
    assert any("rejected" in (e["description"] or "") for e in detail["events"])

    api_client.post(f"/api/claims/{claim_id}/documents",
                    files={"file": ("rc2.jpg", io.BytesIO(_jpg()), "image/jpeg")},
                    data={"doc_type": "rc"}, headers=AUTH_CUSTOMER)
    rows = [d for d in api_client.get(f"/api/claims/{claim_id}",
                                      headers=AUTH_CUSTOMER).json()["documents"]
            if d["doc_type"] == "rc"]
    assert len(rows) == 2  # history preserved, nothing overwritten


def test_status_version_conflict_returns_409(api_client):
    """Two writers: stale expected_version is rejected with 409, fresh accepted."""
    created = _file_claim(api_client, "conflict test")
    claim_id = created["claim_id"]
    version = created["version"]

    stale = api_client.patch(f"/api/claims/{claim_id}/status",
                             json={"new_status": "approved", "expected_version": version + 5},
                             headers=AUTH_OPS)
    assert stale.status_code == 409

    fresh = api_client.patch(f"/api/claims/{claim_id}/status",
                             json={"new_status": "approved", "expected_version": version,
                                   "note": "fine"},
                             headers=AUTH_OPS)
    assert fresh.status_code == 200
    assert fresh.json()["version"] == version + 1


def test_document_request_extends_requirements(api_client):
    """Scenario D: ops requests a doc outside the playbook; upload then works."""
    created = _file_claim(api_client, "request test")
    claim_id = created["claim_id"]

    req = api_client.post(f"/api/claims/{claim_id}/document-requests",
                          json={"doc_type": "fir", "reason": "police report needed"},
                          headers=AUTH_OPS)
    assert req.status_code == 201
    assert "fir" in req.json()["missing_documents"]

    up = api_client.post(f"/api/claims/{claim_id}/documents",
                         files={"file": ("fir.jpg", io.BytesIO(_jpg()), "image/jpeg")},
                         data={"doc_type": "fir"}, headers=AUTH_CUSTOMER)
    assert up.status_code == 201
