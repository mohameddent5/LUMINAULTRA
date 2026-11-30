/**
 * Database layer test, no live database: applies the real SQL migrations to an in-process Postgres (PGlite)
 * and runs the real PgStorage against it. Also checks the env-only config and that no credential is committed.
 */
import { execSync } from "child_process";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { PgStorage, MemStorage, type IStorage } from "../server/storage";
import { poolConfig, databaseConfigured } from "../server/dbConfig";

let f = 0;
const check = (n: string, ok: boolean) => { console.log(ok ? "  ok  " : "  FAIL", n); if (!ok) f++; };
const rejects = async (p: Promise<unknown>) => { try { await p; return false; } catch { return true; } };

async function suite(name: string, s: IStorage) {
  const a = await s.createUser({ username: "alice", password: "hash-a" });
  const b = await s.createUser({ username: "bob", password: "hash-b" });
  check(`${name}: createUser assigns an id`, typeof a.id === "string" && a.id.length > 10 && a.id !== b.id);
  check(`${name}: getUser and getUserByUsername`, (await s.getUser(a.id))?.username === "alice" && (await s.getUserByUsername("bob"))?.id === b.id);
  check(`${name}: unknown user is undefined`, (await s.getUserByUsername("nobody")) === undefined);
  if (name !== "mem") check(`${name}: duplicate username is rejected`, await rejects(s.createUser({ username: "alice", password: "x" })));
  await s.putData(a.id, "patientArchive", [{ id: 1 }]);
  await s.putData(a.id, "clinicSettings", { name: "C" });
  await s.putData(b.id, "patientArchive", [{ id: 99 }]);
  const all = await s.getAllData(a.id);
  check(`${name}: data is stored per key`, JSON.stringify(all) === JSON.stringify({ patientArchive: [{ id: 1 }], clinicSettings: { name: "C" } }));
  check(`${name}: data is scoped by user`, JSON.stringify((await s.getAllData(b.id)).patientArchive) === JSON.stringify([{ id: 99 }]));
  await s.putData(a.id, "patientArchive", [{ id: 2 }]);
  check(`${name}: put again replaces, not duplicates`, JSON.stringify((await s.getAllData(a.id)).patientArchive) === JSON.stringify([{ id: 2 }]));
  await s.deleteData(a.id, "clinicSettings");
  check(`${name}: delete removes only that key`, !("clinicSettings" in (await s.getAllData(a.id))) && "patientArchive" in (await s.getAllData(a.id)));
  check(`${name}: delete for one user leaves the other`, "patientArchive" in (await s.getAllData(b.id)));
  return { a, b };
}

async function main() {
  const lite = new PGlite();
  const db = drizzle(lite);
  await migrate(db, { migrationsFolder: "./migrations" });
  const tables = (await lite.query<{ table_name: string }>("select table_name from information_schema.tables where table_schema='public' order by 1")).rows.map((r) => r.table_name);
  check("migrations create users and user_data", tables.includes("users") && tables.includes("user_data"));
  await migrate(db, { migrationsFolder: "./migrations" });
  check("migrations are safe to run twice", true);
  const pg = new PgStorage(db as never);
  const { a } = await suite("pg", pg);
  await lite.query("delete from users where id = $1", [a.id]);
  const left = (await lite.query<{ n: number }>("select count(*)::int as n from user_data where user_id = $1", [a.id])).rows[0].n;
  check("pg: deleting a user cascades to that user's data", left === 0);
  await suite("mem", new MemStorage());

  check("poolConfig: defaults", poolConfig("postgres://h/d", {}).max === 10 && poolConfig("postgres://h/d", {}).ssl === undefined);
  check("poolConfig: pool size from env", poolConfig("postgres://h/d", { DATABASE_POOL_MAX: "4" }).max === 4);
  check("poolConfig: bad pool size falls back", poolConfig("postgres://h/d", { DATABASE_POOL_MAX: "abc" }).max === 10 && poolConfig("postgres://h/d", { DATABASE_POOL_MAX: "-3" }).max === 10);
  check("poolConfig: ssl require and no-verify", poolConfig("u", { DATABASE_SSL: "require" }).ssl === true && JSON.stringify(poolConfig("u", { DATABASE_SSL: "no-verify" }).ssl) === '{"rejectUnauthorized":false}');
  check("databaseConfigured: unset or blank is false", !databaseConfigured({}) && !databaseConfigured({ DATABASE_URL: "  " }) && databaseConfigured({ DATABASE_URL: "postgres://h/d" }));

  // no credential in tracked files (placeholder in .env.example allowed)
  const out = execSync("git grep -n -I -E 'postgres(ql)?://[^ \"<>]+:[^ \"<>@]+@[^ \"<>]+' -- . ':!package-lock.json' ':!script/test-db.ts' || true", { encoding: "utf8" });
  const bad = out.split("\n").filter((l) => l.trim() && !/USER:PASSWORD@HOST/.test(l));
  check("no connection string with a password is committed", bad.length === 0);
  const tracked = execSync("git ls-files", { encoding: "utf8" }).split("\n");
  check("no .env file is tracked (only .env.example)", !tracked.some((p) => /(^|\/)\.env(\.|$)/.test(p) && !p.endsWith(".env.example")));

  await lite.close();
  if (f) { console.log(`db: ${f} FAILED`); process.exit(1); } else console.log("db: all checks passed");
}
main().catch((e) => { console.error(e); process.exit(1); });
