import { z } from "zod";
import { getDb, Tx, uid, now, Row } from "./db";
import { bad, notFound, forbidden, localNow } from "./util";
import { getSettings } from "./settings";
import { deductStockForOrder, restoreStockForOrder } from "./inventory";
import { gatewayConfig, checkoutRedirect } from "./payments";
import { newToken, SessionUser } from "./auth";

export const OrderInput = z.object({
  branch_id: z.string().min(1),
  type: z.enum(["delivery", "pickup", "dine_in"]),
  table_token: z.string().optional(),
  customer_name: z.string().min(1).max(100),
  phone: z.string().min(6).max(30),
  email: z.string().email().max(200).optional().or(z.literal("")),
  address: z.string().max(300).optional(),
  notes: z.string().max(500).optional(),
  coupon_code: z.string().max(40).optional(),
  payment_method: z.enum(["cod", "cash", "bank_transfer", "online"]),
  items: z.array(z.object({
    product_id: z.string(), qty: z.number().int().min(1).max(50),
    option_ids: z.array(z.string()).max(30).default([]), notes: z.string().max(200).optional(),
  })).min(1).max(60),
});
export type OrderInputT = z.infer<typeof OrderInput>;

export async function priceItems(t: Pick<Tx, "query" | "one">, items: OrderInputT["items"]) {
  const lines: { product_id: string; name: string; unit: number; qty: number; options: { id: string; group: string; name: string; price: number }[]; notes?: string }[] = [];
  for (const it of items) {
    const p = await t.one<Row>("SELECT id,name,price_cents,available FROM products WHERE id=?", [it.product_id]);
    if (!p) throw bad(`Unknown product`);
    if (!p.available) throw bad(`${p.name} is currently unavailable`);
    const opts = await t.query<Row>("SELECT id,group_name,name,price_cents,single_choice,required FROM product_options WHERE product_id=?", [p.id]);
    const picked = it.option_ids.map((id) => { const o = opts.find((x) => x.id === id); if (!o) throw bad(`Invalid option for ${p.name}`); return o; });
    const groups = new Map<string, Row[]>();
    for (const o of opts) groups.set(o.group_name, [...(groups.get(o.group_name) || []), o]);
    for (const [g, list] of groups) {
      const n = picked.filter((x) => x.group_name === g).length;
      if (list[0].single_choice && n > 1) throw bad(`Choose only one ${g} for ${p.name}`);
      if (list.some((x) => x.required) && n < 1) throw bad(`Choose a ${g} for ${p.name}`);
    }
    const unit = p.price_cents + picked.reduce((s, o) => s + o.price_cents, 0);
    lines.push({ product_id: p.id, name: p.name, unit, qty: it.qty, notes: it.notes, options: picked.map((o) => ({ id: o.id, group: o.group_name, name: o.name, price: o.price_cents })) });
  }
  return lines;
}

export async function applyCoupon(t: Pick<Tx, "one">, code: string | undefined, subtotal: number, tz: string) {
  if (!code) return { discount: 0, code: null as string | null };
  const c = await t.one<Row>("SELECT * FROM coupons WHERE upper(code)=upper(?)", [code.trim()]);
  const today = localNow(tz).slice(0, 10);
  if (!c || !c.active) throw bad("Coupon code is not valid");
  if (c.starts_on && today < c.starts_on) throw bad("Coupon is not active yet");
  if (c.ends_on && today > c.ends_on) throw bad("Coupon has expired");
  if (c.max_uses != null && c.used_count >= c.max_uses) throw bad("Coupon has reached its usage limit");
  if (subtotal < c.min_order_cents) throw bad(`Coupon needs a minimum order of ${(c.min_order_cents / 100).toFixed(2)}`);
  const discount = c.kind === "percent" ? Math.round((subtotal * Math.min(c.value, 100)) / 100) : Math.min(c.value, subtotal);
  return { discount, code: c.code as string };
}

