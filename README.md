# ClaimDesk

Claims product for car insurance: a customer app for filing and tracking
claims, an ops desk for the claims team, and a shared backend API on top of
PostgreSQL. Straightforward claims are triaged, fast-tracked and approved
automatically by a deterministic, fully audited rules engine; everything
else routes to a human with the evidence attached.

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
| `POST /api/auth/register` | public | Create an account (customer by default) + get a JWT |
| `POST /api/auth/login` | public | Exchange email + password for a JWT |
| `GET /api/auth/me` | any signed-in | The authenticated account |
| `GET /api/policies` | signed-in | List policies — customers always get only their own; ops may scope with `?user_id=` |
| `POST /api/policies` | customer | Add a vehicle: issue a new policy for the signed-in customer's car (reg no must be unique) |
| `GET /api/policies/lookup?policy_no=&reg_no=` | customer | Validate policy before filing (own policies only) |
| `GET /api/garages` | signed-in | Network garages (wizard + edit) |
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
| `POST /api/automation/claims/{id}/evaluate` | ops | Run the deterministic triage engine (stores full evaluation) |
| `GET /api/automation/claims/{id}/result` | ops | Latest triage result (rule checks, risk indicators) |
| `GET /api/automation/fast-track/queue` | ops | Claims recommended for fast-track confirmation |
| `POST /api/automation/claims/{id}/fast-track` | ops | Authorize fast-track (re-runs every mandatory rule) |
| `POST /api/automation/claims/{id}/recalculate-payout` | ops | Recompute the payout estimate from current inputs |
| `GET /api/automation/claims/{id}/payout` | both | Ops: full breakdown. Customer: approved amount only |
| `GET /api/automation/sla/overview` | ops | All SLA clocks with remaining time / state |
| `GET /api/automation/sla/breaches` | ops | Breached SLA clocks |
| `GET /api/automation/rules` | ops | The active, versioned ruleset |
| `GET /api/automation/decisions/{id}` | ops | Decision audit trail for a claim |
| `GET /api/automation/dashboard` | ops | Automation KPIs (evaluated, fast-tracked, auto-approved, SLA) |
| `WS /ws/claims/{id}?token=<JWT>` | signed-in | Live sync events (role + ownership from the token; outbox replay on connect) |
| `POST /api/admin/reset` | demo | Truncate + reseed from kit data |

## Structure

- `backend/` — FastAPI app (`app/`, incl. `app/jobs/` for the SLA monitor),
  packages for `models`, `schemas`, `repositories`, `services` (claims,
  policy issuing, sync/outbox, and the Level 2 engine: `triage_service`,
  `fast_track_service`, `payout_service`, `sla_service`,
  `automation_notification_service`, `automation_pipeline`), `routers`
  (incl. `routers/automation.py`), `constants` (playbook +
  `automation_rules.py` ruleset), `utils`; Alembic migrations in `alembic/`;
  seed data in `seed_data/`; uploaded files in `uploads/`.
