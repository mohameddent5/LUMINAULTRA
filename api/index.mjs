// server/app.ts
import express2 from "express";

// shared/schema.ts
import { sql } from "drizzle-orm";
import { pgTable, text, varchar, jsonb, timestamp, primaryKey } from "drizzle-orm/pg-core";
import { z } from "zod";
var users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull()
});
var userData = pgTable("user_data", {
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow()
}, (t) => ({ pk: primaryKey({ columns: [t.userId, t.key] }) }));
var SYNCED_KEYS = ["patientArchive", "capturedSnapshots", "treatmentPlans", "clinicSettings"];
var credentialsSchema = z.object({
  username: z.string().trim().min(3).max(64),
  password: z.string().min(8).max(200)
});

// server/storage.ts
import { randomUUID } from "crypto";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

// server/dbConfig.ts
function poolConfig(url, env = process.env) {
  const max = Number(env.DATABASE_POOL_MAX);
  const ssl = env.DATABASE_SSL === "require" ? true : env.DATABASE_SSL === "no-verify" ? { rejectUnauthorized: false } : void 0;
  return { connectionString: url, max: Number.isFinite(max) && max > 0 ? Math.floor(max) : 10, ...ssl !== void 0 ? { ssl } : {} };
}
function databaseConfigured(env = process.env) {
  return Boolean(env.DATABASE_URL && env.DATABASE_URL.trim());
}

// server/storage.ts
var PgStorage = class {
  db;
  constructor(dbOrUrl) {
    this.db = typeof dbOrUrl === "string" ? drizzle(new pg.Pool(poolConfig(dbOrUrl))) : dbOrUrl;
  }
  async getUser(id) {
    return (await this.db.select().from(users).where(eq(users.id, id)))[0];
  }
  async getUserByUsername(name) {
    return (await this.db.select().from(users).where(eq(users.username, name)))[0];
  }
  async createUser(u) {
    return (await this.db.insert(users).values(u).returning())[0];
  }
  async countUsers() {
    return (await this.db.select({ id: users.id }).from(users).limit(1)).length;
  }
  async getAllData(userId) {
    const rows = await this.db.select().from(userData).where(eq(userData.userId, userId));
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }
  async putData(userId, key, value) {
    await this.db.insert(userData).values({ userId, key, value }).onConflictDoUpdate({ target: [userData.userId, userData.key], set: { value, updatedAt: /* @__PURE__ */ new Date() } });
  }
  async deleteData(userId, key) {
    await this.db.delete(userData).where(and(eq(userData.userId, userId), eq(userData.key, key)));
  }
};
var MemStorage = class {
  u = /* @__PURE__ */ new Map();
  d = /* @__PURE__ */ new Map();
  async getUser(id) {
    return this.u.get(id);
  }
  async getUserByUsername(name) {
    return Array.from(this.u.values()).find((x) => x.username === name);
  }
  async countUsers() {
    return this.u.size;
  }
  async createUser(i) {
    const user = { ...i, id: randomUUID() };
    this.u.set(user.id, user);
    return user;
  }
  async getAllData(uid2) {
    return Object.fromEntries(this.d.get(uid2) ?? []);
  }
  async putData(uid2, key, value) {
    if (!this.d.has(uid2)) this.d.set(uid2, /* @__PURE__ */ new Map());
    this.d.get(uid2).set(key, value);
  }
  async deleteData(uid2, key) {
    this.d.get(uid2)?.delete(key);
  }
};
function createStorage() {
  if (process.env.DATABASE_URL) return new PgStorage(process.env.DATABASE_URL);
  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL must be set in production: refusing to start with in-memory storage");
  }
  return new MemStorage();
}
var storage = createStorage();
var usingDatabase = databaseConfigured();

// server/auth.ts
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import createMemoryStore from "memorystore";
import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import { randomBytes as randomBytes2, scrypt as scryptCb, timingSafeEqual } from "crypto";
import { promisify } from "util";
import pg2 from "pg";

