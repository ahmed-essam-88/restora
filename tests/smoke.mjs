// End-to-end smoke test against a running server: node tests/smoke.mjs http://localhost:3000
const base = process.argv[2] || "http://localhost:3000"; let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
class Client { constructor() { this.c = ""; } async req(m, p, b) { const r = await fetch(base + p, { method: m, headers: { "content-type": "application/json", cookie: this.c, origin: base }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; } }
const admin = new Client(), guest = new Client(), pw = "Smoke-Test-Pass-" + Date.now();
const adminEmail = process.env.ADMIN_EMAILS?.split(",")[0] || "smoke-owner@example.com";
let r = await admin.req("POST", "/api/auth/register", { email: adminEmail, name: "Owner", password: pw }); ok(r.s === 200 && r.j.user.role === "owner", "admin email registers as owner");
r = await guest.req("POST", "/api/auth/register", { email: `c${Date.now()}@example.com`, name: "Cust", password: "weak" }); ok(r.s === 400, "weak password rejected");
r = await guest.req("POST", "/api/auth/register", { email: `c${Date.now()}@example.com`, name: "Cust", password: pw }); ok(r.s === 200 && r.j.user.role === "customer", "customer registers");
r = await guest.req("GET", "/api/staff/orders"); ok(r.s === 403, "customer cannot open staff API");
r = await new Client().req("GET", "/api/staff/orders"); ok(r.s === 401, "anonymous gets 401");
r = await guest.req("POST", "/api/auth/login", { email: "x@y.com", password: "nope" }); ok(r.s === 401, "bad login rejected");
const menu = (await guest.req("GET", "/api/menu")).j; ok(menu.products.length >= 10, "menu loads");
const branch = (await guest.req("GET", "/api/branches")).j.branches[0];
const burger = menu.products.find((p) => p.name === "Beef Burger");
r = await guest.req("POST", "/api/orders", { branch_id: branch.id, type: "delivery", customer_name: "Cust", phone: "01000000000", address: "1 Test", payment_method: "cod", items: [{ product_id: burger.id, qty: 2, option_ids: [] }] }); ok(r.s === 200 && r.j.status === "confirmed", "COD order placed + confirmed");
const tok = r.j.tracking_token, id = r.j.id;
r = await guest.req("GET", `/api/orders/track/${tok}`); ok(r.j.order.total_cents === r.j.order.subtotal_cents + r.j.order.tax_cents + r.j.order.delivery_fee_cents, "totals add up");
r = await admin.req("GET", "/api/staff/kitchen"); ok(r.j.orders.some((o) => o.id === id), "order shows on kitchen display");
for (const s of ["preparing", "ready", "out_for_delivery", "completed"]) { r = await admin.req("POST", `/api/staff/orders/${id}/status`, { status: s }); ok(r.s === 200, `status -> ${s}`); }
r = await guest.req("POST", "/api/orders", { branch_id: branch.id, type: "pickup", customer_name: "C", phone: "0100000", payment_method: "online", items: [{ product_id: burger.id, qty: 1, option_ids: [] }] }); ok(r.s === 400 && /not configured/.test(r.j.error), "online payment refused when no gateway configured");
r = await guest.req("POST", "/api/payments/webhook", { order_ref: 1, status: "succeeded", provider_ref: "x", amount_cents: 1 }); ok(r.s === 401, "unsigned webhook rejected");
r = await guest.req("POST", "/api/orders", { branch_id: branch.id, type: "pickup", customer_name: "C", phone: "0100000", payment_method: "bank_transfer", items: [{ product_id: burger.id, qty: 1, option_ids: [] }] }); ok(r.j.status === "awaiting_payment", "bank transfer waits for verification");
r = await guest.req("POST", `/api/orders/track/${r.j.tracking_token}/cancel`, {}); ok(r.s === 200, "customer cancels before preparation");
const date = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
r = await guest.req("GET", `/api/availability?branch=${branch.id}&date=${date}&party=2`); ok(r.j.slots.some((s) => s.available), "availability lists free slots");
r = await guest.req("POST", "/api/reservations", { branch_id: branch.id, date, time: "20:00", party_size: 2, name: "Cust", phone: "01099999999" }); ok(r.s === 200 && r.j.code, "reservation created");
r = await admin.req("GET", "/api/staff/analytics?days=1"); ok(r.s === 200 && r.j.revenue_cents > 0, "analytics shows revenue");
r = await admin.req("GET", "/api/staff/inventory"); ok(r.j.stock.length > 0, "inventory loads");
const t = (await admin.req("GET", "/api/staff/tables")).j.tables[0]; const q = await fetch(`${base}/api/staff/tables/${t.id}/qr`, { headers: { cookie: admin.c } }); ok((await q.text()).startsWith("<svg"), "table QR is generated");
r = await guest.req("GET", `/api/tables/by-token/${t.qr_token}`); ok(r.s === 200, "QR token resolves to table");
r = await guest.req("POST", "/api/orders", { branch_id: t.branch_id, type: "dine_in", table_token: t.qr_token, customer_name: "Table", phone: "0100000", payment_method: "cash", items: [{ product_id: burger.id, qty: 1, option_ids: [] }] }); ok(r.s === 200, "QR table order placed");
r = await guest.req("POST", "/api/auth/login", { email: "x", password: "y" }, { origin: "https://evil.example" }); 
const cross = await fetch(base + "/api/auth/logout", { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" }, body: "{}" }); ok(cross.status === 403, "cross-origin mutation blocked");
for (const p of ["/", "/menu", "/login", "/staff", "/reservations", "/offers", "/branches"]) { const x = await fetch(base + p); ok(x.status === 200, `page ${p} renders`); }
console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED"); process.exit(fails ? 1 : 0);