- `customer-app/` — customer-facing React app.
- `ops-app/` — operations-facing React app (incl. the Automation dashboard,
  real SLA page, and the claim workspace's Automation tab).

## What's built so far

The product is built in phases; everything below is implemented, migrated,
and tested.

### Phase 1 — Scaffold

Three apps wired together: React+Vite customer app (:3000), React+Vite ops
app (:3001), FastAPI backend (:8000) on PostgreSQL. CORS configured, `/health`
endpoint, both frontends talk only to the backend API.

### Phase 2 — Data model

15 tables (SQLAlchemy 2.x, Alembic-managed): `users`, `policies`, `garages`,
`claims`, `claim_documents`, `claim_document_requirements`, `claim_photos`,
`estimate_lines`, `claim_events`, `notifications` — plus `event_outbox`
(sync phase) and the Level 2 automation tables `claim_triage_results`,
`claim_automation_decisions`, `payout_calculations`, `sla_tracking`,
`automation_run_state`. Key conventions:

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
`manual_review`. Theft claims skip the garage step entirely
(`claims.garage_code` is nullable); every other claim type still requires
one. `estimated_payable_inr` is filled by the Level 2 payout engine when a
claim is approved (see the Level 2 section below).

### Phase 4 — Two-way portal synchronization

One claim ID, one source of truth (PostgreSQL), two portals kept live:

**Transactional outbox** (`services/sync_service.py`) — every mutation
records an event row in the *same DB transaction* as the change, then
publishes it after commit. If nobody is connected the row stays undelivered
and is replayed when a subscriber reconnects — the database, not memory, is
the source of truth.

**WebSocket** (`/ws/claims/{claim_id}?token=<JWT>`) — per-claim
subscription hub. The token is validated before the socket is accepted, the
viewer's role comes from the JWT (never a client-declared query param), and a
customer can only attach to claims on their own policies. Events use the
contract
`{event_id, event_type, claim_id, entity_id, timestamp, message, audience}`.
Customer connections receive only `customer`/`all` audience events;
ops-internal notes and risk flags never reach the customer portal. On
connect, anything missed while offline is replayed from the outbox.

**Optimistic concurrency** — every claim response carries a `version`;
writes may pass `expected_version` and a stale write is rejected with
**409** ("someone else updated this claim — reload and retry").

**Event types published** — `DOCUMENT_UPLOADED`, `DOCUMENT_VERIFIED`,
`DOCUMENT_REJECTED`, `DOCUMENT_REQUESTED`, `CLAIM_STATUS_CHANGED`,
`CLAIM_UPDATED`, `CLAIM_ACTIVITY_CREATED`, plus the automation events
`PAYOUT_ESTIMATED`, `RISK_INDICATOR`, `SLA_WARNING`, `SLA_BREACH`,
`SLA_ESCALATED`, and per-event customer/ops notification events
(`CUSTOMER_*`, `OPS_*`) generated idempotently by the notification engine.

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
(`policies.user_id`, seeded one user per policy holder). After signing in,
every "my data" page — policies, vehicles, claims, dashboard, notifications —
is scoped server-side by the token's account (the `?user_id=` param is
ops-only; customers can never scope to someone else). A customer sees only
their own policies and claims, never another holder's. Multiple claims on the
same policy are supported: the policy card's **File another claim** link
prefills the wizard with that policy and skips the lookup step.

**Multiple vehicles per customer** — a customer can insure more than one car.
The Vehicles page has an **Add vehicle** form (registration, make & model,
city, IDV, zero-dep add-on); submitting it issues a real one-year policy
(`POST /api/policies`, customer-only) whose number continues the seeded
sequence (`MP-1013`, `MP-1014`, …) with the base OD premium estimated at ~3%
of IDV. The new car appears on My vehicles and My policies, is set as the
active policy for the dashboard/filing context, and accepts claims exactly
like a seeded one. Duplicate registrations are rejected with **409**.

**Authentication & roles** — `POST /api/auth/register`, `POST /api/auth/login`
and `GET /api/auth/me` issue HS256 JWTs (PyJWT); passwords are stored as
PBKDF2-HMAC-SHA256 hashes. Every API route requires a bearer token:

- **Customers** (self-registered or seeded holders) can file claims, upload
  documents/photos, and read only claims on their own policies — ownership is
  enforced server-side (`authorize_claim_access`), not hidden in the UI.
- **Ops** (seeded `ops@claimdesk.dev`) additionally performs status changes,
  notes, document verification and document requests; those endpoints are
  role-guarded (`require_ops`), and admin reset is ops-only.
- **WebSocket** connections authenticate with `?token=<JWT>`; the role comes
  from the token (never a client-declared viewer param), customer sockets
  only attach to their own claims, and ops-audience events are filtered out
  at send time for customer connections.

