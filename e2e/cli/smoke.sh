#!/usr/bin/env bash
# A quick end-to-end walk through SetuHire driven by Playwright CLI
# (https://github.com/microsoft/playwright-cli), the way an agent or a person
# would explore the app from a terminal.
#
#   Terminal 1:  npm run stack          (local web + API + fake auth)
#   Terminal 2:  npm run cli:smoke
#
# Uses a throwaway test user in the local e2e database only.
set -euo pipefail

WEB="${WEB_URL:-http://localhost:3100}"
API="${API_URL:-http://localhost:8100}"
AUTH="${AUTH_URL:-http://localhost:9199}"
CLI="npx --no-install playwright-cli -s=setuhire-smoke"
EMAIL="e2e-cli-$(date +%s)@example.test"
PASSWORD="Correct-Horse-9"

fail() { echo "FAIL: $*" >&2; $CLI screenshot --filename=test-results/cli-smoke-failure.png >/dev/null 2>&1 || true; exit 1; }
path() { $CLI --raw eval "() => location.pathname"; }
expect_path() {
  for _ in $(seq 1 30); do [[ "$(path)" == *"$1"* ]] && return 0; sleep 0.5; done
  fail "expected to be on $1, was on $(path)"
}
expect_text() {
  for _ in $(seq 1 30); do $CLI find "$1" 2>/dev/null | grep -qiF "$1" && return 0; sleep 0.5; done
  fail "expected to see \"$1\""
}

echo "1. Test user with a profile"
curl -sf -X POST "$AUTH/__e2e/users" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"user_metadata\":{\"full_name\":\"CLI Tester\"}}" >/dev/null
TOKEN=$(curl -sf -X POST "$AUTH/auth/v1/token?grant_type=password" -H 'content-type: application/json' -H 'apikey: e2e-anon-key' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" | node -e 'process.stdin.on("data",d=>process.stdout.write(JSON.parse(d).access_token))')
curl -sf -X PUT "$API/me/profile" -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"full_name":"CLI Tester","skills":["Python","FastAPI","PostgreSQL","Docker"],"target_roles":["Backend Engineer"],"exp_years":4,"current_ctc_lpa":16,"expected_ctc_lpa":20,"notice_days":30,"cities":["Bengaluru"],"work_modes":["hybrid","onsite"],"digest_opt_in":false}' >/dev/null

trap '$CLI close >/dev/null 2>&1 || true' EXIT

echo "2. Signed-out visit to the dashboard goes to sign-in"
$CLI open "$WEB/dashboard" >/dev/null
expect_path "/sign-in"

echo "3. Sign in"
$CLI fill 'input[name="email"]' "$EMAIL" >/dev/null
$CLI fill 'input[name="password"]' "$PASSWORD" >/dev/null
$CLI click "getByRole('button', { name: 'Sign In with Email' })" >/dev/null
expect_path "/dashboard"
expect_text "56 matched roles"

echo "4. Best match is first"
first=$($CLI --raw eval "() => document.querySelector('section[aria-label=\"Matched jobs list\"] button[aria-pressed] h2')?.textContent")
[[ "$first" == *"Senior Backend Engineer"* ]] || fail "first job was $first"

echo "5. 80%+ filter"
$CLI click "getByRole('button', { name: '80%+ Match Only' })" >/dev/null
expect_text "2 matched roles"

echo "6. Job details, with the description's HTML kept inert"
$CLI goto "$WEB/jobs/e2e-job-008" >/dev/null
expect_text "About the role"
xss=$($CLI --raw eval "() => String(window.__xss)")
[[ "$xss" == *undefined* ]] || fail "script in the job post ran (window.__xss=$xss)"

echo "7. Sign out"
$CLI click "getByRole('button', { name: 'Sign out' })" >/dev/null
expect_path "/sign-in"

echo "Playwright CLI smoke walk passed."
