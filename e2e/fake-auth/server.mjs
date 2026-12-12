// A small stand-in for Supabase Auth (GoTrue), for end-to-end tests only.
//
// It speaks the parts of the Supabase Auth HTTP API that SetuHire uses, so
// the real web app (supabase-js) and the real API (JWKS check in
// api/app/auth.py) run unchanged against it:
//
//   POST /auth/v1/signup                    email sign-up (needs a confirm link)
//   POST /auth/v1/token?grant_type=password sign-in
//   POST /auth/v1/token?grant_type=refresh_token
//   POST /auth/v1/token?grant_type=pkce     swap a link's ?code= for a session
//   POST /auth/v1/verify, GET /auth/v1/verify  email links (token_hash or token)
//   POST /auth/v1/resend, POST /auth/v1/recover
//   GET/PUT /auth/v1/user, POST /auth/v1/logout
//   GET /auth/v1/authorize                  a fake "Continue with Google" page
//   GET /auth/v1/.well-known/jwks.json      public key for ES256 tokens
//
// Emails aren't sent. Tests read them from GET /__e2e/mailbox?email=...
// Users are also written to auth.users in Postgres, like real Supabase, so
// app.profiles' foreign key works.
//
// Never point this at a real database: scripts/db-reset.mjs and this file
// only accept a localhost DATABASE_URL.

import crypto from "node:crypto";
import http from "node:http";

import pg from "pg";

const PORT = Number(process.env.FAKE_AUTH_PORT ?? 9999);
const BASE = process.env.FAKE_AUTH_URL ?? `http://localhost:${PORT}`;
const DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/setuhire_e2e";
const ACCESS_TOKEN_SECONDS = Number(process.env.FAKE_AUTH_TOKEN_SECONDS ?? 3600);

assertLocal(DATABASE_URL);
const db = new pg.Pool({ connectionString: DATABASE_URL, max: 3 });

// ---------------------------------------------------------------- keys
const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const KID = crypto.randomUUID();
const PUBLIC_JWK = { ...publicKey.export({ format: "jwk" }), kid: KID, alg: "ES256", use: "sig", key_ops: ["verify"] };

const b64url = (buf) => Buffer.from(buf).toString("base64url");

function signJwt(payload) {
  const header = { alg: "ES256", kid: KID, typ: "JWT" };
  const data = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const sig = crypto.sign("sha256", Buffer.from(data), { key: privateKey, dsaEncoding: "ieee-p1363" });
  return `${data}.${b64url(sig)}`;
}

