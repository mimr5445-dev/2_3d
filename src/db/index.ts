import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

type Db = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

/**
 * Thrown instead of a generic Error when the app is asked for data it cannot reach because no
 * connection string was ever configured. Routes map this to a 503 with setup instructions; a
 * plain Error would surface as an anonymous "تعذّر التحميل" and send the operator hunting
 * through server logs for what is really a one-line deployment setting.
 */
export class DatabaseNotConfiguredError extends Error {
  readonly code = "DATABASE_NOT_CONFIGURED" as const;
  constructor() {
    super(
      "DATABASE_URL is required. Set it in Vercel → Project → Settings → Environment Variables " +
        "(target: Runtime at minimum) and redeploy.",
    );
    this.name = "DatabaseNotConfiguredError";
  }
}

/** Cheap, side-effect-free check so pages can render guidance instead of throwing. */
export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/**
 * Connection string, redacted. A Postgres URL embeds the password, so this exposes only the
 * scheme, host, port and database name — enough to tell "wrong host" from "empty variable"
 * without turning an error response into a credential leak.
 */
export function describeDatabaseTarget(): string | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const database = parsed.pathname.replace(/^\//, "") || "(no database)";
    return `${parsed.protocol.replace(":", "")}://${parsed.hostname}:${parsed.port || "5432"}/${database}`;
  } catch {
    // Not a URL — e.g. a libpq keyword string. Report only that it is set.
    return "<unparseable connection string>";
  }
}

/**
 * Creating the pool is a side effect that needs DATABASE_URL, so it must not run
 * at module scope: Next.js imports every route/page module during `next build`
 * ("Failed to collect page data"), and Vercel builds with no DATABASE_URL unless
 * it is explicitly set as a build-time variable. Deferring it turns a hard build
 * failure into a normal, catchable runtime error.
 */
function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new DatabaseNotConfiguredError();
  }

  // A serverless function can spawn many instances; an unbounded per-instance pool of 10 can
  // exhaust a small hosted database. PG_POOL_MAX caps it (and PG_IDLE_TIMEOUT_MS reaps idle
  // clients so a scaled-down instance does not hold the slot hostage).
  const max = Number(process.env.PG_POOL_MAX ?? 10);
  const idleTimeoutMillis = Number(process.env.PG_IDLE_TIMEOUT_MS ?? 30_000);

  // Reuse the pool across dev-server hot reloads so we never leak connections.
  const pool =
    globalForDb.__arenaNextJsPostgresqlPool ??
    new Pool({ connectionString, max, idleTimeoutMillis });

  if (process.env.NODE_ENV !== "production") {
    globalForDb.__arenaNextJsPostgresqlPool = pool;
  }

  return pool;
}

let cachedPool: Pool | null = null;
let cachedDb: Db | null = null;

const getPool = (): Pool => (cachedPool ??= createPool());

const getDb = (): Db => (cachedDb ??= drizzle(getPool(), { schema }));

/** Lazily materialised façades: importing this module is always safe. */
export const pool = new Proxy({} as Pool, {
  get(_target, prop) {
    const real = getPool();
    const value = Reflect.get(real, prop, real) as unknown;
    // Bind methods to the real pool, otherwise `this` is the proxy and pg
    // internals (`this.options`, `this.clients`, …) blow up on the first query.
    return typeof value === "function" ? (value as (...a: never[]) => unknown).bind(real) : value;
  },
  has(_target, prop) {
    return Reflect.has(getPool(), prop);
  },
});

export const db = new Proxy({} as Db, {
  get(_target, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real) as unknown;
    // Same here: db.select().from(...) chains through `this`, so methods must stay bound.
    return typeof value === "function" ? (value as (...a: never[]) => unknown).bind(real) : value;
  },
  has(_target, prop) {
    return Reflect.has(getDb(), prop);
  },
});