export async function quote(t: Pick<Tx, "query" | "one">, input: OrderInputT) {
  const s = await getSettings(t);
  const branch = await t.one<Row>("SELECT * FROM branches WHERE id=? AND active=1", [input.branch_id]);
  if (!branch) throw bad("Unknown branch");
  if (input.type === "delivery" && !branch.delivery_enabled) throw bad("This branch does not deliver");
  if (input.type === "pickup" && !branch.pickup_enabled) throw bad("This branch does not offer pickup");
  const lines = await priceItems(t, input.items);
  const subtotal = lines.reduce((a, l) => a + l.unit * l.qty, 0);
  const { discount, code } = await applyCoupon(t, input.coupon_code, subtotal, s.timezone);
  const taxable = subtotal - discount;
  const tax = Math.round((taxable * Number(s.tax_rate_bp)) / 10000);
  const fee = input.type === "delivery" ? branch.delivery_fee_cents : 0;
  if (input.type === "delivery" && subtotal < branch.min_order_cents) throw bad(`Minimum delivery order is ${(branch.min_order_cents / 100).toFixed(2)} ${s.currency}`);
  if (input.type === "delivery" && !input.address?.trim()) throw bad("Delivery address is required");
  return { lines, subtotal_cents: subtotal, discount_cents: discount, tax_cents: tax, delivery_fee_cents: fee, total_cents: taxable + tax + fee, coupon_code: code, currency: s.currency, settings: s };
}

