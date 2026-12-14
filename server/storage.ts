import { randomUUID } from "crypto";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { databaseConfigured, poolConfig } from "./dbConfig";
import { users, userData, type User, type InsertUser } from "@shared/schema";

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  countUsers(): Promise<number>;
  getAllData(userId: string): Promise<Record<string, unknown>>;
  putData(userId: string, key: string, value: unknown): Promise<void>;
  deleteData(userId: string, key: string): Promise<void>;
}

/** Postgres storage. Every query is scoped by userId. */
// Any drizzle Postgres database (node-postgres in production, PGlite in tests). Queries only use the shared API.
type PgDb = PgDatabase<any, any, any>;

export class PgStorage implements IStorage {
  private db: PgDb;
  constructor(dbOrUrl: string | PgDb) {
    this.db = typeof dbOrUrl === "string"
      ? drizzle(new pg.Pool(poolConfig(dbOrUrl)))
      : dbOrUrl;
  }
  async getUser(id: string) { return (await this.db.select().from(users).where(eq(users.id, id)))[0]; }
  async getUserByUsername(name: string) { return (await this.db.select().from(users).where(eq(users.username, name)))[0]; }
  async createUser(u: InsertUser) { return (await this.db.insert(users).values(u).returning())[0]; }
  async countUsers() { return (await this.db.select({ id: users.id }).from(users).limit(1)).length; }
  async getAllData(userId: string) {
    const rows = await this.db.select().from(userData).where(eq(userData.userId, userId));
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }
  async putData(userId: string, key: string, value: unknown) {
    await this.db.insert(userData).values({ userId, key, value: value as any })
      .onConflictDoUpdate({ target: [userData.userId, userData.key], set: { value: value as any, updatedAt: new Date() } });
  }
  async deleteData(userId: string, key: string) {
    await this.db.delete(userData).where(and(eq(userData.userId, userId), eq(userData.key, key)));
  }
}

/** In-memory fallback for local dev without a database. Data is lost on restart. */
export class MemStorage implements IStorage {
  private u = new Map<string, User>();
  private d = new Map<string, Map<string, unknown>>();
  async getUser(id: string) { return this.u.get(id); }
  async getUserByUsername(name: string) { return Array.from(this.u.values()).find((x) => x.username === name); }
  async countUsers() { return this.u.size; }
  async createUser(i: InsertUser) { const user = { ...i, id: randomUUID() }; this.u.set(user.id, user); return user; }
  async getAllData(uid: string) { return Object.fromEntries(this.d.get(uid) ?? []); }
  async putData(uid: string, key: string, value: unknown) {
    if (!this.d.has(uid)) this.d.set(uid, new Map());
    this.d.get(uid)!.set(key, value);
  }
  async deleteData(uid: string, key: string) { this.d.get(uid)?.delete(key); }
}

/**
 * Production must never run on the in-memory fallback: it looks healthy and then
 * loses every record on restart. Fail at module load instead, so a missing
 * DATABASE_URL is a loud startup error rather than silent data loss.
 */
function createStorage(): IStorage {
  if (process.env.DATABASE_URL) return new PgStorage(process.env.DATABASE_URL);
  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL must be set in production: refusing to start with in-memory storage");
  }
  return new MemStorage();
}

export const storage: IStorage = createStorage();
export const usingDatabase = databaseConfigured();
