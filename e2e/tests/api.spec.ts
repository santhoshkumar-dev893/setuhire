// API checks with no browser ("api" project). Each test uses its own fake IP
// so the per-IP rate limits never mix between tests.
import { generateKeyPairSync, createSign, randomUUID } from "node:crypto";

import { test as base, expect, type APIRequestContext, type APIResponse } from "@playwright/test";

import { API_URL, AUTH_URL, WEB_URL } from "./env";
import { createUser, fakeIp, NO_MATCH, PRIYA, saveProfile, tokenFor, uniqueEmail } from "./fixtures";

const OPEN_JOBS = 58;
const PRIYA_MATCHES = 56;

type Api = {
  ip: string;
  get: (path: string, token?: string, headers?: Record<string, string>) => ReturnType<APIRequestContext["get"]>;
  put: (path: string, token: string, data: unknown) => ReturnType<APIRequestContext["put"]>;
};

const test = base.extend<{ api: Api }>({
  api: async ({ request }, use) => {
    const ip = fakeIp();
    const h = (token?: string, extra: Record<string, string> = {}) => ({
      "X-Forwarded-For": ip,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extra,
    });
    await use({
      ip,
      get: (path, token, headers) => request.get(`${API_URL}${path}`, { headers: h(token, headers) }),
      put: (path, token, data) => request.put(`${API_URL}${path}`, { headers: h(token), data }),
    });
  },
});

async function userWithProfile(request: APIRequestContext, profile: typeof PRIYA | typeof NO_MATCH | null, ip: string) {
  const email = uniqueEmail("api");
  const user = await createUser(request, email);
  const token = await tokenFor(request, email);
  if (profile) await saveProfile(request, token, profile, ip);
  return { email, token, id: user.id };
}

/** An ES256 token signed by a key the API has never seen. */
function forgedToken(kid = "forged"): string {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "ES256", typ: "JWT", kid });
  const body = b64({ sub: randomUUID(), aud: "authenticated", exp: now + 3600, iat: now, role: "authenticated" });
  const sig = createSign("SHA256").update(`${head}.${body}`).sign({ key: privateKey, dsaEncoding: "ieee-p1363" });
  return `${head}.${body}.${sig.toString("base64url")}`;
}

