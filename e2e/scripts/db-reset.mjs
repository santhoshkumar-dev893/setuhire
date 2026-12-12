// Builds a fresh local test database for the end-to-end tests:
//   1. drops and recreates E2E_DATABASE_URL's database (default setuhire_e2e)
//   2. runs api/tests/sql/supabase_stub.sql (stand-ins for Supabase's tables)
//   3. runs api/migrations/*.sql in order (the real app schema)
//   4. loads e2e/db/seed.sql (test jobs and skills)
//
// It only runs against localhost, so it can never touch Supabase.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import pg from "pg";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const url = new URL(process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/setuhire_e2e");

if (!["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
  console.error(`Refusing to reset ${url.hostname}: e2e tests only use a local Postgres.`);
  process.exit(1);
}
const dbName = url.pathname.slice(1);
if (!/^[a-z0-9_]+$/.test(dbName) || !dbName.includes("e2e")) {
  console.error(`Refusing to reset "${dbName}": the test database name must contain "e2e".`);
  process.exit(1);
}

const adminUrl = new URL(url);
adminUrl.pathname = "/postgres";
const admin = new pg.Client({ connectionString: adminUrl.toString() });
await admin.connect();
await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
await admin.query(`CREATE DATABASE "${dbName}"`);
await admin.end();

const files = [
  join(repo, "api/tests/sql/supabase_stub.sql"),
  ...readdirSync(join(repo, "api/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => join(repo, "api/migrations", f)),
  join(repo, "e2e/db/seed.sql"),
];

const client = new pg.Client({ connectionString: url.toString() });
await client.connect();
for (const f of files) {
  await client.query(readFileSync(f, "utf8"));
  console.log(`[db-reset] ran ${f.replace(repo + "/", "")}`);
}
const { rows } = await client.query("SELECT count(*)::int AS n FROM public.jobs");
console.log(`[db-reset] ${dbName} ready with ${rows[0].n} jobs`);
await client.end();