Both frontends have login/register screens with route guards; the token is
kept in localStorage, attached to every request by the API client, and a 401
clears the session and returns to the login screen. Demo credentials are
shown on the login screens (all seeded holders use `demo1234`).

### Tests

```bash
cd backend && ./venv/bin/pytest tests/ -q   # 27 tests, isolated test DBs
```

Covers model registration, claims workflow, sync guarantees (upload → event +
version bump, reject → reopen → resubmit, 409 on stale version), and the 10
Level 2 automation scenarios (`tests/test_automation.py`).

## Level 2 automation (deterministic engine)

Straightforward claims are identified and approved automatically by explicit,
versioned rules (`backend/constants/automation_rules.py`, ruleset v2.0) —
no AI, no scores, no randomness. Every decision is stored with its full
rule-check evidence in `claim_triage_results` and
`claim_automation_decisions`.

**Triage** runs on filing, after every document verification, and after
estimate updates. Each check (`POLICY_ACTIVE`, `DOCS_ALL_VERIFIED`,
`NO_DUPLICATE_ACTIVE_CLAIM`, `NO_HIGH_SEVERITY_RISK`, …) returns a structured
`{rule_id, category, passed, severity, message, evidence}` record. Routing:

| All mandatory rules pass? | Routing |
|---|---|
| Yes, estimate ≤ ₹60,000 | `FAST_TRACK_CANDIDATE` → **auto-approved** (decision source `system`) with a computed payout |
| Yes, estimate > ₹60,000 | `SENIOR_REVIEW_REQUIRED` (never auto-approved) |
| Documents missing/unverified | `DOCUMENTS_PENDING` |
| High-severity risk indicator | `VERIFICATION_REQUIRED` (a human verifies — indicators are never treated as fraud proof) |
| Any other rule failed | `MANUAL_REVIEW` |

**Fast-track** auto-approval requires every mandatory rule to pass, the
claim type to be eligible (accident / flood / glass — theft needs FIR
verification), and the payout to be computable from configured terms. It
moves the claim through the *existing* state machine
(`fast_track_approved` → `approved`), computes the payout, and records
`AUTO_APPROVAL` with source `system`. Ops can also confirm candidates
manually via the queue (`POST /api/automation/claims/{id}/fast-track`).

**Payout calculator** (`services/payout_service.py`): Decimal-only
arithmetic, per-line depreciation by part material (waived by zero-dep except
glass), deductible by claim type, capped at the policy IDV. A missing term
(unknown part material, zero IDV) stores a `requires_manual_review`
calculation instead of guessing. Full breakdown is ops-only; customers see
the approved amount on `claims.estimated_payable_inr`.

**Notifications** reuse the transactional outbox: idempotency keys
(`automation_run_state`) make retries/replays non-duplicating; customer and
ops audiences are kept separate.

**SLA engine**: a clock per workflow stage (`sla_tracking`) with configurable
hour targets; an in-process monitor job (60s, idempotent) warns ops before
the deadline, marks breaches, and escalates with an audit event — it never
changes a claim's status. Ops sees live clocks on the SLA page, KPIs and the
fast-track queue on the Automation page, and per-claim triage/payout/decisions
in the claim workspace's **Automation** tab.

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
7. **Straightforward claims approve themselves** — once every document is
   verified and the estimate is within the fast-track limit, the engine
   fast-tracks and approves the claim with a computed payout, the customer
   sees "Approved · the payout is being processed" live, and the full rule
   evidence is in the ops Automation tab.
8. **Demo reset** — `POST /api/admin/reset` truncates and reseeds the
   database from the buildathon kit data (`backend/seed_data/`).

## Feature map

Architecture and live-sync flow (every arrow is a feature that exists today):

