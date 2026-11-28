import { z } from "zod";
import QRCode from "qrcode";
import fs from "node:fs";
import path from "node:path";
import { getDb, uid, now, Row } from "./db";
import { HttpError, bad, notFound, forbidden, localNow, clampInt } from "./util";
import { currentUser, need, SessionUser, Role, hashPassword, verifyPassword, validatePassword, createSession, destroySession, cookieHeader, COOKIE, parseCookies, audit, rateLimit, resetRate, branchScope, canAccessBranch, newToken } from "./auth";
import { getSettings, setSetting, adminEmails, DEFAULTS } from "./settings";
import * as O from "./orders";
import * as R from "./reservations";
import { adjustStock, stockReport } from "./inventory";
import { analytics } from "./analytics";
import { verifyWebhook, gatewayConfig } from "./payments";

export interface Ctx { req: Request; params: Record<string, string>; query: URLSearchParams; body: any; raw: string; user: SessionUser | null; ip: string; setCookie?: string }
type Handler = (c: Ctx) => Promise<any> | any;
interface Route { method: string; pattern: string; doc: string; h: Handler; re: RegExp; keys: string[]; stream?: boolean }
const routes: Route[] = [];
function add(method: string, pattern: string, doc: string, h: Handler, stream = false) {
  const keys: string[] = [];
  const re = new RegExp("^" + pattern.replace(/:([a-z_]+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "$");
  routes.push({ method, pattern, doc, h, re, keys, stream });
}
const STAFF: Role[] = ["owner", "manager", "cashier", "kitchen", "delivery"];
const OPS: Role[] = ["owner", "manager", "cashier"];
const MGMT: Role[] = ["owner", "manager"];

const branchFilter = (u: SessionUser, q: URLSearchParams) => {
  const b = branchScope(u) || q.get("branch") || null;
  if (b && !canAccessBranch(u, b)) throw forbidden();
  return b;
};
const pub = (u: Row) => ({ id: u.id, email: u.email, name: u.name, phone: u.phone, role: u.role, branch_id: u.branch_id });

// ---------- public menu ----------
add("GET", "/api/menu", "Categories and available products with options", async () => {
  const db = getDb();
  const categories = await db.query<Row>("SELECT * FROM categories WHERE active=1 ORDER BY sort, name");
  const products = await db.query<Row>("SELECT p.*, (SELECT AVG(rating) FROM reviews r WHERE r.product_id=p.id AND r.approved=1) AS rating, (SELECT COUNT(*) FROM reviews r WHERE r.product_id=p.id AND r.approved=1) AS review_count FROM products p WHERE p.available=1 ORDER BY p.sort, p.name");
  const options = await db.query<Row>("SELECT * FROM product_options ORDER BY sort, name");
  return { categories, products: products.map((p) => ({ ...p, tags: p.tags ? String(p.tags).split(",").map((x) => x.trim()).filter(Boolean) : [], options: options.filter((o) => o.product_id === p.id) })) };
});
add("GET", "/api/products/:id", "Product detail with reviews", async (c) => {
  const db = getDb();
  const p = await db.one<Row>("SELECT * FROM products WHERE id=?", [c.params.id]); if (!p) throw notFound();
  return { ...p, options: await db.query("SELECT * FROM product_options WHERE product_id=? ORDER BY sort,name", [p.id]), reviews: await db.query("SELECT name,rating,body,created_at FROM reviews WHERE product_id=? AND approved=1 ORDER BY created_at DESC LIMIT 30", [p.id]) };
});
add("GET", "/api/branches", "Branches and contact details", async () => ({ branches: await getDb().query("SELECT * FROM branches WHERE active=1 ORDER BY name") }));
add("GET", "/api/offers", "Active promotions", async () => ({ promotions: await getDb().query("SELECT * FROM promotions WHERE active=1") }));
add("GET", "/api/config", "Public configuration and enabled payment methods", async () => {
  const s = await getSettings(); const g = gatewayConfig();
  return { restaurant_name: s.restaurant_name, currency: s.currency, tax_rate_bp: Number(s.tax_rate_bp), payment_methods: { cod: s.cod_enabled === "1", cash: s.cash_enabled === "1", bank_transfer: s.bank_transfer_enabled === "1", online: g.enabled }, refund_policy: s.refund_policy, demo: !!process.env.DEMO_MODE, storage: process.env.VERCEL ? "hosted-demo" : "local" };
});
add("GET", "/api/restaurant", "Restaurant story", async () => ({ restaurant: await getDb().one("SELECT * FROM restaurants LIMIT 1") }));
add("GET", "/api/reviews", "Latest restaurant reviews", async () => ({ reviews: await getDb().query("SELECT name,rating,body,created_at FROM reviews WHERE approved=1 ORDER BY created_at DESC LIMIT 12") }));
add("POST", "/api/reviews", "Post a review (signed-in customers who ordered the product, or branch review)", async (c) => {
  const u = need(c.user);
  const b = z.object({ product_id: z.string().optional(), rating: z.number().int().min(1).max(5), body: z.string().max(800).optional() }).parse(c.body);
  const db = getDb();
  if (b.product_id) {
    const had = await db.one("SELECT 1 AS x FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.user_id=? AND i.product_id=? AND o.status='completed'", [u.id, b.product_id]);
    if (!had) throw bad("You can review dishes you have received");
  }
  await db.run("INSERT INTO reviews (id,product_id,user_id,name,rating,body,approved,created_at) VALUES (?,?,?,?,?,?,1,?)", [uid(), b.product_id ?? null, u.id, u.name, b.rating, b.body ?? null, now()]);
  return { ok: true };
});

// ---------- auth ----------
add("POST", "/api/auth/register", "Create a customer account", async (c) => {
  const b = z.object({ email: z.string().email().max(200), name: z.string().min(1).max(100), phone: z.string().max(30).optional(), password: z.string() }).parse(c.body);
  rateLimit("reg:" + c.ip, 10);
  const err = validatePassword(b.password); if (err) throw bad(err);
  const db = getDb(); const email = b.email.trim().toLowerCase();
  if (await db.one("SELECT 1 AS x FROM users WHERE email=?", [email])) throw new HttpError(409, "An account with this email already exists");
  // Emails listed in ADMIN_EMAILS become owner (administrator) when they register. No password is ever stored in the repo.
  const role: Role = adminEmails().includes(email) ? "owner" : "customer";
  const id = uid();
  await db.run("INSERT INTO users (id,email,name,phone,password_hash,role,created_at) VALUES (?,?,?,?,?,?,?)", [id, email, b.name.trim(), b.phone ?? null, hashPassword(b.password), role, now()]);
  await audit(id, "register", "user", id, { role }, c.ip);
  const s = await createSession(id); c.setCookie = cookieHeader(s.token);
  return { user: { id, email, name: b.name, role } };
});
add("POST", "/api/auth/login", "Sign in (sets HTTP-only session cookie)", async (c) => {
  const b = z.object({ email: z.string(), password: z.string() }).parse(c.body);
  const key = "login:" + c.ip + ":" + b.email.toLowerCase(); rateLimit(key);
  const u = await getDb().one<Row>("SELECT * FROM users WHERE email=?", [b.email.trim().toLowerCase()]);
  if (!u || !u.active || !verifyPassword(b.password, u.password_hash)) { await audit(u?.id ?? null, "login_failed", "user", u?.id, { email: b.email }, c.ip); throw new HttpError(401, "Wrong email or password"); }
  resetRate(key);
  const s = await createSession(u.id); c.setCookie = cookieHeader(s.token);
  await audit(u.id, "login", "user", u.id, null, c.ip);
  return { user: pub(u) };
});
add("POST", "/api/auth/logout", "Sign out", async (c) => {
  const tok = parseCookies(c.req.headers.get("cookie"))[COOKIE]; if (tok) await destroySession(tok);
  c.setCookie = cookieHeader("", 0); return { ok: true };
});
add("GET", "/api/auth/me", "Current user or null", async (c) => ({ user: c.user }));
add("GET", "/api/my/addresses", "Saved delivery addresses", async (c) => ({ addresses: await getDb().query("SELECT * FROM addresses WHERE user_id=? ORDER BY is_default DESC, label", [need(c.user).id]) }));
add("POST", "/api/my/addresses", "Save a delivery address", async (c) => {
  const u = need(c.user); const b = z.object({ label: z.string().min(1).max(40), line: z.string().min(3).max(300), city: z.string().max(80).optional(), notes: z.string().max(200).optional(), is_default: z.boolean().optional() }).parse(c.body);
  const db = getDb(); if (b.is_default) await db.run("UPDATE addresses SET is_default=0 WHERE user_id=?", [u.id]);
  const id = uid(); await db.run("INSERT INTO addresses (id,user_id,label,line,city,notes,is_default) VALUES (?,?,?,?,?,?,?)", [id, u.id, b.label, b.line, b.city ?? null, b.notes ?? null, b.is_default ? 1 : 0]); return { id };
});
add("DELETE", "/api/my/addresses/:id", "Delete a saved address", async (c) => { await getDb().run("DELETE FROM addresses WHERE id=? AND user_id=?", [c.params.id, need(c.user).id]); return { ok: true }; });
add("GET", "/api/my/orders", "Order history", async (c) => {
  const u = need(c.user);
  return { orders: await getDb().query("SELECT id,number,status,type,total_cents,payment_status,payment_method,tracking_token,created_at FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 100", [u.id]) };
});
add("GET", "/api/my/orders/:token/reorder", "Items of a past order for repeat ordering (current prices, skips unavailable)", async (c) => {
  const u = need(c.user); const db = getDb();
  const o = await db.one<Row>("SELECT id,branch_id FROM orders WHERE tracking_token=? AND user_id=?", [c.params.token, u.id]); if (!o) throw notFound();
  const items = await db.query<Row>("SELECT product_id,qty,options_json FROM order_items WHERE order_id=?", [o.id]);
  const out = [];
  for (const i of items) { const p = await db.one<Row>("SELECT id FROM products WHERE id=? AND available=1", [i.product_id]); if (p) out.push({ product_id: i.product_id, qty: i.qty, option_ids: (i.options_json ? JSON.parse(i.options_json) : []).map((x: any) => x.id) }); }
  return { branch_id: o.branch_id, items: out };
});

// ---------- ordering ----------
add("POST", "/api/quote", "Price a cart: subtotal, discount, tax, delivery fee, total", async (c) => {
  const q = await O.quote(getDb(), O.OrderInput.parse(c.body)); const { settings, ...rest } = q; return rest;
});
add("POST", "/api/orders", "Place an order (guest or signed in)", async (c) => {
  const b = O.OrderInput.parse(c.body);
  rateLimit("order:" + c.ip, 30, 10 * 60_000);
  return O.placeOrder(b, c.user, b.type === "dine_in" ? "qr" : "web");
});
add("GET", "/api/orders/track/:token", "Order status by tracking token", async (c) => {
  const o = await O.orderDetail("o.tracking_token=?", c.params.token); if (!o) throw notFound("Order not found");
  const s = await getSettings();
  const { user_id, driver_id, ...safe } = o as any;
  return { order: safe, bank: o.payment_method === "bank_transfer" ? { bank_name: s.bank_name, account_name: s.bank_account_name, account_number: s.bank_account_number, instructions: s.payment_instructions } : null, currency: s.currency };
});
add("GET", "/api/orders/track/:token/stream", "Server-sent events: live order status", async (c) => {
  const token = c.params.token; const enc = new TextEncoder(); let last = ""; let closed = false;
  const stream = new ReadableStream({
    async start(ctl) {
      const tick = async () => {
        if (closed) return;
        try {
          const o = await getDb().one<Row>("SELECT status,payment_status,updated_at FROM orders WHERE tracking_token=?", [token]);
          const s = JSON.stringify(o || null);
          if (s !== last) { last = s; ctl.enqueue(enc.encode(`data: ${s}\n\n`)); } else ctl.enqueue(enc.encode(": ping\n\n"));
        } catch { /* ignore */ }
      };
      await tick();
      const iv = setInterval(tick, 3000);
      c.req.signal.addEventListener("abort", () => { closed = true; clearInterval(iv); try { ctl.close(); } catch {} });
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
}, true);
add("POST", "/api/orders/track/:token/cancel", "Customer cancellation (until the kitchen starts)", async (c) => O.customerCancel(c.params.token, c.user, c.body?.reason));
add("POST", "/api/orders/track/:token/transfer-reference", "Submit bank transfer reference", async (c) => O.submitTransferReference(c.params.token, String(c.body?.reference || "").trim()));
add("GET", "/api/tables/by-token/:token", "Resolve a table QR token", async (c) => {
  const t = await getDb().one<Row>("SELECT t.id,t.label,t.branch_id,b.name AS branch_name FROM tables_ t JOIN branches b ON b.id=t.branch_id WHERE t.qr_token=? AND t.active=1", [c.params.token]); if (!t) throw notFound("Table not found"); return { table: t };
});
add("POST", "/api/payments/webhook", "Signed payment gateway webhook (HMAC-SHA256 in x-signature)", async (c) => {
  if (!verifyWebhook(c.raw, c.req.headers.get("x-signature"))) throw new HttpError(401, "Invalid signature");
  const ev = z.object({ order_ref: z.number().int(), status: z.string(), provider_ref: z.string(), amount_cents: z.number().int() }).parse(c.body);
  return O.applyGatewayEvent(ev);
});

// ---------- reservations ----------
add("GET", "/api/availability", "Free time slots for branch/date/party", async (c) => R.availability(c.query.get("branch") || "", c.query.get("date") || "", clampInt(c.query.get("party"), 1, 30, 2)));
add("POST", "/api/reservations", "Create a reservation", async (c) => {
  rateLimit("res:" + c.ip, 20, 10 * 60_000);
  return R.createReservation(z.object({ branch_id: z.string(), date: z.string(), time: z.string(), party_size: z.number(), name: z.string().min(1).max(100), phone: z.string().min(6).max(30), email: z.string().email().optional().or(z.literal("")), notes: z.string().max(300).optional() }).parse(c.body), c.user);
});
add("GET", "/api/reservations/lookup", "Find a reservation by code + phone", async (c) => {
  const r = await getDb().one<Row>("SELECT r.*, t.label AS table_label, b.name AS branch_name FROM reservations r JOIN tables_ t ON t.id=r.table_id JOIN branches b ON b.id=r.branch_id WHERE r.code=?", [(c.query.get("code") || "").toUpperCase()]);
  const ph = (c.query.get("phone") || "").replace(/\D/g, "").slice(-8);
  if (!r || !ph || r.phone.replace(/\D/g, "").slice(-8) !== ph) throw notFound("No reservation matches that code and phone");
  const { user_id, ...safe } = r; return { reservation: safe };
});
add("POST", "/api/reservations/:code/modify", "Change date/time/party size", async (c) => R.modifyReservation(c.params.code, c.user, c.body?.phone, { date: c.body?.date, time: c.body?.time, party_size: c.body?.party_size }));
add("POST", "/api/reservations/:code/cancel", "Cancel a reservation", async (c) => R.setReservationStatus(c.params.code, c.user, c.body?.phone, "cancelled"));
add("GET", "/api/my/reservations", "My reservations", async (c) => ({ reservations: await getDb().query("SELECT r.*, t.label AS table_label, b.name AS branch_name FROM reservations r JOIN tables_ t ON t.id=r.table_id JOIN branches b ON b.id=r.branch_id WHERE r.user_id=? ORDER BY r.starts_at DESC", [need(c.user).id]) }));

// ---------- staff: orders ----------
add("GET", "/api/staff/orders", "Orders for the staff member's branch (owner: all)", async (c) => {
  const u = need(c.user, ...STAFF); const b = branchFilter(u, c.query);
  const st = c.query.get("status"); const where: string[] = []; const p: any[] = [];
  if (b) { where.push("o.branch_id=?"); p.push(b); } if (st) { where.push("o.status=?"); p.push(st); }
  const rows = await getDb().query<Row>(`SELECT o.id,o.number,o.status,o.type,o.customer_name,o.phone,o.address,o.total_cents,o.payment_method,o.payment_status,o.created_at,o.branch_id,tb.label AS table_label,(SELECT submitted_reference FROM payments p WHERE p.order_id=o.id ORDER BY p.created_at DESC LIMIT 1) AS submitted_reference FROM orders o LEFT JOIN tables_ tb ON tb.id=o.table_id ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY o.created_at DESC LIMIT 200`, p);
  return { orders: rows };
});
add("GET", "/api/staff/orders/:id", "Full order detail", async (c) => {
  const u = need(c.user, ...STAFF); const o = await O.orderDetail("o.id=?", c.params.id); if (!o) throw notFound();
  if (!canAccessBranch(u, o.branch_id)) throw forbidden(); return { order: o };
});
add("POST", "/api/staff/orders/:id/status", "Move an order through its workflow", async (c) => {
  const u = need(c.user, ...STAFF); const r = await O.setStatus(c.params.id, String(c.body?.status), u, c.body?.reason);
  await audit(u.id, "order_status", "order", c.params.id, { to: c.body?.status }, c.ip); return r;
});
add("POST", "/api/staff/orders/:id/verify-payment", "Approve or reject a bank-transfer/online payment", async (c) => {
  const u = need(c.user, ...OPS); const r = await O.verifyPayment(c.params.id, u, c.body?.approve !== false);
  await audit(u.id, c.body?.approve === false ? "payment_rejected" : "payment_verified", "order", c.params.id, null, c.ip); return r;
});
add("POST", "/api/staff/pos", "Cashier creates an order at the counter", async (c) => {
  const u = need(c.user, ...OPS); const b = O.OrderInput.parse({ ...c.body, branch_id: u.branch_id || c.body?.branch_id });
  if (!canAccessBranch(u, b.branch_id)) throw forbidden(); const r = await O.placeOrder(b, null, "pos"); await audit(u.id, "pos_order", "order", r.id, null, c.ip); return r;
});
add("GET", "/api/staff/kitchen", "Kitchen display: active orders with items", async (c) => {
  const u = need(c.user, "owner", "manager", "kitchen"); const b = branchFilter(u, c.query); const db = getDb();
  const orders = await db.query<Row>(`SELECT o.id,o.number,o.status,o.type,o.notes,o.confirmed_at,o.preparing_at,o.created_at,tb.label AS table_label FROM orders o LEFT JOIN tables_ tb ON tb.id=o.table_id WHERE o.status IN ('confirmed','preparing','ready') ${b ? "AND o.branch_id=?" : ""} ORDER BY o.confirmed_at`, b ? [b] : []);
  for (const o of orders as any[]) o.items = (await db.query<Row>("SELECT name,qty,options_json,notes FROM order_items WHERE order_id=?", [o.id])).map((i) => ({ name: i.name, qty: i.qty, notes: i.notes, options: i.options_json ? JSON.parse(i.options_json) : [] }));
  return { orders, server_time: now() };
});
add("GET", "/api/staff/delivery", "Delivery manager: orders ready or out for delivery", async (c) => {
  const u = need(c.user, "owner", "manager", "delivery"); const b = branchFilter(u, c.query);
  return { orders: await getDb().query(`SELECT id,number,status,customer_name,phone,address,notes,total_cents,payment_method,payment_status,ready_at FROM orders WHERE type='delivery' AND status IN ('confirmed','preparing','ready','out_for_delivery') ${b ? "AND branch_id=?" : ""} ORDER BY created_at`, b ? [b] : []) };
});
add("GET", "/api/staff/refunds", "Refund requests", async (c) => {
  const u = need(c.user, ...OPS); const b = branchFilter(u, c.query);
  return { refunds: await getDb().query(`SELECT r.*, o.number FROM refunds r JOIN orders o ON o.id=r.order_id ${b ? "WHERE o.branch_id=?" : ""} ORDER BY r.created_at DESC LIMIT 100`, b ? [b] : []) };
});
add("POST", "/api/staff/orders/:id/refund", "Request a refund for a paid order", async (c) => {
  const u = need(c.user, ...OPS); return O.requestRefund(c.params.id, u, clampInt(c.body?.amount_cents, 1, 1e9, 0), String(c.body?.reason || "Refund"));
});
add("POST", "/api/staff/refunds/:id/decide", "Approve or reject a refund (manager/owner)", async (c) => {
  const u = need(c.user, ...MGMT); const r = await O.decideRefund(c.params.id, u, c.body?.approve === true); await audit(u.id, "refund_decision", "refund", c.params.id, { approve: c.body?.approve }, c.ip); return r;
});
add("GET", "/api/staff/reservations", "Reservations list", async (c) => {
  const u = need(c.user, ...OPS); const b = branchFilter(u, c.query); const d = c.query.get("date");
  const where: string[] = []; const p: any[] = []; if (b) { where.push("r.branch_id=?"); p.push(b); } if (d) { where.push("r.starts_at LIKE ?"); p.push(d + "%"); }
  return { reservations: await getDb().query(`SELECT r.*, t.label AS table_label FROM reservations r JOIN tables_ t ON t.id=r.table_id ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY r.starts_at LIMIT 300`, p) };
});
add("POST", "/api/staff/reservations/:id/status", "Set reservation status", async (c) => { const u = need(c.user, ...OPS); return R.setReservationStatus(c.params.id, u, undefined, String(c.body?.status)); });

// ---------- inventory ----------
add("GET", "/api/staff/inventory", "Stock levels with low-stock / expiry flags", async (c) => {
  const u = need(c.user, ...MGMT); const b = branchFilter(u, c.query); const s = await getSettings();
  const rows = await stockReport(getDb(), b, localNow(s.timezone).slice(0, 10));
  return { stock: rows, alerts: rows.filter((r) => r.low || r.expired || r.expiring_soon) };
});
add("POST", "/api/staff/inventory/adjust", "Record a purchase, adjustment or waste", async (c) => {
  const u = need(c.user, ...MGMT);
  const b = z.object({ branch_id: z.string(), ingredient_id: z.string(), delta: z.number().refine((x) => x !== 0), reason: z.enum(["purchase", "adjustment", "waste"]), supplier_id: z.string().nullable().optional(), unit_cost_cents: z.number().int().min(0).nullable().optional(), expires_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), note: z.string().max(300).nullable().optional() }).parse({ ...c.body, branch_id: u.branch_id || c.body?.branch_id });
  if (!canAccessBranch(u, b.branch_id)) throw forbidden();
  if (b.reason === "purchase" && b.delta < 0) throw bad("Purchases must add stock");
  await getDb().tx((t) => adjustStock(t, { branchId: b.branch_id, ingredientId: b.ingredient_id, delta: b.delta, reason: b.reason, userId: u.id, supplierId: b.supplier_id, unitCostCents: b.unit_cost_cents, expiresOn: b.expires_on, note: b.note }));
  await audit(u.id, "stock_" + b.reason, "ingredient", b.ingredient_id, b, c.ip); return { ok: true };
});
add("GET", "/api/staff/inventory/movements", "Inventory movement history", async (c) => {
  const u = need(c.user, ...MGMT); const b = branchFilter(u, c.query);
  return { movements: await getDb().query(`SELECT m.*, i.name AS ingredient, i.unit, s.name AS supplier FROM inventory_movements m JOIN ingredients i ON i.id=m.ingredient_id LEFT JOIN suppliers s ON s.id=m.supplier_id ${b ? "WHERE m.branch_id=?" : ""} ORDER BY m.created_at DESC LIMIT 200`, b ? [b] : []) };
});
add("GET", "/api/staff/recipes/:product_id", "Recipe of a product", async (c) => { need(c.user, ...MGMT); return { recipe: await getDb().query("SELECT r.ingredient_id,r.qty,i.name,i.unit FROM recipes r JOIN ingredients i ON i.id=r.ingredient_id WHERE r.product_id=?", [c.params.product_id]) }; });
add("PUT", "/api/staff/recipes/:product_id", "Replace a product's recipe", async (c) => {
  const u = need(c.user, ...MGMT); const rows = z.array(z.object({ ingredient_id: z.string(), qty: z.number().positive() })).parse(c.body?.recipe);
  await getDb().tx(async (t) => { await t.run("DELETE FROM recipes WHERE product_id=?", [c.params.product_id]); for (const r of rows) await t.run("INSERT INTO recipes (product_id,ingredient_id,qty) VALUES (?,?,?)", [c.params.product_id, r.ingredient_id, r.qty]); });
  await audit(u.id, "recipe_update", "product", c.params.product_id, { n: rows.length }, c.ip); return { ok: true };
});

// ---------- analytics, audit, QR ----------
add("GET", "/api/staff/analytics", "Revenue, orders, popular meals, branches, retention, peak hours, consumption", async (c) => {
  const u = need(c.user, ...MGMT); const b = branchFilter(u, c.query);
  const days = clampInt(c.query.get("days"), 1, 366, 30);
  const to = new Date(Date.now() + 864e5).toISOString(); const from = new Date(Date.now() - days * 864e5).toISOString();
  return analytics(b, from, to);
});
add("GET", "/api/staff/audit", "Audit log (owner)", async (c) => { need(c.user, "owner"); return { logs: await getDb().query("SELECT a.*, u.email FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC LIMIT 200") }; });
add("GET", "/api/staff/notifications", "Queued notifications (email/SMS outbox)", async (c) => { need(c.user, ...MGMT); return { notifications: await getDb().query("SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100") }; });
add("GET", "/api/staff/tables", "Tables with QR links", async (c) => {
  const u = need(c.user, ...OPS); const b = branchFilter(u, c.query); const base = process.env.APP_URL || "";
  const rows = await getDb().query<Row>(`SELECT t.*, b.name AS branch_name FROM tables_ t JOIN branches b ON b.id=t.branch_id ${b ? "WHERE t.branch_id=?" : ""} ORDER BY b.name, t.label`, b ? [b] : []);
  return { tables: rows.map((t) => ({ ...t, url: `${base}/t/${t.qr_token}` })) };
});
add("GET", "/api/staff/tables/:id/qr", "QR code (SVG) for a table", async (c) => {
  const u = need(c.user, ...OPS); const t = await getDb().one<Row>("SELECT * FROM tables_ WHERE id=?", [c.params.id]); if (!t) throw notFound(); if (!canAccessBranch(u, t.branch_id)) throw forbidden();
  const origin = process.env.APP_URL || new URL(c.req.url).origin;
  const svg = await QRCode.toString(`${origin}/t/${t.qr_token}`, { type: "svg", margin: 2, width: 320 });
  return new Response(svg, { headers: { "content-type": "image/svg+xml" } });
});
add("GET", "/api/staff/settings", "Business and payment settings (owner)", async (c) => { need(c.user, "owner"); return { settings: await getSettings(), gateway: { enabled: gatewayConfig().enabled, name: gatewayConfig().name } }; });
add("PUT", "/api/staff/settings", "Update settings (owner)", async (c) => {
  const u = need(c.user, "owner"); const b = z.record(z.string(), z.string().max(1000)).parse(c.body);
  for (const [k, v] of Object.entries(b)) { if (!(k in DEFAULTS)) throw bad(`Unknown setting ${k}`); await setSetting(k, v); }
  await audit(u.id, "settings_update", "settings", undefined, Object.keys(b), c.ip); return { ok: true };
});

// ---------- generic admin CRUD ----------
type F = { type: "s" | "i" | "b" | "n"; req?: boolean };
const RES: Record<string, { table: string; roles: Role[]; fields: Record<string, F>; order: string; branchCol?: string }> = {
  categories: { table: "categories", roles: ["owner", "manager"], fields: { name: { type: "s", req: true }, description: { type: "s" }, sort: { type: "i" }, active: { type: "b" } }, order: "sort,name" },
  products: { table: "products", roles: ["owner", "manager"], fields: { category_id: { type: "s", req: true }, name: { type: "s", req: true }, description: { type: "s" }, ingredients_text: { type: "s" }, price_cents: { type: "i", req: true }, image: { type: "s" }, tags: { type: "s" }, available: { type: "b" }, featured: { type: "b" }, sort: { type: "i" } }, order: "sort,name" },
  options: { table: "product_options", roles: ["owner", "manager"], fields: { product_id: { type: "s", req: true }, group_name: { type: "s", req: true }, name: { type: "s", req: true }, price_cents: { type: "i" }, single_choice: { type: "b" }, required: { type: "b" }, sort: { type: "i" } }, order: "product_id,sort" },
  ingredients: { table: "ingredients", roles: ["owner", "manager"], fields: { name: { type: "s", req: true }, unit: { type: "s", req: true }, unit_cost_cents: { type: "i" }, low_stock_threshold: { type: "n" } }, order: "name" },
  suppliers: { table: "suppliers", roles: ["owner", "manager"], fields: { name: { type: "s", req: true }, phone: { type: "s" }, email: { type: "s" }, notes: { type: "s" } }, order: "name" },
  coupons: { table: "coupons", roles: ["owner", "manager"], fields: { code: { type: "s", req: true }, kind: { type: "s", req: true }, value: { type: "i", req: true }, min_order_cents: { type: "i" }, max_uses: { type: "i" }, starts_on: { type: "s" }, ends_on: { type: "s" }, active: { type: "b" } }, order: "code" },
  promotions: { table: "promotions", roles: ["owner", "manager"], fields: { title: { type: "s", req: true }, description: { type: "s" }, coupon_code: { type: "s" }, active: { type: "b" } }, order: "title" },
  branches: { table: "branches", roles: ["owner"], fields: { restaurant_id: { type: "s", req: true }, name: { type: "s", req: true }, address: { type: "s" }, phone: { type: "s" }, lat: { type: "n" }, lon: { type: "n" }, opening_hours: { type: "s" }, delivery_fee_cents: { type: "i" }, min_order_cents: { type: "i" }, delivery_enabled: { type: "b" }, pickup_enabled: { type: "b" }, active: { type: "b" } }, order: "name" },
  tables: { table: "tables_", roles: ["owner", "manager"], fields: { branch_id: { type: "s", req: true }, label: { type: "s", req: true }, seats: { type: "i", req: true }, active: { type: "b" } }, order: "label", branchCol: "branch_id" },
  reviews: { table: "reviews", roles: ["owner", "manager"], fields: { approved: { type: "b" } }, order: "created_at DESC" },
};
function cleanFields(def: (typeof RES)[string], body: any, partial: boolean) {
  const out: Record<string, any> = {};
  for (const [k, f] of Object.entries(def.fields)) {
    if (!(k in (body || {}))) { if (f.req && !partial) throw bad(`${k} is required`); continue; }
    let v = body[k];
    if (v === "" || v === null) { if (f.req) throw bad(`${k} is required`); out[k] = null; continue; }
    if (f.type === "i") { v = Math.round(Number(v)); if (!Number.isFinite(v)) throw bad(`${k} must be a number`); }
    else if (f.type === "n") { v = Number(v); if (!Number.isFinite(v)) throw bad(`${k} must be a number`); }
    else if (f.type === "b") v = v ? 1 : 0; else v = String(v).slice(0, 2000);
    out[k] = v;
  }
  return out;
}
const resOf = (c: Ctx) => { const d = RES[c.params.res]; if (!d) throw notFound("Unknown resource"); need(c.user, ...d.roles); return d; };
add("GET", "/api/admin/:res", "List records of a managed resource", async (c) => {
  const d = resOf(c); const u = c.user!; const b = d.branchCol ? branchScope(u) : null;
  return { items: await getDb().query(`SELECT * FROM ${d.table} ${b ? `WHERE ${d.branchCol}=?` : ""} ORDER BY ${d.order} LIMIT 500`, b ? [b] : []) };
});
add("POST", "/api/admin/:res", "Create a record", async (c) => {
  const d = resOf(c); const u = c.user!; const f = cleanFields(d, c.body, false);
  if (d.branchCol && branchScope(u)) f[d.branchCol] = branchScope(u);
  if (d.table === "coupons") f.code = String(f.code).toUpperCase();
  const id = uid(); const extra: Record<string, any> = { id };
  if (d.table === "tables_") extra.qr_token = newToken(10);
  if (d.table === "reviews") throw bad("Reviews are created by customers");
  if (d.table === "products" || d.table === "categories") { f.available ??= 1; }
  if (d.table === "categories") { delete f.available; f.active ??= 1; }
  const all = { ...extra, ...f }; const cols = Object.keys(all);
  await getDb().run(`INSERT INTO ${d.table} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`, cols.map((k) => all[k]));
  await audit(u.id, "create_" + c.params.res, d.table, id, f, c.ip); return { id };
});
add("PUT", "/api/admin/:res/:id", "Update a record", async (c) => {
  const d = resOf(c); const u = c.user!; const f = cleanFields(d, c.body, true); const cols = Object.keys(f);
  if (!cols.length) throw bad("Nothing to update");
  if (d.table === "coupons" && f.code) f.code = String(f.code).toUpperCase();
  const b = d.branchCol ? branchScope(u) : null;
  const n = await getDb().run(`UPDATE ${d.table} SET ${cols.map((k) => k + "=?").join(",")} WHERE id=? ${b ? `AND ${d.branchCol}=?` : ""}`, [...cols.map((k) => f[k]), c.params.id, ...(b ? [b] : [])]);
  if (!n) throw notFound(); await audit(u.id, "update_" + c.params.res, d.table, c.params.id, f, c.ip); return { ok: true };
});
add("DELETE", "/api/admin/:res/:id", "Delete a record (fails if referenced; disable it instead)", async (c) => {
  const d = resOf(c); const u = c.user!; const b = d.branchCol ? branchScope(u) : null;
  try { const n = await getDb().run(`DELETE FROM ${d.table} WHERE id=? ${b ? `AND ${d.branchCol}=?` : ""}`, [c.params.id, ...(b ? [b] : [])]); if (!n) throw notFound(); }
  catch (e: any) { if (e instanceof HttpError) throw e; throw new HttpError(409, "This record is in use. Disable it instead of deleting."); }
  await audit(u.id, "delete_" + c.params.res, d.table, c.params.id, null, c.ip); return { ok: true };
});
add("GET", "/api/staff/users", "Staff and customer accounts (owner)", async (c) => { need(c.user, "owner"); return { users: await getDb().query("SELECT id,email,name,phone,role,branch_id,active,created_at FROM users ORDER BY role,email") }; });
add("POST", "/api/staff/users", "Create a staff account (owner)", async (c) => {
  const u = need(c.user, "owner");
  const b = z.object({ email: z.string().email(), name: z.string().min(1), role: z.enum(["owner", "manager", "cashier", "kitchen", "delivery", "customer"]), branch_id: z.string().nullable().optional(), password: z.string() }).parse(c.body);
  const err = validatePassword(b.password); if (err) throw bad(err);
  if (b.role !== "owner" && b.role !== "customer" && !b.branch_id) throw bad("Staff accounts need a branch");
  const id = uid(); try { await getDb().run("INSERT INTO users (id,email,name,password_hash,role,branch_id,created_at) VALUES (?,?,?,?,?,?,?)", [id, b.email.toLowerCase(), b.name, hashPassword(b.password), b.role, b.branch_id ?? null, now()]); } catch { throw new HttpError(409, "Email already in use"); }
  await audit(u.id, "create_user", "user", id, { role: b.role }, c.ip); return { id };
});
add("PUT", "/api/staff/users/:id", "Change role/branch/active (owner)", async (c) => {
  const u = need(c.user, "owner"); const b = z.object({ role: z.enum(["owner", "manager", "cashier", "kitchen", "delivery", "customer"]).optional(), branch_id: z.string().nullable().optional(), active: z.boolean().optional() }).parse(c.body);
  if (c.params.id === u.id && (b.active === false || (b.role && b.role !== "owner"))) throw bad("You cannot demote or disable your own account");
  const sets: string[] = []; const p: any[] = []; for (const [k, v] of Object.entries(b)) { sets.push(k + "=?"); p.push(typeof v === "boolean" ? (v ? 1 : 0) : v); }
  if (!sets.length) throw bad("Nothing to update"); await getDb().run(`UPDATE users SET ${sets.join(",")} WHERE id=?`, [...p, c.params.id]);
  if (b.active === false) await getDb().run("DELETE FROM sessions WHERE user_id=?", [c.params.id]);
  await audit(u.id, "update_user", "user", c.params.id, b, c.ip); return { ok: true };
});

// ---------- uploads (local only) ----------
const uploadDir = () => path.resolve(process.env.UPLOAD_DIR || "./uploads");
add("POST", "/api/staff/upload", "Upload a product image (local storage; disabled on the hosted demo)", async (c) => {
  const u = need(c.user, ...MGMT);
  if (process.env.VERCEL) throw new HttpError(501, "Uploads are disabled on the hosted demo (no persistent disk). Paste an image URL instead, or run RESTORA locally.");
  const form = await c.req.formData(); const f = form.get("file"); if (!(f instanceof File)) throw bad("No file");
  if (f.size > 3_000_000) throw bad("Image must be under 3 MB");
  const ext = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg" } as any)[f.type]; if (!ext) throw bad("Only PNG, JPEG, WebP or SVG");
  fs.mkdirSync(uploadDir(), { recursive: true }); const name = `${newToken(10)}.${ext}`;
  fs.writeFileSync(path.join(uploadDir(), name), Buffer.from(await f.arrayBuffer())); await audit(u.id, "upload", "file", name, null, c.ip);
  return { url: `/api/files/${name}` };
});
add("GET", "/api/files/:name", "Serve an uploaded file", async (c) => {
  const n = c.params.name; if (!/^[a-f0-9]+\.(png|jpg|webp|svg)$/.test(n)) throw notFound();
  const fp = path.join(uploadDir(), n); if (!fs.existsSync(fp)) throw notFound();
  const type = ({ png: "image/png", jpg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml" } as any)[n.split(".")[1]];
  return new Response(fs.readFileSync(fp), { headers: { "content-type": type, "cache-control": "public, max-age=86400", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" } });
});

// ---------- optional local AI (Ollama) ----------
async function ollamaStatus() {
  const url = process.env.OLLAMA_URL || ""; const model = process.env.OLLAMA_MODEL || "qwen2.5:1.5b";
  if (!url || process.env.VERCEL) return { available: false, reason: "No local model server configured (set OLLAMA_URL). AI helpers are off.", model };
  try { const r = await fetch(url + "/api/tags", { signal: AbortSignal.timeout(2000) }); const j: any = await r.json(); const has = (j.models || []).some((m: any) => m.name === model || m.name.startsWith(model)); return { available: has, reason: has ? "ready" : `Ollama is running but model ${model} is not installed. Run: ollama pull ${model}`, model }; }
  catch { return { available: false, reason: "Ollama is not reachable at " + url, model }; }
}
add("GET", "/api/ai/status", "Local AI availability", async () => ollamaStatus());
add("POST", "/api/staff/ai/describe", "Draft a menu description with a local model (staff reviews before saving)", async (c) => {
  need(c.user, ...MGMT); const st = await ollamaStatus(); if (!st.available) throw new HttpError(503, st.reason);
  const b = z.object({ name: z.string().max(100), ingredients: z.string().max(400).optional() }).parse(c.body);
  const r = await fetch((process.env.OLLAMA_URL || "") + "/api/generate", { method: "POST", body: JSON.stringify({ model: st.model, stream: false, prompt: `Write a two-sentence appetizing menu description for "${b.name}"${b.ingredients ? ` made with: ${b.ingredients}` : ""}. Do not invent ingredients that were not listed. No quotes.` }), signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new HttpError(502, "Model error"); const j: any = await r.json(); return { draft: String(j.response || "").trim(), note: "AI draft. Review and edit before saving." };
});

add("GET", "/api/health", "Health check", async () => { const r = await getDb().one<Row>("SELECT 1 AS ok"); return { ok: !!r, dialect: getDb().dialect }; });
add("GET", "/api/docs", "This route list", async () => ({ name: "RESTORA API", auth: "HTTP-only cookie session (POST /api/auth/login). Mutations require same-origin requests.", routes: routes.map((r) => ({ method: r.method, path: r.pattern, description: r.doc })) }));

// ---------- dispatcher ----------
export async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url); const method = req.method.toUpperCase();
  const route = routes.find((r) => r.method === method && r.re.test(url.pathname));
  const json = (data: any, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...extra } });
  if (!route) return json({ error: "Not found" }, 404);
  try {
    if (method !== "GET") {
      const origin = req.headers.get("origin");
      if (origin && new URL(origin).host !== (req.headers.get("x-forwarded-host") || req.headers.get("host"))) throw forbidden("Cross-origin request blocked");
    }
    const m = url.pathname.match(route.re)!; const params: Record<string, string> = {};
    route.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
    let raw = ""; let body: any = null;
    if (method !== "GET" && method !== "DELETE" && !(req.headers.get("content-type") || "").startsWith("multipart/")) {
      raw = await req.text();
      if (raw) { try { body = JSON.parse(raw); } catch { throw bad("Invalid JSON"); } }
    }
    const ctx: Ctx = { req, params, query: url.searchParams, body, raw, user: await currentUser(req), ip: (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim() };
    const out = await route.h(ctx);
    const headers: Record<string, string> = ctx.setCookie ? { "set-cookie": ctx.setCookie } : {};
    if (out instanceof Response) { if (ctx.setCookie) out.headers.set("set-cookie", ctx.setCookie); return out; }
    return json(out, 200, headers);
  } catch (e: any) {
    if (e instanceof z.ZodError) return json({ error: "Invalid input", detail: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, 400);
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    if (e?.status === 429) return json({ error: e.message }, 429);
    console.error("API error", method, url.pathname, e);
    return json({ error: "Server error" }, 500);
  }
}