// server/security.ts
import express from "express";
import { randomBytes } from "crypto";
function resolveSessionSecret(env = process.env) {
  const s = env.SESSION_SECRET?.trim();
  if (s) {
    if (env.NODE_ENV === "production" && s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters in production");
    return s;
  }
  if (env.NODE_ENV === "development" || env.NODE_ENV === "test") return randomBytes(32).toString("hex");
  throw new Error("SESSION_SECRET must be set (NODE_ENV is not development or test)");
}
function createRateLimiter(opts) {
  const hits = /* @__PURE__ */ new Map();
  const now = opts.now ?? Date.now;
  let lastSweep = now();
  return (req, res, next) => {
    const t = now();
    if (t - lastSweep > opts.windowMs) {
      hits.forEach((v, k) => {
        if (v.reset <= t) hits.delete(k);
      });
      lastSweep = t;
    }
    const key = opts.key ? opts.key(req) : req.ip ?? "unknown";
    let h = hits.get(key);
    if (!h || h.reset <= t) {
      h = { n: 0, reset: t + opts.windowMs };
      hits.set(key, h);
    }
    h.n++;
    if (h.n > opts.max) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil((h.reset - t) / 1e3))));
      return res.status(429).json({ message: "Too many attempts, try again later" });
    }
    next();
  };
}
function securityHeaders(env = process.env) {
  const prod = env.NODE_ENV === "production";
  return (_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
    if (prod) res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
    next();
  };
}
var DATA_BODY_LIMIT = process.env.DATA_BODY_LIMIT || "25mb";
function applyBodyParsers(app) {
  const small = express.json({ limit: "100kb", verify: (req, _res, buf) => {
    req.rawBody = buf;
  } });
  app.use((req, res, next) => req.path.startsWith("/api/data") ? next() : small(req, res, next));
  app.use(express.urlencoded({ extended: false, limit: "100kb" }));
}
var largeJson = express.json({ limit: DATA_BODY_LIMIT });

// server/auth.ts
var scrypt = promisify(scryptCb);
async function hashPassword(pw) {
  const salt = randomBytes2(16);
  const key = await scrypt(pw, salt, 64);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}
async function verifyPassword(pw, stored) {
  const [saltHex, keyHex] = stored.split(":");
  if (!saltHex || !keyHex) return false;
  const key = await scrypt(pw, Buffer.from(saltHex, "hex"), 64);
  const expected = Buffer.from(keyHex, "hex");
  return expected.length === key.length && timingSafeEqual(expected, key);
}
function requireAuth(req, res, next) {
  if (req.isAuthenticated()) return next();
  res.status(401).json({ message: "Not signed in" });
}
function setupAuth(app) {
  const prod = process.env.NODE_ENV === "production";
  const secret = resolveSessionSecret();
  let store;
  if (process.env.DATABASE_URL) {
    const PgStore = connectPgSimple(session);
    store = new PgStore({
      pool: new pg2.Pool({ ...poolConfig(process.env.DATABASE_URL), max: 3 }),
      createTableIfMissing: true
    });
  } else {
    store = new (createMemoryStore(session))({ checkPeriod: 864e5 });
  }
  if (prod) app.set("trust proxy", 1);
  app.use(session({
    secret,
    resave: false,
    saveUninitialized: false,
    store,
    cookie: { httpOnly: true, sameSite: "lax", secure: prod && process.env.COOKIE_INSECURE !== "1", maxAge: 1e3 * 60 * 60 * 24 * 14 }
  }));
  app.use(passport.initialize());
  app.use(passport.session());
  passport.use(new LocalStrategy(async (username, password, done) => {
    try {
      const u = await storage.getUserByUsername(username);
      if (!u || !await verifyPassword(password, u.password)) return done(null, false);
      return done(null, { id: u.id, username: u.username });
    } catch (e) {
      return done(e);
    }
  }));
  passport.serializeUser((u, done) => done(null, u.id));
  passport.deserializeUser(async (id, done) => {
    try {
      const u = await storage.getUser(id);
      done(null, u ? { id: u.id, username: u.username } : false);
    } catch (e) {
      done(e);
    }
  });
  const loginLimit = createRateLimiter({ windowMs: 15 * 6e4, max: 10, key: (r) => `${r.ip}|${String(r.body?.username ?? "").toLowerCase()}` });
  const registerLimit = createRateLimiter({ windowMs: 60 * 6e4, max: 5 });
  app.post("/api/auth/register", registerLimit, async (req, res, next) => {
    const parsed = credentialsSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Username 3+ chars and password 8+ chars required" });
    if (process.env.ALLOW_REGISTRATION !== "true" && await storage.countUsers() > 0) return res.status(403).json({ message: "Registration is closed" });
    if (await storage.getUserByUsername(parsed.data.username)) return res.status(409).json({ message: "Username taken" });
    const u = await storage.createUser({ username: parsed.data.username, password: await hashPassword(parsed.data.password) });
    req.login({ id: u.id, username: u.username }, (err) => err ? next(err) : res.status(201).json({ id: u.id, username: u.username }));
  });
  app.post("/api/auth/login", loginLimit, passport.authenticate("local"), (req, res) => res.json(req.user));
  app.post("/api/auth/logout", (req, res, next) => req.logout((e) => e ? next(e) : res.json({ ok: true })));
  app.get("/api/auth/me", (req, res) => req.isAuthenticated() ? res.json(req.user) : res.status(401).json({ message: "Not signed in" }));
}

