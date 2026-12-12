# ClaimDesk

Claims product for car insurance: a customer app for filing and tracking
claims, an ops desk for the claims team, and a shared backend API on top of
PostgreSQL.

## Architecture

```
Customer app (React+Vite, :3000) ──┐
                                   ├──► Backend API (FastAPI, :8000) ──► PostgreSQL
Ops app (React+Vite, :3001) ───────┘
```

Both frontends talk only to the backend API; neither connects to the database
directly.

## Run it

### 1. Backend (port 8000)

```bash
cd backend
python3 -m venv venv            # once
source venv/bin/activate
pip install -r requirements.txt # once
cp .env.example .env            # once; adjust DATABASE_URL if needed
createdb claimdesk              # once; requires a running PostgreSQL
uvicorn app.main:app --reload --port 8000
```

### 2. Customer app (port 3000)

```bash
cd customer-app
npm install                     # once
cp .env.example .env            # once
npm run dev
```

### 3. Ops app (port 3001)

```bash
cd ops-app
npm install                     # once
cp .env.example .env            # once
npm run dev
```

## URLs

| App | URL |
|---|---|
| Customer app | http://localhost:3000 |
| Ops app | http://localhost:3001 |
| Backend API | http://localhost:8000 |
| API docs (Swagger) | http://localhost:8000/docs |
| Health check | http://localhost:8000/health |

## API surface (backend :8000)

| Method & path | Who | Purpose |
|---|---|---|
| `GET /health` | — | Liveness check |
| `GET /api/policies` | customer | List policies (`?user_id=` scopes to one customer) |
| `GET /api/policies/lookup?policy_no=&reg_no=` | customer | Validate policy before filing |
| `GET /api/garages` | customer | Network garages (wizard + edit) |
| `POST /api/claims` | customer | File a claim (kit shape: `garage_id`, `documents_submitted`, `estimate[]`); multiple claims per policy allowed |
| `GET /api/claims` | both | List/filter claims (`?status=&policy_no=&user_id=…`) |
| `GET /api/claims/{id}` | both | Full claim detail (docs, requirements, photos, estimate, events, `version`) |
| `PATCH /api/claims/{id}` | customer | Edit description/garage/declarations (`expected_version` → 409) |
| `PATCH /api/claims/{id}/status` | ops | Change status with audit note (`expected_version` → 409) |
| `POST /api/claims/{id}/notes` | ops | Append note (internal or customer-visible) |
| `POST /api/claims/{id}/estimate` | customer | Add estimate lines after filing |
| `POST /api/claims/{id}/photos` | customer | Upload damage photo |
| `POST /api/claims/{id}/documents` | customer | Upload a late/requested document |
| `POST /api/claims/{id}/document-requests` | ops | Request a document with a customer-visible reason |
| `GET /api/documents` | ops | Verification queue |
| `PATCH /api/documents/{id}` | ops | Verify/reject with remarks |
| `GET /api/claims/{id}/notifications` | customer | Per-claim notification inbox |
| `WS /ws/claims/{id}?viewer=customer\|ops` | both | Live sync events (outbox replay on connect) |
| `POST /api/admin/reset` | demo | Truncate + reseed from kit data |

## Structure

- `backend/` — FastAPI app (`app/`), packages for `models`, `schemas`,
  `repositories`, `services`, `routers`, `constants`, `utils`; Alembic
  migrations in `alembic/`; seed data in `seed_data/`; uploaded files in
  `uploads/`.
- `customer-app/` — customer-facing React app.
- `ops-app/` — operations-facing React app.

## What's built so far

The product is built in phases; everything below is implemented, migrated,
and tested.

### Phase 1 — Scaffold

Three apps wired together: React+Vite customer app (:3000), React+Vite ops
app (:3001), FastAPI backend (:8000) on PostgreSQL. CORS configured, `/health`
endpoint, both frontends talk only to the backend API.

### Phase 2 — Data model

10 tables (SQLAlchemy 2.x, Alembic-managed): `users`, `policies`, `garages`,
`claims`, `claim_documents`, `claim_document_requirements`, `claim_photos`,
`estimate_lines`, `claim_events`, `notifications` — plus `event_outbox`
(sync phase). Key conventions:

- Public claim IDs (`CL-0101…`) are separate from internal PKs.
- Money is NUMERIC; timestamps UTC; enums stored as strings.
- Natural-key FKs: `claims.policy_no → policies.policy_no`,
  `claims.garage_code → garages.garage_code`.
