import { pool } from "./index";

/**
 * Runtime schema bootstrap.
 *
 * There is no migrations step in a Vercel deployment: nothing runs `drizzle-kit push`
 * against the hosted database, so the first request would hit tables that do not exist.
 * `ensureStudioSchema()` creates them on first use, idempotently, and serialises concurrent
 * cold starts with a transaction-scoped advisory lock.
 *
 * The DDL below is the output of `npx drizzle-kit export --sql` against ./schema.ts
 * (not hand-written), with `IF NOT EXISTS` added. Regenerate it whenever schema.ts changes:
 *
 *   npx drizzle-kit export --sql > /tmp/ddl.sql
 */

/**
 * Any stable bigint works; this one is reserved for UFUQ schema creation. Kept as a
 * plain number on purpose — tsconfig targets ES2017 (no BigInt literals) and `pg`
 * sends it as text, which PostgreSQL casts to bigint.
 */
const SCHEMA_ADVISORY_LOCK_KEY = 751_402_351;

const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS "assets" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "name_ar" text NOT NULL,
  "category" text DEFAULT 'prop' NOT NULL,
  "model_url" text NOT NULL,
  "thumbnail_url" text,
  "file_size_kb" integer DEFAULT 0 NOT NULL,
  "is_builtin" boolean DEFAULT false NOT NULL,
  "metadata" jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS "geo_regions" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "name_ar" text NOT NULL,
  "country" text NOT NULL,
  "latitude" double precision NOT NULL,
  "longitude" double precision NOT NULL,
  "elevation_m" real DEFAULT 0 NOT NULL,
  "biome" text DEFAULT 'desert' NOT NULL,
  "color" text DEFAULT '#f59e0b' NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "radius_km" real DEFAULT 40 NOT NULL,
  "is_custom" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS "projects" (
  "id" text PRIMARY KEY NOT NULL,
  "slug" text NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "thumbnail_url" text DEFAULT '/images/scene-desert-ops.jpg' NOT NULL,
  "biome" text DEFAULT 'desert' NOT NULL,
  "location_name" text DEFAULT 'وادي نيوم' NOT NULL,
  "latitude" double precision DEFAULT 28.2 NOT NULL,
  "longitude" double precision DEFAULT 35.1 NOT NULL,
  "duration_sec" real DEFAULT 24 NOT NULL,
  "fps" integer DEFAULT 30 NOT NULL,
  "scene_data" jsonb NOT NULL,
  "is_featured" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "projects_slug_unique" UNIQUE("slug")
)`,
  `CREATE TABLE IF NOT EXISTS "render_jobs" (
  "id" text PRIMARY KEY NOT NULL,
  "project_id" text NOT NULL,
  "title" text NOT NULL,
  "format" text NOT NULL,
  "resolution" text DEFAULT '1280x720' NOT NULL,
  "duration_sec" real DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'completed' NOT NULL,
  "file_size_kb" integer DEFAULT 0 NOT NULL,
  "object_key" text,
  "mime" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
)`,
  // CREATE TABLE IF NOT EXISTS never adds columns to a table that already exists, so any
  // database seeded before artifact storage needs these backfilled explicitly.
  `ALTER TABLE "render_jobs" ADD COLUMN IF NOT EXISTS "object_key" text`,
  `ALTER TABLE "render_jobs" ADD COLUMN IF NOT EXISTS "mime" text`,
  // ADD CONSTRAINT has no IF NOT EXISTS, so guard it through the catalog.
  `DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'render_jobs_project_id_projects_id_fk'
  ) THEN
    ALTER TABLE "render_jobs" ADD CONSTRAINT "render_jobs_project_id_projects_id_fk"
      FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id")
      ON DELETE cascade ON UPDATE no action;
  END IF;
END $$`,
];

/** Minimal surface of a pg client, so the DDL path is testable without a live pool. */
export type Queryable = {
  query(text: string, values?: readonly unknown[]): Promise<unknown>;
};

/**
 * Runs every statement inside one transaction guarded by pg_advisory_xact_lock:
 * the lock is released by the backend automatically on COMMIT/ROLLBACK, so it can
 * never leak onto a pooled connection that another request later reuses.
 */
export async function applyStudioSchema(client: Queryable): Promise<void> {
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock($1)", [SCHEMA_ADVISORY_LOCK_KEY]);
    for (const statement of SCHEMA_STATEMENTS) {
      await client.query(statement);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {
      /* connection already dead — nothing to unwind */
    });
    throw error;
  }
}

let pending: Promise<void> | null = null;
let ensuredAt = 0;

/**
 * Schema additions (a new column) never reach a long-lived process if the first success is
 * cached forever: the developer adds a column, reloads the page, and sees the old table shape
 * with no error anywhere — which is precisely how the artifact upload looked like a silent
 * no-op. Every statement above is idempotent (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS /
 * catalog-guarded constraint), so re-applying it on a TTL is cheap and self-healing.
 */
const RESYNC_AFTER_MS = 5 * 60 * 1000;

async function runSchema(): Promise<void> {
  const client = await pool.connect();
  try {
    await applyStudioSchema(client);
  } finally {
    client.release();
  }
}

/**
 * Await this at the top of every handler that touches the database. Concurrent cold starts
 * share one in-flight run; a failure is not cached, so the next request retries instead of
 * wedging the instance on a rejected promise.
 */
export function ensureStudioSchema(): Promise<void> {
  if (pending && Date.now() - ensuredAt <= RESYNC_AFTER_MS) return pending;

  const run = runSchema().then(() => {
    ensuredAt = Date.now();
  });
  pending = run;
  // Clear only if nothing newer has taken over, so a retry storm cannot drop a live run.
  run.catch(() => {
    if (pending === run) pending = null;
  });
  return run;
}

/** Test seam: forget the cached result. */
export function resetStudioSchemaCache(): void {
  pending = null;
  ensuredAt = 0;
}