```mermaid
flowchart TB
    subgraph CUSTOMER["Customer app — React+Vite :3000"]
        direction TB
        C1["Filing wizard (5 steps)<br/>policy → incident → garage → docs → estimate"]
        C2["Track claim<br/>status • timeline • photos • documents<br/>live approved amount"]
        C3["My policies / vehicles / claims<br/>account-scoped • multi-vehicle<br/>(Add vehicle issues a real policy)"]
        C4["Update Claim<br/>stage multiple docs, submit once"]
        C5["Notifications inbox<br/>per-claim events"]
    end

    subgraph OPS["Ops app — React+Vite :3001"]
        direction TB
        O1["Claims queue<br/>search • filters • pagination"]
        O2["Claim workspace<br/>status + audit note • internal notes<br/>Automation tab (rules • payout • decisions)"]
        O3["Document verify / reject<br/>with remarks — triggers re-triage"]
        O4["Request document modal<br/>customer-visible reason"]
        O5["Automation dashboard (fast-track queue)<br/>real SLA clocks • reports (CSV)"]
    end

    subgraph BACKEND["FastAPI backend — :8000"]
        direction TB
        R["REST API routers<br/>claims • policies • documents<br/>notifications • automation • admin"]
        S["Services<br/>claim_service (workflow + version bump)<br/>triage • fast_track • payout • SLA"]
        HUB["WebSocket hub<br/>/ws/claims/:claim_id?token=JWT"]
        OB[("event_outbox<br/>transactional outbox + idempotency keys")]
        JOB["SLA monitor job<br/>(60s, idempotent)"]
    end

    DB[(PostgreSQL<br/>15 tables incl. triage/decision/<br/>payout/SLA history)]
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
    JOB --> S
```

Claim lifecycle (statuses implemented end-to-end, with the automation paths):

```mermaid
stateDiagram-v2
    direction LR

    [*] --> docs_pending: Customer files claim<br/>(some documents missing)
    [*] --> manual_review: Customer files claim<br/>(all documents listed)

    docs_pending --> manual_review: Customer uploads docs<br/>("Update Claim" / photos)

    manual_review --> senior_review: Ops escalates<br/>(or estimate > auto-approval ceiling)
    manual_review --> fast_track_approved: Automation fast-tracks<br/>(all rules pass, estimate ≤ ₹60k)
    manual_review --> approved: Ops approves
    manual_review --> reject_recommended: Ops recommends rejection

    senior_review --> approved
    senior_review --> reject_recommended

    fast_track_approved --> approved: Payout computed →<br/>system completes approval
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

- **Demo-grade auth.** Real login/register/JWT exists (see Authentication &
  roles above), but tokens never expire server-side (no revocation list), and
  ops accounts are self-registrable via the customer register endpoint
  (`role: "ops"`) — a production system would provision ops staff through an
  invite/admin flow instead. Demo login screens show shared seed credentials.
- **Automation rules are demo config, not actuarial fact.** The Level 2
  engine is fully deterministic and audited, but thresholds (₹60,000
  fast-track limit, deductibles by claim type, depreciation rates by part
  material, SLA hours) are illustrative values in
  `backend/constants/automation_rules.py`, not real ACKO policy terms. In
  production these come from underwriting-configured policy records.
- **Fast-track excludes theft** (FIR/police verification is not
  deterministically automatable) and any claim whose payout cannot be
  computed from configured terms (unknown part material, missing policy IDV).
- **SLA monitor runs in-process** (asyncio task in the FastAPI lifespan, 60s
  interval, idempotent via `automation_run_state` keys). A production
  deployment would run it as a separate worker/scheduler for
  multi-instance safety.
- **Ops-confirmation mode is implemented but off**: with
  `FAST_TRACK.auto_approval.enabled = true` the system authorizes
  straightforward claims itself; setting it to `false` routes candidates to
  the ops fast-track queue for human confirmation instead.
- Risk indicators route claims to humans and never auto-reject — but the
  indicator set (declarations, late reporting, estimate-to-IDV ratio) is
  deliberately minimal for the buildathon.
