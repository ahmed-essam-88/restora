import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { openDb, setDb, migrate, getDb, DB, Row } from "../lib/db";
import { seedDemo } from "../lib/seed";
import * as O from "../lib/orders";
import * as R from "../lib/reservations";
import { analytics } from "../lib/analytics";
import { signHmac, SessionUser } from "../lib/auth";
import { verifyWebhook } from "../lib/payments";

const backends: [string, string | undefined][] = [["sqlite", undefined], ["postgres (PGlite)", "pglite:memory"]];

for (const [label, url] of backends) describe(`core workflows on ${label}`, () => {
  let db: DB; let branch: string; let pizza: string; let burger: string; let manager: SessionUser; let kitchen: SessionUser; let other: SessionUser;
  before(async () => {
    db = openDb(url); setDb(db); await migrate(db);
    const s: any = await seedDemo(db, { staff: false }); branch = s.branchIds[0]; pizza = s.productIds["Margherita Pizza"]; burger = s.productIds["Beef Burger"];
    manager = { id: "m1", email: "m@x", name: "M", phone: null, role: "manager", branch_id: branch };
    kitchen = { ...manager, id: "k1", role: "kitchen" };
    other = { ...manager, id: "m2", branch_id: s.branchIds[1] };
    await db.run("INSERT INTO users (id,email,name,password_hash,role,branch_id,created_at) VALUES ('m1','m@x','M','x','manager',?,'t')", [branch]);
    await db.run("INSERT INTO users (id,email,name,password_hash,role,branch_id,created_at) VALUES ('k1','k@x','K','x','kitchen',?,'t')", [branch]);
  });
  after(async () => { await db.close(); });
  const base = (over: any = {}) => ({ branch_id: branch, type: "delivery" as const, customer_name: "Test", phone: "01000000000", address: "1 Test St", payment_method: "cod" as const, items: [] as any[], ...over });
  const stock = async (name: string) => Number((await db.one<Row>("SELECT s.qty FROM stock_levels s JOIN ingredients i ON i.id=s.ingredient_id WHERE s.branch_id=? AND i.name=?", [branch, name]))!.qty);
  const pizzaOpts = async () => (await db.query<Row>("SELECT id,name FROM product_options WHERE product_id=?", [pizza]));

  test("quote: server prices items, tax, delivery fee and coupon (client prices are ignored)", async () => {
    const regular = (await pizzaOpts()).find((o) => o.name === "Regular")!;
    const q = await O.quote(db, O.OrderInput.parse(base({ coupon_code: "welcome10", items: [{ product_id: pizza, qty: 2, option_ids: [regular.id] }] })));
    assert.equal(q.subtotal_cents, 33000); assert.equal(q.discount_cents, 3300);
    assert.equal(q.tax_cents, Math.round(29700 * 0.14)); assert.equal(q.total_cents, 29700 + q.tax_cents + 3500);
  });
  test("required option and single-choice rules are enforced", async () => {
    await assert.rejects(O.quote(db, O.OrderInput.parse(base({ items: [{ product_id: pizza, qty: 1, option_ids: [] }] }))), /Choose a Size/);
  });
  test("COD order is confirmed at once and deducts recipe stock exactly once", async () => {
    const regular = (await pizzaOpts()).find((o) => o.name === "Regular")!;
    const before = await stock("Flour");
    const r = await O.placeOrder(O.OrderInput.parse(base({ items: [{ product_id: pizza, qty: 2, option_ids: [regular.id] }] })), null);
    assert.equal(r.status, "confirmed"); assert.equal(await stock("Flour"), before - 0.5);
    await O.confirmOrder(db as any, r.id, null); assert.equal(await stock("Flour"), before - 0.5);
  });
  test("bank transfer waits for manual verification; only then confirmed, paid and stock deducted", async () => {
    const before = await stock("Beef (minced)");
    const r = await O.placeOrder(O.OrderInput.parse(base({ payment_method: "bank_transfer", items: [{ product_id: burger, qty: 1, option_ids: [] }] })), null);
    assert.equal(r.status, "awaiting_payment"); assert.equal(await stock("Beef (minced)"), before);
    await O.submitTransferReference(r.tracking_token, "TRX-12345");
    await assert.rejects(O.verifyPayment(r.id, other, true), /Forbidden|another|403|Forbidden/i);
    await O.verifyPayment(r.id, manager, true);
    const o = (await O.orderDetail("o.id=?", r.id))!; assert.equal(o.status, "confirmed"); assert.equal(o.payment_status, "paid");
    assert.equal(await stock("Beef (minced)"), before - 0.2);
  });
  test("online payment is rejected when no gateway is configured, and webhooks need a valid signature", async () => {
    await assert.rejects(O.placeOrder(O.OrderInput.parse(base({ payment_method: "online", items: [{ product_id: burger, qty: 1, option_ids: [] }] })), null), /not configured/);
    process.env.PAYMENT_GATEWAY = "test"; process.env.PAYMENT_WEBHOOK_SECRET = "s3cret"; process.env.PAYMENT_CHECKOUT_URL = "https://pay.example/checkout";
    const r = await O.placeOrder(O.OrderInput.parse(base({ payment_method: "online", items: [{ product_id: burger, qty: 1, option_ids: [] }] })), null);
    assert.equal(r.status, "awaiting_payment"); assert.match(r.redirect_url!, /order_ref=/);
    const body = JSON.stringify({ order_ref: r.number, status: "succeeded", provider_ref: "p1", amount_cents: r.total_cents });
    assert.equal(verifyWebhook(body, "bad"), false); assert.equal(verifyWebhook(body, signHmac("s3cret", body)), true);
    await assert.rejects(O.applyGatewayEvent({ order_ref: r.number, status: "succeeded", provider_ref: "p1", amount_cents: 1 }), /mismatch/);
    assert.equal((await O.orderDetail("o.id=?", r.id))!.payment_status, "unpaid");
    await O.applyGatewayEvent({ order_ref: r.number, status: "succeeded", provider_ref: "p1", amount_cents: r.total_cents });
    const o = (await O.orderDetail("o.id=?", r.id))!; assert.equal(o.payment_status, "paid"); assert.equal(o.status, "confirmed");
    delete process.env.PAYMENT_GATEWAY;
  });
  test("kitchen workflow, role limits, and cancellation rules", async () => {
    const r = await O.placeOrder(O.OrderInput.parse(base({ items: [{ product_id: burger, qty: 1, option_ids: [] }] })), null);
    await assert.rejects(O.setStatus(r.id, "completed", kitchen), /Kitchen staff/);
    await O.setStatus(r.id, "preparing", kitchen);
    await assert.rejects(O.customerCancel(r.tracking_token, null), /already started/);
    await O.setStatus(r.id, "ready", kitchen);
    await assert.rejects(O.setStatus(r.id, "completed", manager), /Dispatch/);
    await O.setStatus(r.id, "out_for_delivery", manager); await O.setStatus(r.id, "completed", manager);
    const o = (await O.orderDetail("o.id=?", r.id))!; assert.equal(o.payment_status, "paid");
  });
  test("cancelling a paid, stock-deducted order restores stock and opens a refund request; owner approval records refund", async () => {
    const before = await stock("Beef (minced)");
    const r = await O.placeOrder(O.OrderInput.parse(base({ payment_method: "bank_transfer", items: [{ product_id: burger, qty: 1, option_ids: [] }] })), null);
    await O.verifyPayment(r.id, manager, true); assert.equal(await stock("Beef (minced)"), before - 0.2);
    await O.customerCancel(r.tracking_token, null, "changed my mind");
    assert.equal(await stock("Beef (minced)"), before);
    const refund = (await db.query<Row>("SELECT * FROM refunds WHERE order_id=?", [r.id]))[0]; assert.equal(refund.status, "requested");
    await O.decideRefund(refund.id, manager, true); assert.equal((await O.orderDetail("o.id=?", r.id))!.payment_status, "refunded");
  });
  test("reservations never double-book a table and can be modified/cancelled", async () => {
    const date = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
    const tables = await db.query<Row>("SELECT id FROM tables_ WHERE branch_id=? AND seats>=8", [branch]); assert.equal(tables.length, 1);
    const mk = () => R.createReservation({ branch_id: branch, date, time: "19:00", party_size: 8, name: "A", phone: "01011111111" }, null);
    const a = await mk();
    await assert.rejects(mk(), /No table is free/);
    const [x, y] = await Promise.allSettled([R.createReservation({ branch_id: branch, date, time: "21:00", party_size: 8, name: "B", phone: "01022222222" }, null), R.createReservation({ branch_id: branch, date, time: "21:00", party_size: 8, name: "C", phone: "01033333333" }, null)]);
    assert.equal([x, y].filter((p) => p.status === "fulfilled").length, 1);
    const av = await R.availability(branch, date, 8); assert.equal(av.slots.find((s) => s.time === "19:00")!.available, false);
    await assert.rejects(R.modifyReservation(a.code, null, "09999999", { time: "20:00" }), /phone number/);
    await R.modifyReservation(a.code, null, "01011111111", { time: "13:00" });
    await R.setReservationStatus(a.code, null, "01011111111", "cancelled");
    await assert.rejects(R.setReservationStatus(a.code, null, "01011111111", "cancelled"), /already closed/);
  });
  test("analytics: revenue counts only paid orders net of refunds; profit hidden unless costs recorded", async () => {
    const a = await analytics(null, "2000-01-01", "2999-01-01");
    assert.ok(a.revenue_cents > 0); assert.ok(a.paid_orders >= 3); assert.ok(a.popular.length > 0); assert.equal(typeof a.profit.available, "boolean");
    assert.ok(a.refunds_cents > 0);
    await db.run("UPDATE ingredients SET unit_cost_cents=NULL WHERE name='Flour'");
    const b = await analytics(null, "2000-01-01", "2999-01-01"); assert.equal(b.profit.available, false);
  });
});
