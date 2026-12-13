/**
 * Server hardening, dependency-free so it adds nothing to the supply chain.
 *  - resolveSessionSecret: never signs sessions with a public constant
 *  - createRateLimiter:    fixed-window limiter (per key) for login / register
 *  - securityHeaders:      baseline response headers (CSP is a separate, browser-tested step; see docs/AGENT_BRIEF.md)
 *  - applyBodyParsers:     small JSON limit everywhere, large limit only on authenticated data routes
 */
import express, { type Express, type Request, type Response, type NextFunction, type RequestHandler } from "express";
import { randomBytes } from "crypto";

export function resolveSessionSecret(env: NodeJS.ProcessEnv = process.env): string {
  const s = env.SESSION_SECRET?.trim();
  if (s) {
    if (env.NODE_ENV === "production" && s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters in production");
    return s;
  }
  // No secret: only allowed in an explicit dev/test run, and then with a throwaway per-process secret
  // (sessions die on restart) instead of a constant anyone can read in this repo.
  if (env.NODE_ENV === "development" || env.NODE_ENV === "test") return randomBytes(32).toString("hex");
  throw new Error("SESSION_SECRET must be set (NODE_ENV is not development or test)");
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  key?: (req: Request) => string;
  now?: () => number;
}

export function createRateLimiter(opts: RateLimitOptions): RequestHandler {
  const hits = new Map<string, { n: number; reset: number }>();
  const now = opts.now ?? Date.now;
  let lastSweep = now();
  return (req: Request, res: Response, next: NextFunction) => {
    const t = now();
    if (t - lastSweep > opts.windowMs) {
      hits.forEach((v, k) => { if (v.reset <= t) hits.delete(k); });
      lastSweep = t;
    }
    const key = opts.key ? opts.key(req) : (req.ip ?? "unknown");
    let h = hits.get(key);
    if (!h || h.reset <= t) { h = { n: 0, reset: t + opts.windowMs }; hits.set(key, h); }
    h.n++;
    if (h.n > opts.max) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil((h.reset - t) / 1000))));
      return res.status(429).json({ message: "Too many attempts, try again later" });
    }
    next();
  };
}

export function securityHeaders(env: NodeJS.ProcessEnv = process.env): RequestHandler {
  const prod = env.NODE_ENV === "production";
  return (_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    // The app needs the camera on its own origin only.
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
    if (prod) res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
    next();
  };
}

export const DATA_BODY_LIMIT = process.env.DATA_BODY_LIMIT || "25mb";

/** 100 kB JSON everywhere; the big limit is applied per route, after authentication (see routes.ts). */
export function applyBodyParsers(app: Express) {
  const small = express.json({ limit: "100kb", verify: (req: any, _res, buf) => { req.rawBody = buf; } });
  app.use((req, res, next) => (req.path.startsWith("/api/data") ? next() : small(req, res, next)));
  app.use(express.urlencoded({ extended: false, limit: "100kb" }));
}

export const largeJson: RequestHandler = express.json({ limit: DATA_BODY_LIMIT });
