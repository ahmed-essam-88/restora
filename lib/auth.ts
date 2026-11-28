import bcrypt from "bcryptjs";
import { createHash, randomBytes, createHmac, timingSafeEqual } from "node:crypto";
import { getDb, uid, now, Row } from "./db";
import { forbidden, unauthorized } from "./util";

export type Role = "owner" | "manager" | "cashier" | "kitchen" | "delivery" | "customer";
export const STAFF_ROLES: Role[] = ["owner", "manager", "cashier", "kitchen", "delivery"];
export const COOKIE = "restora_session";

export interface SessionUser { id: string; email: string; name: string; phone: string | null; role: Role; branch_id: string | null }

export const hashPassword = (pw: string) => bcrypt.hashSync(pw, 11);
export const verifyPassword = (pw: string, h: string) => bcrypt.compareSync(pw, h);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export function validatePassword(pw: string) {
  if (typeof pw !== "string" || pw.length < 10) return "Password must be at least 10 characters";
  if (!/[a-zA-Z]/.test(pw) || !/[0-9]/.test(pw)) return "Password must contain letters and numbers";
  return null;
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  const exp = new Date(Date.now() + 7 * 864e5).toISOString();
  await getDb().run("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?,?,?,?)", [sha(token), userId, exp, now()]);
  return { token, exp };
}
export async function destroySession(token: string) { await getDb().run("DELETE FROM sessions WHERE token_hash=?", [sha(token)]); }

export function cookieHeader(token: string, maxAgeSec = 7 * 86400) {
  const secure = (process.env.APP_URL || "").startsWith("https") ? "; Secure" : "";
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}
export function parseCookies(h: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  (h || "").split(";").forEach((p) => { const i = p.indexOf("="); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
export async function userFromToken(token?: string): Promise<SessionUser | null> {
  if (!token) return null;
  const r = await getDb().one<Row>(
    "SELECT u.id,u.email,u.name,u.phone,u.role,u.branch_id,u.active,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?", [sha(token)]);
  if (!r || !r.active || r.expires_at < now()) return null;
  return { id: r.id, email: r.email, name: r.name, phone: r.phone, role: r.role, branch_id: r.branch_id };
}
export async function currentUser(req: Request): Promise<SessionUser | null> {
  return userFromToken(parseCookies(req.headers.get("cookie"))[COOKIE]);
}
export function need(u: SessionUser | null, ...roles: Role[]): SessionUser {
  if (!u) throw unauthorized();
  if (roles.length && !roles.includes(u.role)) throw forbidden("Your role cannot do this");
  return u;
}
/** Staff below owner only see/act on their own branch. */
export function branchScope(u: SessionUser): string | null { return u.role === "owner" ? null : u.branch_id; }
export function canAccessBranch(u: SessionUser, branchId: string) { return u.role === "owner" || u.branch_id === branchId; }

export async function audit(userId: string | null, action: string, entity?: string, entityId?: string, detail?: any, ip?: string) {
  await getDb().run("INSERT INTO audit_logs (id,user_id,action,entity,entity_id,detail,ip,created_at) VALUES (?,?,?,?,?,?,?,?)",
    [uid(), userId, action, entity ?? null, entityId ?? null, detail ? JSON.stringify(detail).slice(0, 2000) : null, ip ?? null, now()]);
}

// --- tiny in-memory login rate limiter (per process; use a reverse proxy limiter for multi-instance) ---
const attempts = new Map<string, { n: number; t: number }>();
export function rateLimit(key: string, max = 8, windowMs = 10 * 60_000) {
  const t = Date.now(); const a = attempts.get(key);
  if (!a || t - a.t > windowMs) { attempts.set(key, { n: 1, t }); return; }
  if (++a.n > max) throw Object.assign(new Error("Too many attempts. Try again later."), { status: 429 });
}
export function resetRate(key: string) { attempts.delete(key); }

export function signHmac(secret: string, body: string) { return createHmac("sha256", secret).update(body).digest("hex"); }
export function safeEq(a: string, b: string) { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); }
export const newToken = (n = 16) => randomBytes(n).toString("hex");
