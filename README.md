# SetuHire

Jobs ranked for your skills, expected CTC, notice period and city. Tech and product roles in Bengaluru, Hyderabad and Pune.

Jobs come from the daily ingest in [job-scraper](https://github.com/santhoshkumar-dev893/job-scraper), which writes the `public.jobs` table in Supabase. This repo only reads that table.

| Folder | What | Runs on |
| --- | --- | --- |
| `api/` | Python 3.12, FastAPI, SQLAlchemy | Render (free) |
| `web/` | Next.js, TypeScript, Tailwind | Vercel (free) |
| `api/migrations/` | SQL for the `app` schema | Supabase SQL editor |

## Run it locally

One-time setup:

1. In the Supabase SQL editor, run `api/migrations/001_app_schema.sql`.
2. `cp api/.env.example api/.env` and fill in `DATABASE_URL` and `SUPABASE_URL` (Supabase > Connect, and Project Settings > API).
3. `cp web/.env.example web/.env.local` and fill in the Supabase URL and anon key.

API (terminal 1):

```bash
cd api
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload       # http://localhost:8000/docs
pytest                              # tests
```

Web (terminal 2):

```bash
cd web
npm install
npm run dev                         # http://localhost:3000
```

Check the database connection: open http://localhost:8000/health/db. It should show the number of active jobs.

## How sign-in works

Supabase Auth handles sign-up, passwords, email links and Google. The web app gets a token from Supabase and sends it to the API as `Authorization: Bearer <token>`. The API checks the token's signature with Supabase's public keys (`app/auth.py`) and uses the user id inside it. The API never sees passwords.

## Design

See the [low-level design](https://claude.ai/artifact/NQ83Xwn46giJiXAzMzExe3) for the database tables, endpoints, scoring and PR plan.
