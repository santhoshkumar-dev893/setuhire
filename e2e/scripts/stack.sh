#!/usr/bin/env bash
# Starts the same local stack the Playwright tests use (fake auth on 9199,
# API on 8100, web on 3100) and keeps it running until Ctrl+C.
# Use it with cli/smoke.sh, or to explore the app with playwright-cli.
# Nothing here talks to Supabase: data lives in the local setuhire_e2e database.
set -euo pipefail
cd "$(dirname "$0")/.."

export E2E_DATABASE_URL="${E2E_DATABASE_URL:-postgres://postgres:postgres@localhost:5432/setuhire_e2e}"
AUTH_URL="http://localhost:9199"
API_URL="http://localhost:8100"
WEB_URL="http://localhost:3100"

node scripts/db-reset.mjs

pids=()
cleanup() { kill "${pids[@]}" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

FAKE_AUTH_PORT=9199 FAKE_AUTH_URL="$AUTH_URL" node fake-auth/server.mjs &
pids+=($!)

(
  cd ../api
  DATABASE_URL="${E2E_DATABASE_URL/postgres:\/\//postgresql+psycopg://}" \
  SUPABASE_URL="$AUTH_URL" SUPABASE_JWT_SECRET="" \
  CORS_ORIGINS="[\"$WEB_URL\"]" INTERNAL_SECRET="e2e-only" \
  exec "${E2E_PYTHON:-python}" -m uvicorn app.main:app --port 8100 --proxy-headers --forwarded-allow-ips='*'
) &
pids+=($!)

(
  cd ../web
  NEXT_PUBLIC_API_URL="$API_URL" NEXT_PUBLIC_SUPABASE_URL="$AUTH_URL" NEXT_PUBLIC_SUPABASE_ANON_KEY="e2e-anon-key" \
  exec npm run dev -- --port 3100
) &
pids+=($!)

echo "Stack starting: web $WEB_URL, API $API_URL, fake auth $AUTH_URL. Ctrl+C stops it."
wait
