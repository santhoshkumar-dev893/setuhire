import { defineConfig, devices } from "@playwright/test";

import { API_URL, AUTH_URL, DATABASE_URL, WEB_URL, PORTS } from "./tests/env";

// End-to-end tests for SetuHire: the real web app (web/) and API (api/),
// with a local Postgres and a fake Supabase Auth (fake-auth/server.mjs),
// so no Supabase project, keys or real accounts are involved.
//
// The ports (3100, 8100, 9199) differ from the usual dev ports on purpose:
// the tests must never reuse a dev server that talks to the real Supabase.

const CI = Boolean(process.env.CI);
const PYTHON = process.env.E2E_PYTHON ?? "python";
// CI builds the web app first and runs `next start`; locally `next dev` is fine.
const WEB_COMMAND = process.env.E2E_WEB_COMMAND ?? `npm run dev -- --port ${PORTS.web}`;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: CI
    ? [["github"], ["list"], ["html", { open: "never" }], ["json", { outputFile: "test-results/results.json" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "api", testMatch: /api\.spec\.ts/ },
    {
      name: "desktop",
      testIgnore: [/api\.spec\.ts/, /mobile\.spec\.ts/],
      // 1440 wide: the dashboard shows its side preview from 1280px up.
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    { name: "mobile", testMatch: /mobile\.spec\.ts/, use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      name: "fake-auth",
      command: "node fake-auth/server.mjs",
      url: `${AUTH_URL}/__e2e/health`,
      reuseExistingServer: false,
      env: { FAKE_AUTH_PORT: String(PORTS.auth), FAKE_AUTH_URL: AUTH_URL, E2E_DATABASE_URL: DATABASE_URL },
      stdout: "pipe",
    },
    {
      name: "api",
      cwd: "../api",
      // --proxy-headers like render.yaml, so each test can use its own
      // X-Forwarded-For address and get its own rate-limit bucket.
      command: `${PYTHON} -m uvicorn app.main:app --port ${PORTS.api} --proxy-headers --forwarded-allow-ips=*`,
      url: `${API_URL}/health`,
      reuseExistingServer: false,
      env: {
        DATABASE_URL: DATABASE_URL.replace("postgres://", "postgresql+psycopg://"),
        SUPABASE_URL: AUTH_URL,
        // Empty on purpose: overrides any value in api/.env, so tokens are
        // checked with the fake's public key (JWKS), like production.
        SUPABASE_JWT_SECRET: "",
        CORS_ORIGINS: JSON.stringify([WEB_URL]),
        RATE_LIMIT_DEFAULT: "120/minute",
        RATE_LIMIT_ENABLED: "true",
        INTERNAL_SECRET: "e2e-only",
      },
      stdout: "pipe",
    },
    {
      name: "web",
      cwd: "../web",
      command: WEB_COMMAND,
      url: `${WEB_URL}/sign-in`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        NEXT_PUBLIC_API_URL: API_URL,
        NEXT_PUBLIC_SUPABASE_URL: AUTH_URL,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "e2e-anon-key",
        PORT: String(PORTS.web),
      },
      stdout: "pipe",
    },
  ],
});