export async function placeOrder(input: OrderInputT, user: SessionUser | null, source: "web" | "qr" | "pos" = "web") {
  const db = getDb();
  return db.tx(async (t) => {
    const q = await quote(t, input);
    const s = q.settings;
    const m = input.payment_method;
    if (m === "cod" && (input.type !== "delivery" || s.cod_enabled !== "1")) throw bad("Cash on delivery is only for delivery orders");
    if (m === "cash" && (input.type === "delivery" || s.cash_enabled !== "1")) throw bad("Pay-at-counter is only for pickup and table orders");
    if (m === "bank_transfer" && s.bank_transfer_enabled !== "1") throw bad("Bank transfer is not enabled");
    if (m === "online" && !gatewayConfig().enabled) throw bad("Online card payment is not configured by this restaurant");
    let tableId: string | null = null;
    if (input.type === "dine_in") {
      const tb = await t.one<Row>("SELECT id, branch_id FROM tables_ WHERE qr_token=? AND active=1", [input.table_token || ""]);
      if (!tb || tb.branch_id !== input.branch_id) throw bad("Table not found. Scan the QR code on your table again.");
      tableId = tb.id;
    }
    await t.run("UPDATE order_counter SET n = n + 1 WHERE id=1");
    const number = (await t.one<{ n: number }>("SELECT n FROM order_counter WHERE id=1"))!.n;
    const id = uid(); const token = newToken(12); const ts = now();
    const instant = m === "cod" || m === "cash";
    await t.run(`INSERT INTO orders (id,number,branch_id,user_id,customer_name,phone,email,type,table_id,address,notes,status,subtotal_cents,discount_cents,tax_cents,delivery_fee_cents,total_cents,coupon_code,payment_method,payment_status,source,tracking_token,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, number, input.branch_id, user?.id ?? null, input.customer_name, input.phone, input.email || null, input.type, tableId, input.address ?? null, input.notes ?? null,
        "awaiting_payment", q.subtotal_cents, q.discount_cents, q.tax_cents, q.delivery_fee_cents, q.total_cents, q.coupon_code, m, "unpaid", source, token, ts, ts]);
    for (const l of q.lines)
      await t.run("INSERT INTO order_items (id,order_id,product_id,name,unit_price_cents,qty,options_json,notes) VALUES (?,?,?,?,?,?,?,?)",
        [uid(), id, l.product_id, l.name, l.unit, l.qty, JSON.stringify(l.options), l.notes ?? null]);
    if (q.coupon_code) await t.run("UPDATE coupons SET used_count = used_count + 1 WHERE upper(code)=upper(?)", [q.coupon_code]);
    await t.run("INSERT INTO payments (id,order_id,method,status,amount_cents,provider,owner_account,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
      [uid(), id, m, "pending", q.total_cents, m === "online" ? gatewayConfig().name : null, s.owner_payment_account, ts, ts]);
    if (instant) await confirmOrder(t, id, user?.id ?? null);
    await notify(t, "order_placed", { email: input.email || null, phone: input.phone, userId: user?.id ?? null }, `Order #${number} received`, `Thanks ${input.customer_name}. Track your order: ${process.env.APP_URL || ""}/order/${token}`, id);
    return { id, number, tracking_token: token, total_cents: q.total_cents, status: instant ? "confirmed" : "awaiting_payment", redirect_url: m === "online" ? checkoutRedirect(number, q.total_cents, token) : null };
  });
}

export async function notify(t: Tx, kind: string, to: { email?: string | null; phone?: string | null; userId?: string | null }, subject: string, body: string, ref?: string) {
  await t.run("INSERT INTO notifications (id,kind,to_user_id,to_email,to_phone,subject,body,status,ref,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    [uid(), kind, to.userId ?? null, to.email ?? null, to.phone ?? null, subject, body, "queued", ref ?? null, now()]);
}

/** Confirm = money/commitment is secured (COD/counter accepted, or payment verified). Deducts stock exactly once. */
export async function confirmOrder(t: Tx, orderId: string, userId: string | null) {
  const o = await t.one<Row>("SELECT * FROM orders WHERE id=?", [orderId]);
  if (!o) throw notFound("Order not found");
  if (o.status !== "awaiting_payment") return;
  const ts = now();
  await t.run("UPDATE orders SET status='confirmed', confirmed_at=?, updated_at=? WHERE id=?", [ts, ts, orderId]);
  if (!o.stock_deducted) await deductStockForOrder(t, orderId, o.branch_id, userId);
}

const FLOW: Record<string, string[]> = {
  awaiting_payment: ["cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["out_for_delivery", "completed", "cancelled"],
  out_for_delivery: ["completed", "cancelled"],
};

export async function setStatus(orderId: string, to: string, user: SessionUser, reason?: string) {
  return getDb().tx(async (t) => {
    const o = await t.one<Row>("SELECT * FROM orders WHERE id=?", [orderId]);
    if (!o) throw notFound("Order not found");
    if (user.role !== "owner" && user.branch_id !== o.branch_id) throw forbidden("Order belongs to another branch");
    const role = user.role;
    const kitchenOnly = ["preparing", "ready"];
    if (role === "kitchen" && !kitchenOnly.includes(to)) throw forbidden("Kitchen staff can only start preparing and mark ready");
    if (role === "delivery" && !["out_for_delivery", "completed"].includes(to)) throw forbidden("Delivery staff can only dispatch and complete deliveries");
    if (!(FLOW[o.status] || []).includes(to)) throw bad(`Cannot move an order from ${o.status} to ${to}`);
    if (to === "out_for_delivery" && o.type !== "delivery") throw bad("Only delivery orders can be dispatched");
    if (to === "completed" && o.type === "delivery" && o.status === "ready") throw bad("Dispatch the delivery before completing it");
    if (to === "cancelled") return cancelInTx(t, o, user.id, reason || "Cancelled by staff");
    const ts = now();
    const col = to === "preparing" ? ", preparing_at=?" : to === "ready" ? ", ready_at=?" : to === "completed" ? ", completed_at=?" : "";
    await t.run(`UPDATE orders SET status=?, updated_at=?${col}${to === "out_for_delivery" ? ", driver_id=?" : ""} WHERE id=?`,
      [to, ts, ...(col ? [ts] : []), ...(to === "out_for_delivery" ? [user.id] : []), orderId]);
    if (to === "completed" && (o.payment_method === "cod" || o.payment_method === "cash") && o.payment_status !== "paid") {
      await t.run("UPDATE orders SET payment_status='paid' WHERE id=?", [orderId]);
      await t.run("UPDATE payments SET status='paid', verified_by=?, updated_at=? WHERE order_id=?", [user.id, ts, orderId]);
    }
    await notify(t, "order_status", { email: o.email, phone: o.phone, userId: o.user_id }, `Order #${o.number} is ${to.replace(/_/g, " ")}`, `Status: ${to}`, orderId);
    return { id: orderId, status: to };
  });
}

async function cancelInTx(t: Tx, o: Row, userId: string | null, reason: string) {
  const ts = now();
  await t.run("UPDATE orders SET status='cancelled', cancel_reason=?, updated_at=? WHERE id=?", [reason, ts, o.id]);
  if (o.stock_deducted) await restoreStockForOrder(t, o.id, o.branch_id, userId);
  if (o.payment_status === "paid") {
    const p = await t.one<Row>("SELECT id FROM payments WHERE order_id=? ORDER BY created_at DESC", [o.id]);
    await t.run("INSERT INTO refunds (id,order_id,payment_id,amount_cents,status,reason,requested_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
      [uid(), o.id, p?.id ?? null, o.total_cents, "requested", reason, userId, ts, ts]);
  } else {
    await t.run("UPDATE payments SET status='cancelled', updated_at=? WHERE order_id=? AND status='pending'", [ts, o.id]);
  }
  await notify(t, "order_cancelled", { email: o.email, phone: o.phone, userId: o.user_id }, `Order #${o.number} cancelled`, reason, o.id);
  return { id: o.id, status: "cancelled" };
}

/** Customer cancellation: allowed only before the kitchen starts preparing. Identified by tracking token or owning account. */
export async function customerCancel(tokenOrId: string, user: SessionUser | null, reason?: string) {
  return getDb().tx(async (t) => {
    const o = await t.one<Row>("SELECT * FROM orders WHERE tracking_token=? OR id=?", [tokenOrId, tokenOrId]);
    if (!o) throw notFound("Order not found");
    if (o.tracking_token !== tokenOrId && o.user_id !== user?.id) throw forbidden();
    if (!["awaiting_payment", "confirmed"].includes(o.status)) throw bad("The kitchen has already started this order, so it can no longer be cancelled online. Please call the branch.");
    return cancelInTx(t, o, user?.id ?? null, reason || "Cancelled by customer");
  });
}

export async function submitTransferReference(token: string, ref: string) {
  if (!ref || ref.length < 3 || ref.length > 100) throw bad("Enter your bank transfer reference");
  const db = getDb();
  const o = await db.one<Row>("SELECT id,payment_method,status FROM orders WHERE tracking_token=?", [token]);
  if (!o) throw notFound("Order not found");
  if (o.payment_method !== "bank_transfer" || o.status !== "awaiting_payment") throw bad("This order is not waiting for a bank transfer");
  await db.run("UPDATE payments SET submitted_reference=?, updated_at=? WHERE order_id=? AND method='bank_transfer'", [ref, now(), o.id]);
  return { ok: true };
}

/** Manual verification (bank transfer / online) by cashier, manager or owner. */
export async function verifyPayment(orderId: string, user: SessionUser, approve: boolean) {
  return getDb().tx(async (t) => {
    const o = await t.one<Row>("SELECT * FROM orders WHERE id=?", [orderId]);
    if (!o) throw notFound("Order not found");
    if (user.role !== "owner" && user.branch_id !== o.branch_id) throw forbidden();
    if (o.status !== "awaiting_payment") throw bad("Order is not awaiting payment");
    if (o.payment_method === "cod" || o.payment_method === "cash") throw bad("This order is paid on delivery/at the counter");
    const ts = now();
    if (!approve) return cancelInTx(t, o, user.id, "Payment could not be verified");
    await t.run("UPDATE orders SET payment_status='paid', updated_at=? WHERE id=?", [ts, orderId]);
    await t.run("UPDATE payments SET status='paid', verified_by=?, updated_at=? WHERE order_id=?", [user.id, ts, orderId]);
    await confirmOrder(t, orderId, user.id);
    return { id: orderId, status: "confirmed" };
  });
}

/** Called only after a verified webhook signature. */
export async function applyGatewayEvent(ev: { order_ref: number; status: string; provider_ref: string; amount_cents: number }) {
  return getDb().tx(async (t) => {
    const o = await t.one<Row>("SELECT * FROM orders WHERE number=? AND payment_method='online'", [ev.order_ref]);
    if (!o) throw notFound("Unknown order");
    if (o.payment_status === "paid") return { ok: true, duplicate: true };
    const ts = now();
    if (ev.status !== "succeeded") {
      await t.run("UPDATE payments SET status='failed', provider_ref=?, updated_at=? WHERE order_id=?", [ev.provider_ref, ts, o.id]);
      return { ok: true, status: "failed" };
    }
    if (ev.amount_cents !== o.total_cents) throw bad("Amount mismatch; payment not applied");
    await t.run("UPDATE orders SET payment_status='paid', updated_at=? WHERE id=?", [ts, o.id]);
    await t.run("UPDATE payments SET status='paid', provider_ref=?, updated_at=? WHERE order_id=?", [ev.provider_ref, ts, o.id]);
    await confirmOrder(t, o.id, null);
    return { ok: true, status: "paid" };
  });
}

export async function decideRefund(refundId: string, user: SessionUser, approve: boolean) {
  return getDb().tx(async (t) => {
    const r = await t.one<Row>("SELECT r.*, o.branch_id FROM refunds r JOIN orders o ON o.id=r.order_id WHERE r.id=?", [refundId]);
    if (!r) throw notFound();
    if (user.role !== "owner" && user.branch_id !== r.branch_id) throw forbidden();
    if (r.status !== "requested") throw bad("Refund already decided");
    const ts = now();
    await t.run("UPDATE refunds SET status=?, decided_by=?, updated_at=? WHERE id=?", [approve ? "refunded" : "rejected", user.id, ts, refundId]);
    if (approve) {
      await t.run("UPDATE orders SET payment_status=? WHERE id=?", [r.amount_cents >= (await t.one<Row>("SELECT total_cents FROM orders WHERE id=?", [r.order_id]))!.total_cents ? "refunded" : "partially_refunded", r.order_id]);
      await t.run("UPDATE payments SET status='refunded', updated_at=? WHERE id=?", [ts, r.payment_id]);
    }
    return { id: refundId, status: approve ? "refunded" : "rejected", note: approve ? "Refund recorded. Hand the money back through the same channel you received it (cash, bank transfer, or your gateway dashboard); RESTORA does not move money by itself." : undefined };
  });
}

export async function requestRefund(orderId: string, user: SessionUser, amountCents: number, reason: string) {
  return getDb().tx(async (t) => {
    const o = await t.one<Row>("SELECT * FROM orders WHERE id=?", [orderId]);
    if (!o) throw notFound();
    if (user.role !== "owner" && user.branch_id !== o.branch_id) throw forbidden();
    if (o.payment_status !== "paid" && o.payment_status !== "partially_refunded") throw bad("Only paid orders can be refunded");
    if (amountCents < 1 || amountCents > o.total_cents) throw bad("Invalid refund amount");
    const p = await t.one<Row>("SELECT id FROM payments WHERE order_id=? ORDER BY created_at DESC", [orderId]);
    const id = uid(); const ts = now();
    await t.run("INSERT INTO refunds (id,order_id,payment_id,amount_cents,status,reason,requested_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)", [id, orderId, p?.id ?? null, amountCents, "requested", reason, user.id, ts, ts]);
    return { id };
  });
}

export async function orderDetail(where: string, param: string): Promise<Row | null> {
  const db = getDb();
  const o = await db.one<Row>(`SELECT o.*, b.name AS branch_name, tb.label AS table_label FROM orders o JOIN branches b ON b.id=o.branch_id LEFT JOIN tables_ tb ON tb.id=o.table_id WHERE ${where}`, [param]);
  if (!o) return null;
  const items = (await db.query<Row>("SELECT * FROM order_items WHERE order_id=?", [o.id])).map((i) => ({ ...i, options: i.options_json ? JSON.parse(i.options_json) : [] }));
  const payment = await db.one<Row>("SELECT method,status,amount_cents,submitted_reference,provider_ref FROM payments WHERE order_id=? ORDER BY created_at DESC", [o.id]);
  const refunds = await db.query<Row>("SELECT id,amount_cents,status,reason,created_at FROM refunds WHERE order_id=?", [o.id]);
  return { ...o, items, payment, refunds };
}
