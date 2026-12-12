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

## Structure

- `backend/` — FastAPI app (`app/`), packages for `models`, `schemas`,
  `repositories`, `services`, `routers`, `constants`, `utils`; Alembic
  migrations in `alembic/`; seed data in `seed_data/`; uploaded files in
  `uploads/`.
- `customer-app/` — customer-facing React app.
- `ops-app/` — operations-facing React app.
