/**
 * Applies the SQL files in ./migrations to DATABASE_URL, in order, once each (drizzle journal table).
 * Run with: npm run db:migrate   (needs DATABASE_URL; touches only the tables in migrations/)
 * Use this in production instead of db:push. Safe to run on every deploy.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { databaseConfigured, poolConfig } from "./dbConfig";

async function main() {
  if (!databaseConfigured()) { console.error("DATABASE_URL is not set; nothing to migrate."); process.exit(2); }
  const pool = new pg.Pool({ ...poolConfig(process.env.DATABASE_URL!), max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: "./migrations" });
    console.log("migrations applied");
  } finally { await pool.end(); }
}
main().catch((e) => { console.error("migration failed:", e.message); process.exit(1); });
