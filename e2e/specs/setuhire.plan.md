# SetuHire end-to-end test plan

Written with Playwright CLI's plan → generate → heal workflow
(`playwright-cli install --skills` adds the guide for coding agents).
Each scenario below has a test in `tests/`; the file is named after it.

Test data: `db/seed.sql`. The Priya persona (Python, FastAPI, PostgreSQL,
Docker; Backend Engineer; 4 yrs; ₹20 LPA; 30-day notice; Bengaluru;
hybrid/onsite) gets these scores:

| Job | Score | Shown in Matched Jobs? |
| --- | --- | --- |
| Acme Fintech, Senior Backend Engineer | 100 | yes, first |
| Safe Render Pvt Ltd, Backend Engineer (raw HTML in description) | 94 | yes |
| Nimbus Cloud, Backend Engineer (Remote) | 79 | yes |
| 52 × Filler Co N, Platform Engineer N | 77 | yes |
| Zenith Labs, Python Developer | 56 | yes, last |
| Quick Data Services, Data Entry Operator | 26 | no (below 50) |
| Deccan Systems (Pune) | – | no (other city, not remote) |
| Old Corp (closed) | – | no, but its page opens |
| Acme duplicate | – | no |

So Priya has 56 matches (page of 50 + "Show more (6 left)"), 2 at 80%+, and
the feed has 58 open jobs.

## 1. Landing and route guards (`landing.spec.ts`)
- Landing page shows the pitch and links to Create an account / Sign in.
- Signed-out visit to /dashboard, /onboarding or /jobs/x goes to /sign-in?next=….
- After sign-in, the user lands on the page in `next`.
- `next` pointing to another site (`https://evil.example`, `//evil.example`) is ignored.
- A signed-in user who opens /sign-in or /sign-up is sent to /dashboard.

## 2. Accounts (`auth.spec.ts`)
- Sign up with email → "Check your inbox" → email link → onboarding.
- Sign-up password under 8 characters is refused before anything is sent.
- Sign-up must tick the Terms box (browser stops the form).
- Sign up again with a registered email → "You already have an account".
- Resend link on the verify page sends a new email; only the newest link works.
- Sign in before verifying → "Please verify your email first" with a resend link.
- Wrong password → "Email or password is incorrect."
- Expired or used email link → the "link has expired" message on sign-in.
- Email link opened through /auth/confirm (token_hash, as in the README templates).
- Forgot password → reset link → set new password → old password stops working.
- Reset form: mismatched passwords, short password.
- Continue with Google (fake Google page) → onboarding for a new user, dashboard for a returning one.
- Sign out returns to /sign-in and the dashboard is no longer reachable.

## 3. Onboarding (`onboarding.spec.ts`)
- New users are sent to onboarding from the dashboard (no profile yet).
- Name is prefilled from sign-up.
- Step 1 checks: no skills, missing or out-of-range experience, no city, no work mode.
- Skill suggestions come from the skills table; rejected skills are never suggested.
- Chips: add with Enter or comma, remove with the × button, at most 5 target titles.
- Step 2 checks: expected CTC required, notice period required, current CTC must be a number.
- Back keeps what was typed.
- Saving goes to Matched Jobs, and the profile summary shows in the side bar.
- Profile (edit) is prefilled and saving changes the results.

## 4. Matched Jobs (`dashboard.spec.ts`)
- Count line says 56 matched roles; list order is by score.
- Hidden jobs (other city, closed, duplicate, below 50) never appear.
- Score breakdown panel shows the selected job; clicking another card switches it.
- Search by company/title, with the 300 ms wait; no-result search shows "No jobs match these filters" and Clear Filters resets.
- 80%+ Match Only shows 2 jobs and can be turned off.
- Show more loads the last 6.
- "Updated …" freshness chip; stale feed banner (API says `stale: true`).
- No-matches state for a profile nothing fits (scored 58 open jobs).
- API down → error message and the "Couldn't reach the SetuHire API" banner.

## 5. Job details (`job-details.spec.ts`)
- Full details: title, company, CTC, experience, notice, description, score breakdown, matched and missing skills, apply links open in a new tab safely.
- Raw HTML in a description isn't rendered or run; Markdown links open in a new tab with `nofollow`.
- Closed job still opens (saved-job case).
- Unknown job id → "This job isn't in our feed any more."
- Back to Matched Jobs.

## 6. Phones (`mobile.spec.ts`)
- Tapping a job card opens the details page (no side panel on narrow screens).
- Navigation shows icons; Sign out works.

## 7. API (`api.spec.ts`, no browser)
- /health, /health/db (58 open jobs).
- No token, bad token, token signed by another key, expired token → 401.
- /me before and after onboarding; /me/whoami.
- PUT /me/profile validation (bad city, notice not in the list, no skills, 51 skills).
- /jobs before onboarding → 409 profile_required.
- /jobs ranking, totals, q search with % and _ treated literally, min_score, paging.
- /jobs/{id} for open, closed and unknown jobs.
- /skills needs q; rejected skills left out; at most 10.
- Rate limits: 21st profile save in a minute → 429 with Retry-After.
- CORS: the web origin is allowed, another origin isn't.