/** Response body as JSON (typed loosely: these are checks, not app code). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function json(res: APIResponse | Promise<APIResponse>): Promise<any> {
  return (await res).json();
}

async function tokenWith(request: APIRequestContext, email: string, claims: Record<string, unknown>) {
  const res = await request.post(`${AUTH_URL}/__e2e/token`, { data: { email, claims } });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).access_token as string;
}

test.describe("Health", () => {
  test("/health is up and never rate-limited", async ({ api }) => {
    for (let i = 0; i < 130; i++) expect((await api.get("/health")).status()).toBe(200);
    expect(await json(api.get("/health"))).toEqual({ status: "ok" });
  });

  test("/health/db counts only open, non-duplicate jobs", async ({ api }) => {
    const res = await api.get("/health/db");
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", active_jobs: OPEN_JOBS });
  });
});

test.describe("Sign-in checks", () => {
  for (const path of ["/me", "/me/whoami", "/jobs", "/jobs/e2e-job-001", "/skills?q=py"]) {
    test(`${path} needs a token`, async ({ api }) => {
      const res = await api.get(path);
      expect(res.status()).toBe(401);
    });
  }

  test("garbage, forged, expired and wrong-audience tokens are refused", async ({ api, request }) => {
    const { email } = await userWithProfile(request, null, api.ip);
    const bad = {
      garbage: "not.a.token",
      forgedUnknownKid: forgedToken(),
      expired: await tokenWith(request, email, { exp: Math.floor(Date.now() / 1000) - 60 }),
      wrongAudience: await tokenWith(request, email, { aud: "anon" }),
    };
    // Same kid as the real key, but signed by another key.
    const jwks = await (await request.get(`${AUTH_URL}/auth/v1/.well-known/jwks.json`)).json();
    const forgedSameKid = forgedToken(jwks.keys[0].kid);
    for (const [name, token] of Object.entries({ ...bad, forgedSameKid })) {
      const res = await api.get("/me", token);
      expect(res.status(), name).toBe(401);
    }
  });

  test("/me/whoami returns the token's user", async ({ api, request }) => {
    const { email, token, id } = await userWithProfile(request, null, api.ip);
    expect(await json(api.get("/me/whoami", token))).toEqual({ id, email });
  });
});

test.describe("Profile", () => {
  test("/me has no profile before onboarding, then has it", async ({ api, request }) => {
    const { token, email } = await userWithProfile(request, null, api.ip);
    const before = await json(api.get("/me", token));
    expect(before).toMatchObject({ email, profile: null });

    const saved = await api.put("/me/profile", token, PRIYA);
    expect(saved.status()).toBe(200);
    const after = await json(api.get("/me", token));
    expect(after.profile).toMatchObject({ ...PRIYA });
    expect(after.profile.onboarded_at).toBeTruthy();
  });

  test("skills are tidied: trimmed, duplicates removed", async ({ api, request }) => {
    const { token } = await userWithProfile(request, null, api.ip);
    const res = await api.put("/me/profile", token, { ...PRIYA, skills: ["  Python ", "python", "Go"], cities: ["Pune", "Pune"] });
    expect(res.status()).toBe(200);
    const body = await json(res);
    expect(body.skills).toEqual(["Python", "Go"]);
    expect(body.cities).toEqual(["Pune"]);
  });

  const invalid: Record<string, Record<string, unknown>> = {
    "a city we don't cover": { cities: ["Chennai"] },
    "no cities": { cities: [] },
    "a work mode that doesn't exist": { work_modes: ["office"] },
    "a notice period not in the list": { notice_days: 45 },
    "no skills": { skills: [] },
    "only blank skills": { skills: ["   "] },
    "51 skills": { skills: Array.from({ length: 51 }, (_, i) => `Skill ${i}`) },
    "6 target roles": { target_roles: ["a", "b", "c", "d", "e", "f"] },
    "a 61-character skill": { skills: ["x".repeat(61)] },
    "negative experience": { exp_years: -1 },
    "51 years of experience": { exp_years: 51 },
    "expected CTC over 500": { expected_ctc_lpa: 501 },
    "no expected CTC": { expected_ctc_lpa: null },
  };
  for (const [name, change] of Object.entries(invalid)) {
    test(`profile with ${name} is refused`, async ({ api, request }) => {
      const { token } = await userWithProfile(request, null, api.ip);
      const res = await api.put("/me/profile", token, { ...PRIYA, ...change });
      expect(res.status(), await res.text()).toBe(422);
      const me = await json(api.get("/me", token));
      expect(me.profile).toBeNull();
    });
  }

  test("the 21st profile save in a minute gets 429 with Retry-After", async ({ api, request }) => {
    const { token } = await userWithProfile(request, null, fakeIp());
    for (let i = 0; i < 20; i++) expect((await api.put("/me/profile", token, PRIYA)).status(), `save ${i + 1}`).toBe(200);
    const res = await api.put("/me/profile", token, PRIYA);
    expect(res.status()).toBe(429);
    expect(res.headers()["retry-after"]).toBeTruthy();
  });
});

test.describe("Jobs", () => {
  test("/jobs before onboarding is 409 profile_required", async ({ api, request }) => {
    const { token } = await userWithProfile(request, null, api.ip);
    for (const path of ["/jobs", "/jobs/e2e-job-001"]) {
      const res = await api.get(path, token);
      expect(res.status(), path).toBe(409);
      expect((await json(res)).detail).toBe("profile_required");
    }
  });

  test("ranks Priya's matches with the expected scores", async ({ api, request }) => {
    const { token } = await userWithProfile(request, PRIYA, api.ip);
    const body = await json(api.get("/jobs?limit=200", token));
    expect(body).toMatchObject({ total: PRIYA_MATCHES, scored: OPEN_JOBS, min_score: 50, stale: false });
    const byId = Object.fromEntries(body.jobs.map((j: { job_id: string; score: number }) => [j.job_id, j.score]));
    expect(byId).toMatchObject({ "e2e-job-001": 100, "e2e-job-008": 94, "e2e-job-003": 79, "e2e-job-002": 56, "e2e-fill-001": 77 });
    for (const hidden of ["e2e-job-004", "e2e-job-005", "e2e-job-006", "e2e-job-007"]) expect(byId[hidden], hidden).toBeUndefined();
    const scores = body.jobs.map((j: { score: number }) => j.score);
    expect([...scores].sort((a: number, b: number) => b - a)).toEqual(scores);
  });

  test("paging returns every job exactly once", async ({ api, request }) => {
    const { token } = await userWithProfile(request, PRIYA, api.ip);
    const ids: string[] = [];
    for (let offset = 0; offset < PRIYA_MATCHES; offset += 7) {
      const body = await json(api.get(`/jobs?limit=7&offset=${offset}`, token));
      ids.push(...body.jobs.map((j: { job_id: string }) => j.job_id));
    }
    expect(ids).toHaveLength(PRIYA_MATCHES);
    expect(new Set(ids).size).toBe(PRIYA_MATCHES);
  });

  test("min_score and q filter the list; % and _ are literal", async ({ api, request }) => {
    const { token } = await userWithProfile(request, PRIYA, api.ip);
    const total = async (query: string) => (await json(api.get(`/jobs?${query}`, token))).total;
    expect(await total("min_score=80")).toBe(2);
    expect(await total("min_score=0")).toBe(57); // everything she can take, the 26% data-entry job included
    expect(await total("q=acme")).toBe(1);
    expect(await total("q=Platform")).toBe(52);
    expect(await total(`q=${encodeURIComponent("%")}`)).toBe(0);
    expect(await total(`q=${encodeURIComponent("_")}`)).toBe(0);
    expect(await total(`q=${encodeURIComponent("Platform Engineer 1_")}`)).toBe(0);
  });

  test("bad list parameters are refused", async ({ api, request }) => {
    const { token } = await userWithProfile(request, PRIYA, api.ip);
    for (const query of ["limit=0", "limit=201", "offset=-1", "min_score=101", `q=${"x".repeat(81)}`]) {
      expect((await api.get(`/jobs?${query}`, token)).status(), query).toBe(422);
    }
  });

  test("a profile nothing fits gets an empty list with the count scored", async ({ api, request }) => {
    const { token } = await userWithProfile(request, NO_MATCH, api.ip);
    const body = await json(api.get("/jobs", token));
    expect(body).toMatchObject({ jobs: [], total: 0, scored: OPEN_JOBS });
  });

  test("/jobs/{id}: open and closed jobs load, unknown is 404", async ({ api, request }) => {
    const { token } = await userWithProfile(request, PRIYA, api.ip);
    const open = await json(api.get("/jobs/e2e-job-003", token));
    expect(open).toMatchObject({ job_id: "e2e-job-003", score: 79, matched_skills: ["Python"], missing_skills: ["Kubernetes"] });
    expect((await api.get("/jobs/e2e-job-005", token)).status()).toBe(200);
    expect((await api.get("/jobs/no-such-job", token)).status()).toBe(404);
  });
});

test.describe("Skill suggestions", () => {
  test("needs a query, skips rejected skills, returns at most 10", async ({ api, request }) => {
    const { token } = await userWithProfile(request, null, api.ip);
    expect((await api.get("/skills", token)).status()).toBe(422);
    expect((await api.get(`/skills?q=${"x".repeat(41)}`, token)).status()).toBe(422);

    const py = await json(api.get("/skills?q=py", token));
    expect(py).toContain("Python");
    expect(py).toContain("Pytorch"); // pending skills still show
    expect(py).not.toContain("Pythonish");
    expect(py[0]).toBe("Python"); // shortest prefix match first

    const many = await json(api.get(`/skills?q=${encodeURIComponent("Zeta Skill")}`, token));
    expect(many).toHaveLength(10); // 12 exist in the seed
    expect(await json(api.get(`/skills?q=${encodeURIComponent("%")}`, token))).toEqual([]);
  });
});

test.describe("Browser access (CORS) and limits", () => {
  test("the web app's origin is allowed, another isn't", async ({ api, request }) => {
    const { token } = await userWithProfile(request, PRIYA, api.ip);
    const ok = await api.get("/me", token, { Origin: WEB_URL });
    expect(ok.headers()["access-control-allow-origin"]).toBe(WEB_URL);
    const evil = await api.get("/me", token, { Origin: "https://evil.example" });
    expect(evil.headers()["access-control-allow-origin"]).toBeUndefined();
  });

  test("GET endpoints get the default 120-per-minute limit", async ({ api, request }) => {
    const { token } = await userWithProfile(request, PRIYA, fakeIp());
    const first = await api.get("/skills?q=py", token);
    expect(first.headers()["x-ratelimit-limit"], "no rate-limit headers on /skills").toBe("120");
    let res = first;
    for (let i = 0; i < 130 && res.status() !== 429; i++) res = await api.get("/skills?q=py", token);
    expect(res.status(), "131 requests in a few seconds were all allowed").toBe(429);
  });

  test("a 429 still carries CORS headers, so the web app can show its message", async ({ api, request }) => {
    const { token } = await userWithProfile(request, null, fakeIp());
    let res = await api.put("/me/profile", token, PRIYA);
    for (let i = 0; i < 25 && res.status() !== 429; i++) res = await api.put("/me/profile", token, PRIYA);
    expect(res.status()).toBe(429);
    const preflightOk = await request.fetch(`${API_URL}/me/profile`, {
      method: "OPTIONS",
      headers: { Origin: WEB_URL, "Access-Control-Request-Method": "PUT", "X-Forwarded-For": api.ip },
    });
    expect(preflightOk.headers()["access-control-allow-origin"]).toBe(WEB_URL);
    const limited = await request.put(`${API_URL}/me/profile`, {
      headers: { Authorization: `Bearer ${token}`, Origin: WEB_URL, "X-Forwarded-For": api.ip },
      data: PRIYA,
    });
    expect(limited.status()).toBe(429);
    expect(limited.headers()["access-control-allow-origin"]).toBe(WEB_URL);
  });
});
