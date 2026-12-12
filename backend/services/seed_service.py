"""Seed service — loads the buildathon kit data into PostgreSQL.

Used on first boot and by POST /api/admin/reset. Loading is idempotent from an
empty database; reset truncates everything and reloads.
"""

import json
from datetime import datetime
from pathlib import Path

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.database import SessionLocal
from constants.enums import ClaimStatus, ClaimType, DocumentType, DocumentVerificationStatus, UserRole
from constants.playbook import required_documents_for
from models.claim import Claim
from models.claim_document import ClaimDocument
from models.claim_document_requirement import ClaimDocumentRequirement
from models.estimate_line import EstimateLine
from models.garage import Garage
from models.policy import Policy
from models.user import User

SEED_DIR = Path(__file__).resolve().parent.parent / "seed_data"

# Demo credentials for every seeded account (shown on the login screens).
DEMO_PASSWORD = "demo1234"
OPS_EMAIL = "ops@claimdesk.dev"


def _load_json(name: str) -> dict:
    with open(SEED_DIR / name, encoding="utf-8") as f:
        return json.load(f)


def _parse_ts(value: str) -> datetime:
    """Kit timestamps are IST without a timezone suffix; store them as-is in UTC."""
    return datetime.fromisoformat(value)


def reset_database(db: Session) -> int:
    """Truncate all tables and reload the seed data. Returns the claim count."""
    db.execute(text(
        "TRUNCATE TABLE notifications, claim_events, claim_photos, estimate_lines, "
        "claim_documents, claim_document_requirements, claims, policies, garages, users "
        "RESTART IDENTITY CASCADE"
    ))
    count = load_seed_data(db)
    db.commit()
    return count


def load_seed_data(db: Session) -> int:
    """Load users, policies, garages and seed claims from the JSON files."""
    users = _load_users(db)
    _load_policies(db, users)
    _load_garages(db)
    count = _load_claims(db)
    db.flush()
    return count


def _demo_email(holder_name: str) -> str:
    """Deterministic demo email for a policy holder (login-able)."""
    slug = "".join(ch for ch in holder_name.lower() if ch.isalpha())
    return f"{slug}.demo@claimdesk.dev"


def _load_users(db: Session) -> dict[str, User]:
    """One customer user per distinct policy holder (seeded demo accounts).

    All seeded accounts use the demo password below so reviewers can log in
    as any holder; registration creates accounts with real hashed passwords.
    """
    from app.security import hash_password

    users: dict[str, User] = {}
    payload = _load_json("policies.json")
    demo_hash = None  # hash once, reuse (hashing is intentionally slow)
    for p in payload["policies"]:
        name = p["holder_first_name"]
        if name in users:
            continue
        existing = db.scalar(select(User).where(User.full_name == name))
        if existing is None:
            if demo_hash is None:
                demo_hash = hash_password(DEMO_PASSWORD)
            existing = User(
                full_name=name,
                email=_demo_email(name),
                hashed_password=demo_hash,
                role=UserRole.CUSTOMER,
                is_active=True,
            )
            db.add(existing)
        users[name] = existing
    # One ops account for the ops portal.
    if db.scalar(select(User).where(User.role == UserRole.OPS)) is None:
        db.add(User(
            full_name="Ops Desk",
            email=OPS_EMAIL,
            hashed_password=demo_hash or hash_password(DEMO_PASSWORD),
            role=UserRole.OPS,
            is_active=True,
        ))
    db.flush()
    return users


def _load_policies(db: Session, users: dict[str, User]) -> None:
    payload = _load_json("policies.json")
    for p in payload["policies"]:
        vehicle = p["vehicle"]
        db.add(Policy(
            policy_no=p["policy_no"],
            holder_first_name=p["holder_first_name"],
            city=p.get("city"),
            user_id=users[p["holder_first_name"]].id,
            reg_no=vehicle["reg_no"],
            make_model=vehicle["make_model"],
            first_registration_date=vehicle.get("first_registration_date"),
            idv_inr=p["idv_inr"],
            start_date=p["start_date"],
            end_date=p["end_date"],
            zero_dep_addon=p.get("zero_dep_addon", False),
            ncb_percent=p.get("ncb_percent", 0),
            base_od_premium_inr=p.get("base_od_premium_inr", 0),
        ))


def _load_garages(db: Session) -> None:
    payload = _load_json("garages.json")
    for g in payload["garages"]:
        db.add(Garage(
            garage_code=g["garage_id"],
            name=g["name"],
            city=g.get("city"),
            is_network=g.get("network", False),
        ))


def _load_claims(db: Session) -> int:
    payload = _load_json("seed_claims.json")
    for c in payload["claims"]:
        claim_type = ClaimType(c["claim_type"].lower())
        status = ClaimStatus(c["status"].lower())
        claim = Claim(
            public_id=c["claim_id"],
            policy_no=c["policy_no"],
            garage_code=c["garage_id"],
            claim_type=claim_type,
            status=status,
            incident_date=c["incident_date"],
            reported_at=_parse_ts(c["reported_at"]),
            description=c["description"],
            driver_had_valid_licence=c["declarations"]["driver_had_valid_licence"],
            alcohol_involved=c["declarations"]["alcohol_involved"],
            commercial_use=c["declarations"]["commercial_use"],
            cause=c["declarations"].get("cause"),
            estimated_repair_inr=sum(line["amount_inr"] for line in c.get("estimate", [])),
            estimated_payable_inr=c.get("approved_amount_inr"),
            reminders_sent=c.get("reminders_sent", 0),
            last_reminder_at=_parse_ts(c["last_reminder_at"]) if c.get("last_reminder_at") else None,
            status_updated_at=_parse_ts(c["status_updated_at"]),
            created_at=_parse_ts(c["reported_at"]),
        )
        db.add(claim)
        db.flush()  # get claim.id for children

        # Document requirements per claim type (B1), marking submitted ones.
        submitted = {d.upper() for d in c.get("documents_submitted", [])}
        for doc in required_documents_for(claim_type):
            was_submitted = doc.value.upper() in submitted
            claim.document_requirements.append(ClaimDocumentRequirement(
                doc_type=doc, is_required=True,
                status="submitted" if was_submitted else "missing",
            ))
            if was_submitted:
                claim.documents.append(ClaimDocument(
                    doc_type=doc, verification_status=DocumentVerificationStatus.UPLOADED,
                    uploaded_at=_parse_ts(c["reported_at"]),
                ))

        # Seed photos (PHOTOS doc) are metadata-only placeholders in the kit.
        for line in c.get("estimate", []):
            claim.estimate_lines.append(EstimateLine(
                item=line["item"], part_type=line.get("part_type"),
                quantity=1, unit_price_inr=line["amount_inr"], line_total_inr=line["amount_inr"],
            ))
    return len(payload["claims"])


def ensure_seeded() -> None:
    """Seed the database on startup if it has no policies yet (first boot)."""
    db = SessionLocal()
    try:
        has_data = db.scalar(text("SELECT count(*) FROM policies"))
        if not has_data:
            load_seed_data(db)
            db.commit()
    finally:
        db.close()
