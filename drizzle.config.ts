import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Next.js loads .env.local before .env and never overrides real environment
// variables. Mirror that precedence for standalone scripts.
config({ path: [".env.local", ".env"] });

// Schema migrations need a direct (non-pooled) connection. Neon's pooler runs
// PgBouncer in transaction mode, which discards session state and rejects a
// few DDL patterns. DATABASE_URL_UNPOOLED is optional: when it is unset we
// fall back to DATABASE_URL, which is fine for local Postgres.
const migrationUrl =
  process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL!;

export default defineConfig({
  schema: "./lib/db/schema/index.ts",
  out: "./migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: migrationUrl,
  },
});
