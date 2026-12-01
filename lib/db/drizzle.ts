import { config } from "dotenv";
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";

// Next.js loads .env files itself. Only load dotenv when running standalone
// scripts (e.g. seeds) where Next's env loader is not present.
if (process.env.NODE_ENV !== "production") {
  config({ path: [".env.local", ".env"] }); // match Next.js precedence
}

// Reuse the pool across hot reloads in development so we don't open a new
// connection pool on every file change.
const globalForDb = globalThis as unknown as {
  __kracadaPool?: Pool;
};

const pool =
  globalForDb.__kracadaPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL!,
    // Keep the pool small: Neon compute is billed by active time, and each
    // idle connection keeps compute from scaling to zero.
    max: 5,
    // Close idle connections quickly so Neon can scale compute to zero.
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__kracadaPool = pool;
}

export const db = drizzle(pool);

// Export the pool for proper cleanup in scripts
export { pool };
