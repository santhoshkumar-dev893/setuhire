// Where the test stack runs. Kept apart from the usual dev ports (3000/8000).
export const PORTS = { web: 3100, api: 8100, auth: 9199 } as const;

export const WEB_URL = `http://localhost:${PORTS.web}`;
export const API_URL = `http://localhost:${PORTS.api}`;
export const AUTH_URL = `http://localhost:${PORTS.auth}`;

// A throwaway local database, rebuilt by scripts/db-reset.mjs before each run.
export const DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/setuhire_e2e";
