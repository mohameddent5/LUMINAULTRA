/** Server hardening test: real Express app, real routes, in-memory storage, ephemeral port. */
process.env.NODE_ENV = "test";
process.env.SESSION_SECRET = "x".repeat(40);
delete process.env.DATABASE_URL;
delete process.env.ALLOW_REGISTRATION;
import express from "express";
import { createServer } from "http";
import type { AddressInfo } from "net";
import { resolveSessionSecret, createRateLimiter, securityHeaders, applyBodyParsers } from "../server/security";
import { registerRoutes } from "../server/routes";

let f = 0;
const check = (n: string, ok: boolean) => { console.log(ok ? "  ok  " : "  FAIL", n); if (!ok) f++; };
const throws = (fn: () => unknown) => { try { fn(); return false; } catch { return true; } };

// --- secret resolution
check("no secret in production throws", throws(() => resolveSessionSecret({ NODE_ENV: "production" } as any)));
check("short secret in production throws", throws(() => resolveSessionSecret({ NODE_ENV: "production", SESSION_SECRET: "short" } as any)));
check("no secret with NODE_ENV unset throws (no silent dev fallback)", throws(() => resolveSessionSecret({} as any)));
const d1 = resolveSessionSecret({ NODE_ENV: "development" } as any), d2 = resolveSessionSecret({ NODE_ENV: "development" } as any);
check("dev secret is random per call, not a constant", d1 !== d2 && d1.length >= 32 && d1 !== "dev-only-secret");

// --- limiter (fake clock)
let t = 0;
const lim = createRateLimiter({ windowMs: 1000, max: 3, key: () => "k", now: () => t });
const hit = () => { let code = 200; const res: any = { setHeader() {}, status(c: number) { code = c; return this; }, json() { return this; } }; lim({} as any, res, () => {}); return code; };
check("3 allowed then 429", hit() === 200 && hit() === 200 && hit() === 200 && hit() === 429);
t = 1500;
check("window resets", hit() === 200);

(async () => {
  const app = express();
  app.use(securityHeaders({ NODE_ENV: "production" } as any));
  applyBodyParsers(app);
  const server = createServer(app);
  await registerRoutes(server, app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

  const h = await fetch(base + "/api/health");
  check("security headers set", h.headers.get("x-content-type-options") === "nosniff" && h.headers.get("x-frame-options") === "DENY" && !!h.headers.get("strict-transport-security"));

  // unauthenticated huge body is refused without being parsed as a 25mb document
  const big = await fetch(base + "/api/data/patientArchive", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ a: "y".repeat(5_000_000) }) });
  check("unauthenticated PUT -> 401", big.status === 401);
  const bigAuth = await post("/api/auth/login", { username: "nobody", password: "x".repeat(200_000) });
  check("oversized body on an auth route -> 413", bigAuth.status === 413);

  // first account bootstraps, second is refused while registration is closed
  const r1 = await post("/api/auth/register", { username: "doctor1", password: "correct horse battery" });
  check("first account can register", r1.status === 201);
  const cookie = (r1.headers.get("set-cookie") || "").split(";")[0];
  const r2 = await post("/api/auth/register", { username: "intruder", password: "correct horse battery" });
  check("second account refused while closed", r2.status === 403);

  // authenticated sync still works with the large parser
  const ok = await fetch(base + "/api/data/patientArchive", { method: "PUT", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ rows: Array(1000).fill("z".repeat(200)) }) });
  check("authenticated PUT works (>100kb body)", ok.status === 200);
  const got = await (await fetch(base + "/api/data", { headers: { cookie } })).json() as any;
  check("data round-trips", Array.isArray(got.patientArchive?.rows) && got.patientArchive.rows.length === 1000);

  // brute force is throttled
  let last = 0;
  for (let i = 0; i < 12; i++) last = (await post("/api/auth/login", { username: "doctor1", password: "wrong-password-" + i })).status;
  check("login throttled after 10 attempts (429)", last === 429);

  server.close();
  if (f) { console.error(`${f} failed`); process.exit(1); }
  console.log("security: all checks passed");
  process.exit(0);
})();