function verifyJwt(token) {
  const [h, p, s] = String(token ?? "").split(".");
  if (!h || !p || !s) return null;
  const ok = crypto.verify("sha256", Buffer.from(`${h}.${p}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"));
  if (!ok) return null;
  const claims = JSON.parse(Buffer.from(p, "base64url").toString());
  if (claims.exp * 1000 < Date.now()) return null;
  return claims;
}

// ---------------------------------------------------------------- state
/** email -> user */
const users = new Map();
/** session id -> { userId, refreshToken } */
const sessions = new Map();
/** refresh token -> session id */
const refreshTokens = new Map();
/** one-time email tokens: token -> { email, type, redirectTo, challenge, method, used } */
const emailTokens = new Map();
/** auth codes for PKCE: code -> { userId, challenge, method, type } */
const authCodes = new Map();
/** email -> list of messages sent */
const mailbox = new Map();

const now = () => new Date().toISOString();
const randomToken = (n = 24) => crypto.randomBytes(n).toString("base64url");

function publicUser(u) {
  return {
    id: u.id,
    aud: "authenticated",
    role: "authenticated",
    email: u.email,
    email_confirmed_at: u.confirmedAt,
    confirmed_at: u.confirmedAt,
    confirmation_sent_at: u.confirmationSentAt,
    phone: "",
    app_metadata: { provider: u.provider, providers: [u.provider] },
    user_metadata: u.metadata,
    identities: [
      {
        identity_id: u.identityId,
        id: u.id,
        user_id: u.id,
        provider: u.provider,
        identity_data: { email: u.email, sub: u.id, ...u.metadata },
        created_at: u.createdAt,
        updated_at: u.createdAt,
        email: u.email,
      },
    ],
    created_at: u.createdAt,
    updated_at: now(),
    is_anonymous: false,
  };
}

async function createUser({ email, password = null, metadata = {}, provider = "email", confirmed = false }) {
  const u = {
    id: crypto.randomUUID(),
    identityId: crypto.randomUUID(),
    email: email.toLowerCase(),
    password,
    metadata,
    provider,
    confirmedAt: confirmed ? now() : null,
    confirmationSentAt: confirmed ? null : now(),
    createdAt: now(),
  };
  users.set(u.email, u);
  await db.query("INSERT INTO auth.users (id, email) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING", [u.id, u.email]);
  return u;
}

function issueSession(u, method = "password") {
  const sessionId = crypto.randomUUID();
  const refreshToken = randomToken(16);
  sessions.set(sessionId, { userId: u.id, refreshToken });
  refreshTokens.set(refreshToken, sessionId);
  return sessionFor(u, sessionId, refreshToken, method);
}

function sessionFor(u, sessionId, refreshToken, method = "password") {
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + ACCESS_TOKEN_SECONDS;
  const access_token = signJwt({
    iss: `${BASE}/auth/v1`,
    sub: u.id,
    aud: "authenticated",
    exp,
    iat,
    email: u.email,
    phone: "",
    app_metadata: { provider: u.provider, providers: [u.provider] },
    user_metadata: u.metadata,
    role: "authenticated",
    aal: "aal1",
    amr: [{ method, timestamp: iat }],
    session_id: sessionId,
    is_anonymous: false,
  });
  return {
    access_token,
    token_type: "bearer",
    expires_in: ACCESS_TOKEN_SECONDS,
    expires_at: exp,
    refresh_token: refreshToken,
    user: publicUser(u),
  };
}

function userById(id) {
  for (const u of users.values()) if (u.id === id) return u;
  return null;
}

/** Sends a (fake) email with a link in Supabase's default format and a token hash for /auth/confirm. */
function sendEmailLink(u, type, { redirectTo, challenge, method }) {
  const token = randomToken(18);
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const entry = { email: u.email, type, redirectTo, challenge, method, used: false, createdAt: Date.now() };
  emailTokens.set(token, entry);
  emailTokens.set(tokenHash, entry);
  const params = new URLSearchParams({ token, type });
  if (redirectTo) params.set("redirect_to", redirectTo);
  const message = {
    type,
    to: u.email,
    // What {{ .ConfirmationURL }} gives in Supabase's default template.
    confirmation_url: `${BASE}/auth/v1/verify?${params}`,
    // What the README's custom templates use: /auth/confirm?token_hash=...
    token_hash: tokenHash,
    sent_at: now(),
  };
  const list = mailbox.get(u.email) ?? [];
  list.push(message);
  mailbox.set(u.email, list);
  return message;
}

function consumeEmailToken(tokenOrHash, type) {
  const entry = emailTokens.get(tokenOrHash);
  if (!entry || entry.used || Date.now() - entry.createdAt > 3600_000) return null;
  // signup links can be verified as type "signup" or "email".
  const sameKind = entry.type === type || (entry.type === "signup" && type === "email");
  if (!sameKind) return null;
  // Only the newest link of a kind works, like Supabase.
  const newest = [...emailTokens.values()].filter((e) => e.email === entry.email && e.type === entry.type).at(-1);
  if (newest !== entry) return null;
  entry.used = true;
  return entry;
}

function checkChallenge(verifier, challenge, method) {
  if (!challenge) return true;
  if (method === "plain") return verifier === challenge;
  return crypto.createHash("sha256").update(verifier).digest("base64url") === challenge;
}

// ---------------------------------------------------------------- http
function send(res, status, body, headers = {}) {
  const isJson = typeof body !== "string";
  res.writeHead(status, {
    "Content-Type": isJson ? "application/json" : "text/html; charset=utf-8",
    "X-Supabase-Api-Version": "2024-01-01",
    ...cors(res.req),
    ...headers,
  });
  res.end(isJson ? JSON.stringify(body) : body);
}

function cors(req) {
  return {
    "Access-Control-Allow-Origin": req.headers.origin ?? "*",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Headers": req.headers["access-control-request-headers"] ?? "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Expose-Headers": "X-Supabase-Api-Version",
  };
}

const authError = (res, status, code, msg) => send(res, status, { code, error_code: code, msg, message: msg });

async function readJson(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return Object.fromEntries(new URLSearchParams(raw));
  }
}

function bearer(req) {
  const h = req.headers.authorization ?? "";
  return h.toLowerCase().startsWith("bearer ") ? h.slice(7) : null;
}

/** The signed-in user for a request, or an error already sent. */
function requireUser(req, res) {
  const claims = verifyJwt(bearer(req));
  if (!claims) {
    authError(res, 401, "bad_jwt", "invalid JWT: unable to parse or verify signature");
    return null;
  }
  if (!sessions.has(claims.session_id)) {
    authError(res, 403, "session_not_found", "Session from session_id claim in JWT does not exist");
    return null;
  }
  const u = userById(claims.sub);
  if (!u) {
    authError(res, 403, "user_not_found", "User from sub claim in JWT does not exist");
    return null;
  }
  return { u, claims };
}

function withQuery(url, key, value) {
  const u = new URL(url);
  u.searchParams.set(key, value);
  return u.toString();
}

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

async function handle(req, res) {
  const url = new URL(req.url, BASE);
  const path = url.pathname.replace(/\/+$/, "");
  const q = url.searchParams;

  if (req.method === "OPTIONS") return send(res, 204, "");

  // ---- test helpers (not part of Supabase) ----
  if (path === "/__e2e/health") return send(res, 200, { ok: true, users: users.size });
  if (path === "/__e2e/mailbox" && req.method === "GET") {
    const email = String(q.get("email") ?? "").toLowerCase();
    return send(res, 200, { messages: mailbox.get(email) ?? [] });
  }
  if (path === "/__e2e/users" && req.method === "POST") {
    const body = await readJson(req);
    const email = String(body.email ?? "").toLowerCase();
    if (users.has(email)) return send(res, 409, { error: "exists" });
    const u = await createUser({
      email,
      password: body.password ?? "password123",
      metadata: body.user_metadata ?? {},
      confirmed: body.email_confirm !== false,
    });
    return send(res, 200, publicUser(u));
  }

  // A token for an existing user with some claims changed, for the API's
  // "expired token" and "wrong audience" checks. Body: { email, claims }.
  if (path === "/__e2e/token" && req.method === "POST") {
    const body = await readJson(req);
    const u = users.get(String(body.email ?? "").toLowerCase());
    if (!u) return send(res, 404, { error: "no such user" });
    const iat = Math.floor(Date.now() / 1000);
    const claims = {
      iss: `${BASE}/auth/v1`,
      sub: u.id,
      aud: "authenticated",
      exp: iat + ACCESS_TOKEN_SECONDS,
      iat,
      email: u.email,
      role: "authenticated",
      ...(body.claims ?? {}),
    };
    return send(res, 200, { access_token: signJwt(claims) });
  }

  // ---- Supabase Auth API ----
  if (path === "/auth/v1/.well-known/jwks.json") return send(res, 200, { keys: [PUBLIC_JWK] });
  if (path === "/auth/v1/health") return send(res, 200, { name: "fake-gotrue" });
  if (path === "/auth/v1/settings") {
    return send(res, 200, { external: { email: true, google: true }, mailer_autoconfirm: false, disable_signup: false });
  }

  if (path === "/auth/v1/signup" && req.method === "POST") {
    const body = await readJson(req);
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return authError(res, 400, "validation_failed", "Unable to validate email address: invalid format");
    if (password.length < 6) {
      return send(res, 422, {
        code: "weak_password",
        error_code: "weak_password",
        msg: "Password should be at least 6 characters.",
        weak_password: { reasons: ["length"] },
      });
    }
    const redirectTo = q.get("redirect_to") ?? body.email_redirect_to ?? null;
    const existing = users.get(email);
    if (existing?.confirmedAt) {
      // Supabase hides whether an email is registered: a stand-in user with no identities, no email.
      return send(res, 200, { ...publicUser(existing), id: crypto.randomUUID(), identities: [] });
    }
    const u = existing ?? (await createUser({ email, password, metadata: body.data ?? {} }));
    u.password = password;
    u.confirmationSentAt = now();
    sendEmailLink(u, "signup", { redirectTo, challenge: body.code_challenge, method: body.code_challenge_method });
    return send(res, 200, publicUser(u));
  }

  if (path === "/auth/v1/resend" && req.method === "POST") {
    const body = await readJson(req);
    const u = users.get(String(body.email ?? "").toLowerCase());
    if (u && !u.confirmedAt) {
      const redirectTo = q.get("redirect_to") ?? body.options?.email_redirect_to ?? null;
      sendEmailLink(u, "signup", { redirectTo, challenge: body.code_challenge, method: body.code_challenge_method });
    }
    return send(res, 200, {});
  }

  if (path === "/auth/v1/recover" && req.method === "POST") {
    const body = await readJson(req);
    const u = users.get(String(body.email ?? "").toLowerCase());
    if (u) {
      sendEmailLink(u, "recovery", {
        redirectTo: q.get("redirect_to"),
        challenge: body.code_challenge,
        method: body.code_challenge_method,
      });
    }
    return send(res, 200, {});
  }

  // Email link clicked (Supabase's default {{ .ConfirmationURL }}).
  if (path === "/auth/v1/verify" && req.method === "GET") {
    const type = q.get("type") ?? "signup";
    const redirectTo = q.get("redirect_to") ?? BASE;
    const entry = consumeEmailToken(q.get("token"), type);
    if (!entry) {
      // Supabase sends errors back to the site in the URL fragment and query.
      const back = new URL(redirectTo);
      back.searchParams.set("error", "access_denied");
      back.searchParams.set("error_code", "otp_expired");
      back.searchParams.set("error_description", "Email link is invalid or has expired");
      return send(res, 303, "", { Location: back.toString() });
    }
    const u = users.get(entry.email);
    u.confirmedAt ??= now();
    if (entry.challenge) {
      const code = crypto.randomUUID();
      authCodes.set(code, { userId: u.id, challenge: entry.challenge, method: entry.method, type });
      return send(res, 303, "", { Location: withQuery(redirectTo, "code", code) });
    }
    // Implicit flow: tokens in the fragment.
    const s = issueSession(u, type === "recovery" ? "recovery" : "otp");
    const frag = new URLSearchParams({ access_token: s.access_token, refresh_token: s.refresh_token, expires_in: String(s.expires_in), token_type: "bearer", type });
    return send(res, 303, "", { Location: `${redirectTo}#${frag}` });
  }

  // verifyOtp({ token_hash, type }) from /auth/confirm.
  if (path === "/auth/v1/verify" && req.method === "POST") {
    const body = await readJson(req);
    const entry = consumeEmailToken(body.token_hash, body.type);
    if (!entry) return authError(res, 403, "otp_expired", "Email link is invalid or has expired");
    const u = users.get(entry.email);
    u.confirmedAt ??= now();
    return send(res, 200, issueSession(u, body.type === "recovery" ? "recovery" : "otp"));
  }

  if (path === "/auth/v1/token" && req.method === "POST") {
    const body = await readJson(req);
    const grant = q.get("grant_type");
    if (grant === "password") {
      const u = users.get(String(body.email ?? "").toLowerCase());
      if (!u || u.password === null || u.password !== body.password) {
        return authError(res, 400, "invalid_credentials", "Invalid login credentials");
      }
      if (!u.confirmedAt) return authError(res, 400, "email_not_confirmed", "Email not confirmed");
      return send(res, 200, issueSession(u, "password"));
    }
    if (grant === "refresh_token") {
      const sessionId = refreshTokens.get(body.refresh_token);
      const s = sessionId && sessions.get(sessionId);
      if (!s) return authError(res, 400, "refresh_token_not_found", "Invalid Refresh Token: Refresh Token Not Found");
      refreshTokens.delete(body.refresh_token);
      s.refreshToken = randomToken(16);
      refreshTokens.set(s.refreshToken, sessionId);
      return send(res, 200, sessionFor(userById(s.userId), sessionId, s.refreshToken));
    }
    if (grant === "pkce") {
      const entry = authCodes.get(body.auth_code);
      authCodes.delete(body.auth_code);
      if (!entry) return authError(res, 404, "flow_state_not_found", "invalid flow state, no valid flow state found");
      if (!checkChallenge(body.code_verifier ?? "", entry.challenge, entry.method)) {
        return authError(res, 400, "bad_code_verifier", "code challenge does not match previously saved code verifier");
      }
      return send(res, 200, issueSession(userById(entry.userId), entry.type === "recovery" ? "recovery" : "oauth"));
    }
    return authError(res, 400, "validation_failed", `unsupported grant_type ${grant}`);
  }

  if (path === "/auth/v1/user" && req.method === "GET") {
    const who = requireUser(req, res);
    if (who) send(res, 200, publicUser(who.u));
    return;
  }

  if (path === "/auth/v1/user" && req.method === "PUT") {
    const who = requireUser(req, res);
    if (!who) return;
    const body = await readJson(req);
    if (body.password !== undefined) {
      if (String(body.password).length < 6) {
        return send(res, 422, { code: "weak_password", error_code: "weak_password", msg: "Password should be at least 6 characters.", weak_password: { reasons: ["length"] } });
      }
      if (body.password === who.u.password) return authError(res, 422, "same_password", "New password should be different from the old password.");
      who.u.password = body.password;
    }
    if (body.data) who.u.metadata = { ...who.u.metadata, ...body.data };
    return send(res, 200, publicUser(who.u));
  }

  if (path === "/auth/v1/logout" && req.method === "POST") {
    const claims = verifyJwt(bearer(req));
    if (claims) {
      const scope = q.get("scope") ?? "global";
      for (const [id, s] of sessions) {
        if (s.userId !== claims.sub) continue;
        const mine = id === claims.session_id;
        if (scope === "global" || (scope === "local" && mine) || (scope === "others" && !mine)) {
          sessions.delete(id);
          refreshTokens.delete(s.refreshToken);
        }
      }
    }
    return send(res, 204, "");
  }

  // "Continue with Google": a plain page standing in for Google's consent screen.
  if (path === "/auth/v1/authorize" && req.method === "GET") {
    const provider = q.get("provider");
    if (provider !== "google") return authError(res, 400, "provider_disabled", "Unsupported provider");
    const hidden = ["redirect_to", "code_challenge", "code_challenge_method"]
      .map((k) => `<input type="hidden" name="${k}" value="${esc(q.get(k) ?? "")}">`)
      .join("");
    return send(
      res,
      200,
      `<!doctype html><title>Fake Google sign-in</title>
      <main><h1>Fake Google sign-in</h1>
      <form method="post" action="/auth/v1/authorize/fake-google">
        <label>Google account email <input name="email" type="email" required></label>
        <label>Full name <input name="name"></label>
        ${hidden}
        <button type="submit">Continue</button>
        <button type="submit" name="deny" value="1" formnovalidate>Cancel</button>
      </form></main>`,
    );
  }

  if (path === "/auth/v1/authorize/fake-google" && req.method === "POST") {
    const body = await readJson(req);
    const redirectTo = body.redirect_to || BASE;
    if (body.deny) {
      const back = new URL(redirectTo);
      back.searchParams.set("error", "access_denied");
      back.searchParams.set("error_code", "access_denied");
      return send(res, 303, "", { Location: back.toString() });
    }
    const email = String(body.email).toLowerCase();
    let u = users.get(email);
    if (!u) u = await createUser({ email, metadata: { full_name: body.name || "", name: body.name || "" }, provider: "google", confirmed: true });
    const code = crypto.randomUUID();
    authCodes.set(code, { userId: u.id, challenge: body.code_challenge, method: body.code_challenge_method, type: "oauth" });
    return send(res, 303, "", { Location: withQuery(redirectTo, "code", code) });
  }

  return authError(res, 404, "not_found", `No fake for ${req.method} ${path}`);
}

function assertLocal(databaseUrl) {
  const host = new URL(databaseUrl).hostname;
  if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(host)) {
    console.error(`Refusing to run against ${host}: the fake auth server only writes to a local test database.`);
    process.exit(1);
  }
}

http
  .createServer((req, res) => {
    handle(req, res).catch((err) => {
      console.error("[fake-auth]", err);
      if (!res.headersSent) send(res, 500, { msg: "fake auth error" });
    });
  })
  .listen(PORT, () => console.log(`[fake-auth] listening on ${BASE}`));
