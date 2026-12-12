# SetuHire end-to-end tests

Browser and API tests for the whole app, written with
[Playwright](https://playwright.dev) and [Playwright CLI](https://github.com/microsoft/playwright-cli).

They run against a **local copy of everything**:

| Piece | Where | What it is |
| --- | --- | --- |
| Web app | http://localhost:3100 | the real `web/` app |
| API | http://localhost:8100 | the real `api/` app |
| Auth | http://localhost:9199 | `fake-auth/server.mjs`, a small stand-in for Supabase Auth (email sign-up and links, password sign-in, reset, Google, ES256 tokens) |
| Database | local Postgres, database `setuhire_e2e` | `api/tests/sql/supabase_stub.sql` + `api/migrations` + `db/seed.sql` |

No Supabase keys or other secrets are needed, and nothing here can reach the
live Supabase project: `scripts/db-reset.mjs` refuses any database that isn't
on localhost with `e2e` in its name, and so does the fake auth server.

## Run them

You need Node 22, Python 3.12 with `pip install -r api/requirements.txt`, and
Postgres 16 on port 5432 (user `postgres`, password `postgres`). With Docker:

```bash
docker run -d --name setuhire-e2e-db -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16
```

Then, once:

```bash
cd web && npm ci && cd ..
cd e2e && npm install && npx playwright install chromium
```

And each time:

```bash
cd e2e
npm test                  # everything (resets the e2e database first)
npm run test:api          # API checks only, no browser
npx playwright test tests/dashboard.spec.ts --headed   # one file, watching the browser
npm run report            # open the HTML report
```

Stop your own `npm run dev` in `web/` first: both use `web/.next`.

## Playwright CLI

`@playwright/cli` drives a browser from the terminal, one command at a time,
which is handy for exploring a screen or fixing a broken test.

```bash
npm run stack             # terminal 1: web + API + fake auth, on the ports above
npm run cli:smoke         # terminal 2: scripted walk with playwright-cli (cli/smoke.sh)
```

Exploring by hand:

```bash
npx playwright-cli open http://localhost:3100/sign-in
npx playwright-cli snapshot                     # page tree with element refs
npx playwright-cli fill 'input[name="email"]' someone@example.test
npx playwright-cli click "getByRole('button', { name: 'Sign In with Email' })"
npx playwright-cli generate-locator e42          # turn a ref into a locator for a test
npx playwright-cli close
```

Test users are made with `POST http://localhost:9199/__e2e/users`, and the
emails the fake auth "sends" are at `GET /__e2e/mailbox?email=...`.

## What's covered

See `specs/setuhire.plan.md`. In short: landing page and sign-in redirects,
email sign-up with links, sign-in errors, password reset, Google sign-in,
onboarding (both steps, checks, chips, editing), the matched jobs list
(ranking, search, 80%+ filter, paging, side panel, empty and error states),
job details (Markdown, unsafe HTML, apply links, missing jobs), phone
layouts, and the API (tokens, validation, ranking, paging, search,
rate limits, CORS).

The expected scores in `db/seed.sql` were worked out with `api/app/scoring.py`.
If scoring changes on purpose, update the seed comments and the numbers in
the tests together.

## CI

`.github/workflows/e2e.yml` runs all of this on GitHub Actions with a
production build of the web app, then the Playwright CLI walk, and uploads
the HTML report as an artifact.
