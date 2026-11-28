// Database layer: one small async interface over SQLite (default, built into Node) or PostgreSQL.
// Write SQL with `?` placeholders; they are converted to $1.. for PostgreSQL.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

export type Row = Record<string, any>;
export interface Tx {
  dialect: "sqlite" | "postgres";
  query<T = Row>(sql: string, params?: any[]): Promise<T[]>;
  one<T = Row>(sql: string, params?: any[]): Promise<T | undefined>;
  run(sql: string, params?: any[]): Promise<number>;
}
export interface DB extends Tx {
  dialect: "sqlite" | "postgres";
  tx<T>(fn: (t: Tx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export const uid = () => randomUUID();
export const now = () => new Date().toISOString();

function toPg(sql: string) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

function sqliteImpl(file: string): DB {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { DatabaseSync } = require("node:sqlite");
  if (file !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const d = new DatabaseSync(file);
  d.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
  let chain: Promise<any> = Promise.resolve();
  const lock = <T>(fn: () => Promise<T> | T): Promise<T> => {
    const p = chain.then(fn, fn);
    chain = p.catch(() => undefined);
    return p;
  };
  const conv = (p: any[] = []) => p.map((v) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v));
  const inner: Tx = {
    dialect: "sqlite",
    async query(sql, params) { return d.prepare(sql).all(...conv(params)) as any; },
    async one(sql, params) { return d.prepare(sql).get(...conv(params)) as any; },
    async run(sql, params) { return Number(d.prepare(sql).run(...conv(params)).changes); },
  };
  return {
    dialect: "sqlite",
    query: (s, p) => lock(() => inner.query(s, p)),
    one: (s, p) => lock(() => inner.one(s, p)),
    run: (s, p) => lock(() => inner.run(s, p)),
    tx: (fn) => lock(async () => {
      d.exec("BEGIN IMMEDIATE");
      try { const r = await fn(inner); d.exec("COMMIT"); return r; }
      catch (e) { try { d.exec("ROLLBACK"); } catch {} throw e; }
    }),
    async close() { d.close(); },
  };
}

function pgImpl(url: string): DB {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  let exec: { query: (s: string, p?: any[]) => Promise<{ rows: any[]; rowCount?: number | null; affectedRows?: number }> };
  let begin: () => Promise<{ client: any; release: () => Promise<void> }>;
  let closer: () => Promise<void>;
  if (url.startsWith("pglite:")) {
    // PGlite = PostgreSQL compiled to WASM; used for automated tests of the PostgreSQL code path.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { PGlite } = require("@electric-sql/pglite");
    const db = new PGlite(url === "pglite:memory" ? undefined : url.slice(7));
    let q: Promise<any> = Promise.resolve();
    exec = { query: (s, p) => db.query(s, p) };
    begin = async () => {
      let free!: () => void;
      const gate = new Promise<void>((r) => (free = r));
      const prev = q; q = prev.then(() => gate);
      await prev;
      return { client: { query: (s: string, p?: any[]) => db.query(s, p) }, release: async () => free() };
    };
    closer = async () => db.close();
    const base = exec.query;
    exec = { query: async (s, p) => { const prev = q; let free!: () => void; const gate = new Promise<void>((r) => (free = r)); q = prev.then(() => gate); await prev; try { return await base(s, p); } finally { free(); } } };
  } else {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Pool } = require("pg");
    const pool = new Pool({ connectionString: url, max: 10 });
    exec = pool;
    begin = async () => { const c = await pool.connect(); return { client: c, release: async () => c.release() }; };
    closer = () => pool.end();
  }
  const mk = (e: { query: (s: string, p?: any[]) => Promise<any> }): Tx => ({
    dialect: "postgres",
    async query(sql, params) { return (await e.query(toPg(sql), params)).rows; },
    async one(sql, params) { return (await e.query(toPg(sql), params)).rows[0]; },
    async run(sql, params) { const r = await e.query(toPg(sql), params); return Number(r.rowCount ?? r.affectedRows ?? 0); },
  });
  const top = mk(exec);
  return {
    ...top,
    dialect: "postgres",
    async tx(fn) {
      const { client, release } = await begin();
      try {
        await client.query("BEGIN");
        const r = await fn(mk(client));
        await client.query("COMMIT");
        return r;
      } catch (e) { try { await client.query("ROLLBACK"); } catch {} throw e; }
      finally { await release(); }
    },
    close: closer,
  };
}

const g = globalThis as any;
export function getDb(): DB {
  if (g.__restora_db) return g.__restora_db;
  const url = process.env.DATABASE_URL;
  g.__restora_db = url ? pgImpl(url) : sqliteImpl(process.env.SQLITE_PATH || "./data/restora.sqlite");
  return g.__restora_db;
}
export function setDb(d: DB) { g.__restora_db = d; }
export function openDb(url?: string): DB { return url ? pgImpl(url) : sqliteImpl(":memory:"); }

export async function migrate(db: DB, dir = path.join(process.cwd(), "db", "migrations")) {
  await db.run("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
  const done = new Set((await db.query<{ name: string }>("SELECT name FROM schema_migrations")).map((r) => r.name));
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const applied: string[] = [];
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    const stmts = sql.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean);
    await db.tx(async (t) => {
      for (const s of stmts) await t.run(s);
      await t.run("INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)", [f, now()]);
    });
    applied.push(f);
  }
  return applied;
}
