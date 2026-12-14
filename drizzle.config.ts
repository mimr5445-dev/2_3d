import "dotenv/config";
import { defineConfig } from "drizzle-kit";

/**
 * Resolved from the environment so the same command works from a laptop, CI and a
 * Vercel exec. `DATABASE_URL` is the key Vercel injects (Neon/Supabase add-ons use it too).
 * The old config hardcoded 127.0.0.1, which silently pointed every `drizzle-kit` run at a
 * local socket — useless from any hosted environment.
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      "postgresql://postgres:postgres@127.0.0.1:5432/app_db",
  },
});