// server/routes.ts
var allowed = new Set(SYNCED_KEYS);
var uid = (req) => req.user.id;
async function registerRoutes(httpServer, app) {
  app.get("/api/health", (_req, res) => res.json({ ok: true, database: usingDatabase }));
  setupAuth(app);
  app.get("/api/data", requireAuth, async (req, res) => res.json(await storage.getAllData(uid(req))));
  app.put("/api/data/:key", requireAuth, largeJson, async (req, res) => {
    const key = String(req.params.key);
    if (!allowed.has(key)) return res.status(400).json({ message: "Unknown data key" });
    if (req.body === void 0 || req.body === null || typeof req.body !== "object") {
      return res.status(400).json({ message: "JSON object or array required" });
    }
    await storage.putData(uid(req), key, req.body);
    res.json({ ok: true });
  });
  app.delete("/api/data/:key", requireAuth, async (req, res) => {
    const key = String(req.params.key);
    if (!allowed.has(key)) return res.status(400).json({ message: "Unknown data key" });
    await storage.deleteData(uid(req), key);
    res.json({ ok: true });
  });
  return httpServer;
}

// server/app.ts
import { createServer } from "http";
function log(message, source = "express") {
  const formattedTime = (/* @__PURE__ */ new Date()).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true
  });
  console.log(`${formattedTime} [${source}] ${message}`);
}
async function createApp() {
  const app = express2();
  const httpServer = createServer(app);
  app.use(securityHeaders());
  app.use((_req, res, next) => {
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
    next();
  });
  applyBodyParsers(app);
  app.use((req, res, next) => {
    const start = Date.now();
    const path = req.path;
    let capturedJsonResponse = void 0;
    const originalResJson = res.json;
    res.json = function(bodyJson, ...args) {
      capturedJsonResponse = bodyJson;
      return originalResJson.apply(res, [bodyJson, ...args]);
    };
    res.on("finish", () => {
      const duration = Date.now() - start;
      if (path.startsWith("/api")) {
        const logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
        log(logLine);
      }
    });
    next();
  });
  await registerRoutes(httpServer, app);
  app.use((err, _req, res, _next) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";
    console.error("Request error:", message);
    if (!res.headersSent) {
      res.status(status).json({ message });
    }
  });
  return { app, httpServer };
}

// server/vercel.ts
var appPromise;
function getApp() {
  appPromise ??= createApp().then(({ app }) => app).catch((err) => {
    appPromise = void 0;
    throw err;
  });
  return appPromise;
}
async function handler(req, res) {
  const [pathname, search = ""] = (req.url ?? "/").split("?");
  const query = new URLSearchParams(search);
  const forwarded = query.get("__path");
  if (forwarded !== null) {
    query.delete("__path");
    const rest = query.toString();
    req.url = `/api/${forwarded}${rest ? `?${rest}` : ""}`;
  } else if (pathname === "/api/index") {
    req.url = "/api";
  }
  const app = await getApp();
  return app(req, res);
}
export {
  handler as default
};