- Files live on disk (`uploads/claims/<claim_id>/…`); the DB keeps only paths.

### Phase 3 — Claims workflow (customer + ops)

**Customer app** — 5-step filing wizard (policy lookup, incident, declarations,
documents, review), claims list, track page with live status, damage-photo
uploads, repair-estimate editor, edit claim (description / garage /
declarations), per-claim notification inbox, vehicles/policies/profile/support
pages.

**Ops app** — claims queue with search/filter/sort/pagination, claim
workspace (status change with audit note, internal notes, document
verify/reject with remarks, itemized estimate table), verification queue,
SLA buckets, declaration monitoring, payouts/reports/customers pages with
charts and CSV export.

**Shared rules** — required documents per claim type come from the playbook
(`constants/playbook.py`): accident → RC, driving licence, repair estimate,
photos; theft → + FIR, both keys; flood/glass → RC, photos, repair estimate.
A claim lands in `docs_pending` when documents are missing, otherwise
`manual_review`. `estimated_payable_inr` stays NULL — payout calculation is
the (future) Level 2 engine's job.

### Phase 4 — Two-way portal synchronization

One claim ID, one source of truth (PostgreSQL), two portals kept live:

**Transactional outbox** (`services/sync_service.py`) — every mutation
records an event row in the *same DB transaction* as the change, then
publishes it after commit. If nobody is connected the row stays undelivered
and is replayed when a subscriber reconnects — the database, not memory, is
the source of truth.

**WebSocket** (`/ws/claims/{claim_id}?viewer=customer|ops`) — per-claim
subscription hub. Events use the contract
`{event_id, event_type, claim_id, entity_id, timestamp, message, audience}`.
Customer connections receive only `customer`/`all` audience events;
ops-internal notes and risk flags never reach the customer portal. On
connect, anything missed while offline is replayed from the outbox.

**Optimistic concurrency** — every claim response carries a `version`;
writes may pass `expected_version` and a stale write is rejected with
**409** ("someone else updated this claim — reload and retry").

**Event types published** — `DOCUMENT_UPLOADED`, `DOCUMENT_VERIFIED`,
`DOCUMENT_REJECTED`, `DOCUMENT_REQUESTED`, `CLAIM_STATUS_CHANGED`,
`CLAIM_UPDATED`, `CLAIM_ACTIVITY_CREATED`.

**Document requests & resubmission loop** — ops can request an additional
document (even one outside the playbook) with a customer-visible reason. The
requirement appears in the customer's "we still need from you" list. If ops
rejects a document, its requirement flips back to *missing* so the customer
can resubmit — the old document record is kept (append-only history,
nothing overwritten).

**Frontend sync** — both apps use a `useClaimSocket` hook (exponential-backoff
reconnect + API refetch on reconnect) and a toast system. The customer track
page stages multiple documents and submits them with one explicit
**Update Claim** button; ops has a **Request document** modal and live
refresh on every customer action.

**Customer identity scoping** — policies are linked to customer accounts
(`policies.user_id`, seeded one user per policy holder). The customer portal
picks a demo identity (persisted in localStorage, switchable on the Policies
and Profile pages) and every "my data" page — policies, vehicles, claims,
dashboard, notifications — is scoped server-side via `?user_id=`. A customer
sees only their own policies and claims, never another holder's. Multiple
claims on the same policy are supported: the policy card's **File another
claim** link prefills the wizard with that policy and skips the lookup step.

### Tests

```bash
cd backend && ./venv/bin/pytest tests/ -q   # 14 tests, isolated claimdesk_test DB
```

Covers model registration, claims workflow, and the sync guarantees:
upload → event + version bump, reject → requirement reopens → resubmit
keeps history, 409 on stale version, document request extends the
requirement list and unblocks upload.

## End-to-end workflow (what a user can do today)

1. **Customer files a claim** — enters policy + registration, describes the
   incident, answers declarations, lists documents. The claim gets a public
   ID and lands in `docs_pending` (or `manual_review` when complete).
2. **Customer adds photos / late documents / estimate lines** — each upload
   is persisted, satisfies its requirement, bumps the claim version, and
   emits a sync event.
3. **Ops picks it up** — the claim appears in the queue; the workspace shows
   overview, submitted documents (with verification status), itemized
   estimate, and the audit trail. Ops can change status (with audit note),
   add internal notes, verify or reject documents with remarks, or request
   additional documents — every action is an append-only audit event, never a
   silent overwrite.
