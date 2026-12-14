/**
 * One-off: inspect render_jobs storage state.
 *
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55444/postgres PG_POOL_MAX=1 \
 *     npx tsx tools/check-renders.mts
 *
 * STOP the dev server first. The local PGLite pg-wire bridge (~/pgtest/serve.mjs) accepts one
 * client; connecting while the app holds it wedges the server for both sides, and the app starts
 * returning {"ok":false} / 500s until the bridge process is restarted. Prefer the HTTP routes
 * (/api/renders, /api/renders/:id/file) for routine checks — they need no extra connection.
 */
import pg from "pg";

const url = process.env.DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:55444/postgres";
const pool = new pg.Pool({ connectionString: url, max: 1 });

async function main(): Promise<void> {
  const cols = await pool.query(
    `SELECT column_name, data_type FROM information_schema.columns
     WHERE table_name = 'render_jobs' ORDER BY ordinal_position`
  );
  console.log("columns:", cols.rows.map((c) => c.column_name).join(", "));

  const rows = await pool.query(
    `SELECT id, format, file_size_kb, object_key, mime FROM render_jobs ORDER BY created_at DESC LIMIT 5`
  );
  for (const r of rows.rows) console.log("row:", JSON.stringify(r));

  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
