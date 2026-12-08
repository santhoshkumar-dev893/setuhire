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

1. In the Supabase SQL editor, run each file in `api/migrations/` in order (`001_…`, `002_…`). They are safe to run again.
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

## How the match score works

`api/app/scoring.py` scores every active job against the user's profile on each request (no stored scores):

| Pillar | Weight | Compares |
| --- | --- | --- |
| Skills & Domain | 50 | Your skills with the job's extracted skills (a missing must-have counts double), plus the title against your target roles |
| CTC & Notice | 25 | Your expected CTC with the job's ₹ LPA band, and your notice period with theirs |
| Location & Experience | 25 | The job's city and work mode with yours, and your years with the job's range |

When a post doesn't state something (most don't publish salary), that part scores a neutral 60% instead of 0. Jobs in a city you didn't pick are hidden unless they're remote. Jobs below `MIN_MATCH_SCORE` (50) are left out of Matched Jobs. Weights can be changed with `SCORE_WEIGHT_*` in `api/.env`.

## Design

See the [low-level design](https://claude.ai/artifact/NQ83Xwn46giJiXAzMzExe3) for the database tables, endpoints, scoring and PR plan.

## Rate limits

- Sign-up, sign-in and password emails: Supabase Auth's built-in limits (Supabase dashboard > Authentication > Rate Limits).
- Our API: 120 requests a minute per IP address by default (`RATE_LIMIT_DEFAULT`), in `api/app/ratelimit.py`. Over the limit, the API answers `429 Too Many Requests`.

## Supabase Auth setup (one time)

1. **Authentication > URL Configuration**: set Site URL to `http://localhost:3000` for now (your Vercel URL later), and add `http://localhost:3000/auth/callback` to Redirect URLs.
2. **Authentication > Sign In / Providers > Email**: keep "Confirm email" on.
3. **Authentication > Emails > Templates** (on the free plan this needs custom SMTP first, see step 5): point the email links at our `/auth/confirm` page, so they work even when opened in another browser or on your phone. Until then, the default links still work through `/auth/callback`, but only when opened in the same browser where you signed up or asked for the reset. In each template, replace `{{ .ConfirmationURL }}` with:
   - **Confirm signup**: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/onboarding`
   - **Reset password**: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`
4. **Google sign-in**: in [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an OAuth client ID (type "Web application"). Add `https://YOUR-REF.supabase.co/auth/v1/callback` as an authorised redirect URI. Paste the client ID and secret into **Authentication > Sign In / Providers > Google** and enable it.
5. Supabase's built-in email sender only allows about 2 emails an hour. Connect your own sender under **Authentication > Emails > SMTP Settings**: Brevo's free plan (300/day, host `smtp-relay.brevo.com`, port 587) works with just a verified Gmail sender; Resend needs your own domain. This also unlocks template editing on the free plan.

## Tests

`cd api && pytest` runs the tests. The database tests (profiles, skills, jobs) need a throwaway Postgres and are skipped unless `TEST_DATABASE_URL` is set, for example `TEST_DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5432/postgres`. Each run creates and then drops its own temporary database, so it never touches real data. CI runs them against a Postgres container.
