import { randomUUID } from "node:crypto";

import { expect, test as base, type APIRequestContext, type Page } from "@playwright/test";

import { API_URL, AUTH_URL } from "./env";

export { expect };

export const PASSWORD = "Correct-Horse-9";

/** The persona most tests use. Expected scores for her are in db/seed.sql. */
export const PRIYA = {
  full_name: "Priya Raman",
  skills: ["Python", "FastAPI", "PostgreSQL", "Docker"],
  target_roles: ["Backend Engineer"],
  exp_years: 4,
  current_ctc_lpa: 16,
  expected_ctc_lpa: 20,
  notice_days: 30,
  cities: ["Bengaluru"],
  work_modes: ["hybrid", "onsite"],
  digest_opt_in: false,
};

/** Nothing in the seed data reaches 50% for this profile. */
export const NO_MATCH = {
  full_name: "Kiran Cobol",
  skills: ["COBOL"],
  target_roles: [],
  exp_years: 10,
  current_ctc_lpa: null,
  expected_ctc_lpa: 60,
  notice_days: 90,
  cities: ["Hyderabad"],
  work_modes: ["onsite"],
  digest_opt_in: true,
};

export type ProfileBody = typeof PRIYA | typeof NO_MATCH;

export function uniqueEmail(tag: string): string {
  return `e2e-${tag}-${randomUUID().slice(0, 8)}@example.test`;
}

/** A fake visitor IP, so each test gets its own API rate-limit bucket. */
export function fakeIp(): string {
  const n = () => Math.floor(Math.random() * 250) + 1;
  return `10.${n()}.${n()}.${n()}`;
}

/** A confirmed email user, made straight in the fake auth server. */
export async function createUser(request: APIRequestContext, email: string, metadata: Record<string, unknown> = {}) {
  const res = await request.post(`${AUTH_URL}/__e2e/users`, {
    data: { email, password: PASSWORD, user_metadata: metadata, email_confirm: true },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await res.json()) as { id: string; email: string };
}

export async function tokenFor(request: APIRequestContext, email: string, password = PASSWORD): Promise<string> {
  const res = await request.post(`${AUTH_URL}/auth/v1/token?grant_type=password`, {
    headers: { apikey: "e2e-anon-key" },
    data: { email, password },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await res.json()).access_token;
}

export async function saveProfile(request: APIRequestContext, token: string, profile: ProfileBody, ip = fakeIp()) {
  const res = await request.put(`${API_URL}/me/profile`, {
    headers: { Authorization: `Bearer ${token}`, "X-Forwarded-For": ip },
    data: profile,
  });
  expect(res.status(), await res.text()).toBe(200);
}

/** The newest email the fake auth server "sent" to this address. */
export async function lastEmail(request: APIRequestContext, email: string, type?: string) {
  await expect
    .poll(async () => {
      const res = await request.get(`${AUTH_URL}/__e2e/mailbox?email=${encodeURIComponent(email)}`);
      const { messages } = await res.json();
      return messages.filter((m: { type: string }) => !type || m.type === type).length;
    })
    .toBeGreaterThan(0);
  const res = await request.get(`${AUTH_URL}/__e2e/mailbox?email=${encodeURIComponent(email)}`);
  const { messages } = await res.json();
  return messages.filter((m: { type: string }) => !type || m.type === type).at(-1) as {
    confirmation_url: string;
    token_hash: string;
    type: string;
  };
}

/**
 * The app's own alert box. Next.js also has an always-present
 * role="alert" route announcer, which getByRole("alert") would match too.
 */
export function appAlert(page: Page) {
  return page.locator('[role="alert"]:not(#__next-route-announcer__)');
}

export async function signInWithForm(page: Page, email: string, password = PASSWORD) {
  await page.goto("/sign-in");
  await page.locator('input[name="email"]:visible').fill(email);
  await page.locator('input[name="password"]:visible').fill(password);
  await page.getByRole("button", { name: "Sign In with Email" }).click();
}

type Fixtures = {
  /** Sends every browser request with its own fake IP (own rate-limit bucket). */
  ip: string;
  /** A signed-in browser for a new user with the Priya profile, on the dashboard. */
  priyaPage: { page: Page; email: string };
};

export const test = base.extend<Fixtures>({
  // Auto: every browser test gets its own bucket, so the API's per-IP rate
  // limits (120/min, 20 profile saves/min) never trip across tests.
  ip: [
    async ({ page }, use) => {
      const ip = fakeIp();
      await page.setExtraHTTPHeaders({ "X-Forwarded-For": ip });
      await use(ip);
    },
    { auto: true },
  ],
  priyaPage: async ({ page, request, ip }, use) => {
    const email = uniqueEmail("priya");
    await createUser(request, email, { full_name: PRIYA.full_name });
    await saveProfile(request, await tokenFor(request, email), PRIYA, ip);
    await signInWithForm(page, email);
    await expect(page).toHaveURL(/\/dashboard$/);
    await use({ page, email });
  },
});