4. **Both portals stay in sync live** — customer uploads appear in ops
   without refresh; status changes, rejections, and document requests appear
   for the customer without refresh, via WebSocket + outbox replay.
5. **Resubmission loop** — a rejected document reopens its requirement; the
   customer replaces the file; ops sees the new submission live. Old records
   are never overwritten.
6. **Conflicts are safe** — if two writers touch the same claim, the stale
   one gets a 409 and reloads current state instead of clobbering.
7. **Demo reset** — `POST /api/admin/reset` truncates and reseeds the
   database from the buildathon kit data (`backend/seed_data/`).

## Feature map

Architecture and live-sync flow (every arrow is a feature that exists today):

```mermaid
flowchart TB
    subgraph CUSTOMER["Customer app — React+Vite :3000"]
        direction TB
        C1["Filing wizard (5 steps)<br/>policy → incident → garage → docs → estimate"]
        C2["Track claim<br/>status • timeline • photos • documents"]
        C3["My policies / vehicles / claims<br/>demo identity scoping (?user_id=)"]
        C4["Update Claim<br/>stage multiple docs, submit once"]
        C5["Notifications inbox<br/>per-claim events"]
    end

    subgraph OPS["Ops app — React+Vite :3001"]
        direction TB
        O1["Claims queue<br/>search • filters • pagination"]
        O2["Claim workspace<br/>status + audit note • internal notes"]
        O3["Document verify / reject<br/>with remarks"]
        O4["Request document modal<br/>customer-visible reason"]
        O5["Dashboards • verification queue<br/>SLA • reports (CSV)"]
    end

    subgraph BACKEND["FastAPI backend — :8000"]
        direction TB
        R["REST API routers<br/>claims • policies • documents<br/>notifications • admin"]
        S["Services<br/>claim_service (workflow + version bump)<br/>sync_service (outbox) • seed_service"]
        HUB["WebSocket hub<br/>/ws/claims/:claim_id?viewer=customer|ops"]
        OB[("event_outbox<br/>transactional outbox")]
    end

    DB[(PostgreSQL<br/>11 tables + event_outbox)]
    FS[("uploads/<br/>photos & documents on disk")]

    C1 --> R
    C2 --> R
    C3 --> R
    C4 --> R
    C5 --> R
    O1 --> R
    O2 --> R
    O3 --> R
    O4 --> R
    O5 --> R

    R --> S
    S --> DB
    S --> FS
    S -- "same transaction" --> OB
    OB -- "publish after commit" --> HUB
    HUB -- "live events (customer audience)" --> C2
    HUB -- "live events (all audiences)" --> O2
    HUB -- "replay missed events on reconnect" --> C2
```

Claim lifecycle (statuses implemented end-to-end, with the sync loops):

```mermaid
stateDiagram-v2
    direction LR

    [*] --> docs_pending: Customer files claim<br/>(some documents missing)
    [*] --> manual_review: Customer files claim<br/>(all documents listed)

    docs_pending --> manual_review: Customer uploads docs<br/>("Update Claim" / photos)

    manual_review --> senior_review: Ops escalates
    manual_review --> fast_track_approved: Ops fast-tracks
    manual_review --> approved: Ops approves
    manual_review --> reject_recommended: Ops recommends rejection

    senior_review --> approved
    senior_review --> reject_recommended

    fast_track_approved --> approved
    approved --> customer_confirmation: Payout confirmation
    approved --> settled: Settled

    customer_confirmation --> settled
    reject_recommended --> rejected
    rejected --> auto_closed

    docs_pending --> docs_pending: Ops rejects a document →<br/>requirement reopens, customer resubmits
    note right of docs_pending
        Ops can request an extra document
        from ANY status: it appears in
        "we still need from you"
    end note

    settled --> [*]
    auto_closed --> [*]
```

Standalone copies live in `docs/feature-map.mmd` and
`docs/claim-lifecycle.mmd`.

## Known gaps / honest limits

- **No authentication yet.** The `users` table and role enum exist, but there
  are no login endpoints; both frontends run in demo mode with preview login
  screens. WS visibility is enforced by `viewer` query param + audience
  filtering, not by token identity — real auth is a planned phase.
- **Level 2/3 not built**: triage rules R1–R8, payout engine, SLA jobs, and
  risk scoring are honest placeholders in the ops app (no silent mocks).
- `estimated_payable_inr` is always NULL until the Level 2 payout engine
  lands.
