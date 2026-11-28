import { getDb, Row } from "./db";
import { getSettings } from "./settings";

/** Revenue = orders whose payment is confirmed (paid / partially refunded) minus approved refunds. Profit only when costs are recorded. */
export async function analytics(branchId: string | null, from: string, to: string) {
  const db = getDb(); const s = await getSettings();
  const tzHour = (iso: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: s.timezone, hour: "2-digit", hour12: false }).format(new Date(iso))) % 24;
  const tzDay = (iso: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: s.timezone }).format(new Date(iso));
  const bw = branchId ? " AND o.branch_id=?" : ""; const bp = branchId ? [branchId] : [];
  const orders = await db.query<Row>(`SELECT o.id,o.branch_id,o.user_id,o.phone,o.status,o.payment_status,o.total_cents,o.created_at,b.name AS branch FROM orders o JOIN branches b ON b.id=o.branch_id WHERE o.created_at >= ? AND o.created_at < ?${bw}`, [from, to, ...bp]);
  const paid = orders.filter((o) => ["paid", "partially_refunded", "refunded"].includes(o.payment_status) && o.status !== "cancelled" || (o.payment_status === "paid"));
  const refunds = await db.query<Row>(`SELECT r.amount_cents, r.status, r.order_id, o.created_at FROM refunds r JOIN orders o ON o.id=r.order_id WHERE o.created_at >= ? AND o.created_at < ?${bw}`, [from, to, ...bp]);
  const refunded = refunds.filter((r) => r.status === "refunded");
  const refundOf = (id: string) => refunded.filter((r) => r.order_id === id).reduce((a, r) => a + r.amount_cents, 0);
  const revenueOrders = orders.filter((o) => ["paid", "partially_refunded"].includes(o.payment_status));
  const net = (o: Row) => o.total_cents - refundOf(o.id);
  const sumNet = (a: Row[]) => a.reduce((x, o) => x + net(o), 0);
  const byDay = new Map<string, { revenue: number; orders: number }>();
  const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, orders: 0 }));
  const byBranch = new Map<string, { branch: string; revenue: number; orders: number }>();
  for (const o of orders) if (o.status !== "cancelled") byHour[tzHour(o.created_at)].orders++;
  for (const o of revenueOrders) {
    const d = tzDay(o.created_at); const e = byDay.get(d) || { revenue: 0, orders: 0 }; e.revenue += net(o); e.orders++; byDay.set(d, e);
    const b = byBranch.get(o.branch_id) || { branch: o.branch, revenue: 0, orders: 0 }; b.revenue += net(o); b.orders++; byBranch.set(o.branch_id, b);
  }
  const daily = [...byDay.entries()].sort().map(([date, v]) => ({ date, ...v }));
  const weekly = new Map<string, number>(); const monthly = new Map<string, number>();
  for (const d of daily) {
    const dt = new Date(d.date + "T00:00:00Z"); const day = (dt.getUTCDay() + 6) % 7; dt.setUTCDate(dt.getUTCDate() - day);
    const wk = dt.toISOString().slice(0, 10); weekly.set(wk, (weekly.get(wk) || 0) + d.revenue);
    const mo = d.date.slice(0, 7); monthly.set(mo, (monthly.get(mo) || 0) + d.revenue);
  }
  const items = await db.query<Row>(`SELECT i.product_id,i.name,i.qty,i.unit_price_cents,o.id AS order_id FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.created_at >= ? AND o.created_at < ? AND o.status <> 'cancelled'${bw}`, [from, to, ...bp]);
  const pop = new Map<string, { name: string; qty: number; revenue: number }>();
  for (const i of items) { const e = pop.get(i.product_id) || { name: i.name, qty: 0, revenue: 0 }; e.qty += i.qty; e.revenue += i.qty * i.unit_price_cents; pop.set(i.product_id, e); }
  // customer retention: customers (account or phone) with 2+ non-cancelled orders in range
  const cust = new Map<string, number>();
  for (const o of orders) if (o.status !== "cancelled") { const k = o.user_id || o.phone; cust.set(k, (cust.get(k) || 0) + 1); }
  const customers = cust.size; const repeat = [...cust.values()].filter((n) => n > 1).length;
  // consumption + cost
  const cons = await db.query<Row>(`SELECT i.name, i.unit, SUM(-m.delta) AS used FROM inventory_movements m JOIN ingredients i ON i.id=m.ingredient_id WHERE m.reason IN ('order','order_cancelled') AND m.created_at >= ? AND m.created_at < ?${branchId ? " AND m.branch_id=?" : ""} GROUP BY i.name, i.unit ORDER BY used DESC`, [from, to, ...bp]);
  const cost = await db.query<Row>(`SELECT SUM(-m.delta * COALESCE(i.unit_cost_cents,0)) AS c, SUM(CASE WHEN i.unit_cost_cents IS NULL THEN 1 ELSE 0 END) AS missing, COUNT(*) AS n FROM inventory_movements m JOIN ingredients i ON i.id=m.ingredient_id JOIN orders o ON o.id=m.order_id WHERE m.reason IN ('order','order_cancelled') AND o.payment_status IN ('paid','partially_refunded') AND m.created_at >= ? AND m.created_at < ?${branchId ? " AND m.branch_id=?" : ""}`, [from, to, ...bp]);
  const revenue = sumNet(revenueOrders);
  const costKnown = cost[0] && Number(cost[0].n) > 0 && Number(cost[0].missing) === 0;
  const cancelled = orders.filter((o) => o.status === "cancelled").length;
  return {
    currency: s.currency, from, to,
    revenue_cents: revenue, paid_orders: revenueOrders.length, total_orders: orders.length, cancelled_orders: cancelled,
    avg_order_value_cents: revenueOrders.length ? Math.round(revenue / revenueOrders.length) : 0,
    refunds_cents: refunded.reduce((a, r) => a + r.amount_cents, 0), refund_requests: refunds.length,
    daily, weekly: [...weekly.entries()].sort().map(([week_start, revenue]) => ({ week_start, revenue })), monthly: [...monthly.entries()].sort().map(([month, revenue]) => ({ month, revenue })),
    peak_hours: byHour, by_branch: [...byBranch.values()],
    popular: [...pop.values()].sort((a, b) => b.qty - a.qty).slice(0, 10),
    retention: { customers, repeat_customers: repeat, repeat_rate: customers ? repeat / customers : 0 },
    consumption: cons.map((c) => ({ name: c.name, unit: c.unit, used: Number(c.used) })),
    profit: costKnown ? { available: true, ingredient_cost_cents: Math.round(Number(cost[0].c)), profit_cents: revenue - Math.round(Number(cost[0].c)), note: "Revenue minus recorded ingredient cost only (no wages, rent or other expenses)." }
      : { available: false, note: "Profit is not shown because ingredient costs are not fully recorded. Record unit costs when you log purchases." },
  };
}
