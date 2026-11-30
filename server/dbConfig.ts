/**
 * Database configuration, environment only. No credentials live in the repository.
 *   DATABASE_URL       Postgres connection string (required to use a database; unset = in-memory dev storage)
 *   DATABASE_SSL       "require" to use TLS (hosted databases usually need it), "no-verify" for TLS without
 *                      certificate checks (self-signed hosts), unset for no TLS
 *   DATABASE_POOL_MAX  max connections for the app pool (default 10)
 * The static GitHub Pages build never reads any of this: it has no server and needs no database.
 */
import type { PoolConfig } from "pg";

export function poolConfig(url: string, env: NodeJS.ProcessEnv = process.env): PoolConfig {
  const max = Number(env.DATABASE_POOL_MAX);
  const ssl = env.DATABASE_SSL === "require" ? true : env.DATABASE_SSL === "no-verify" ? { rejectUnauthorized: false } : undefined;
  return { connectionString: url, max: Number.isFinite(max) && max > 0 ? Math.floor(max) : 10, ...(ssl !== undefined ? { ssl } : {}) };
}

/** True when a server database is configured. */
export function databaseConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.DATABASE_URL && env.DATABASE_URL.trim());
}
