import { Tx, uid, now } from "./db";

/** Deduct recipe ingredients for an order. Runs inside the order transaction. Stock may go negative (sale is never blocked); negative/low stock shows in alerts. */
export async function deductStockForOrder(t: Tx, orderId: string, branchId: string, userId: string | null) {
  const items = await t.query<{ product_id: string; qty: number }>("SELECT product_id, qty FROM order_items WHERE order_id=?", [orderId]);
  for (const it of items) {
    const recipe = await t.query<{ ingredient_id: string; qty: number }>("SELECT ingredient_id, qty FROM recipes WHERE product_id=?", [it.product_id]);
    for (const r of recipe) {
      const used = r.qty * it.qty;
      await ensureStockRow(t, branchId, r.ingredient_id);
      await t.run("UPDATE stock_levels SET qty = qty - ? WHERE branch_id=? AND ingredient_id=?", [used, branchId, r.ingredient_id]);
      await t.run("INSERT INTO inventory_movements (id,branch_id,ingredient_id,delta,reason,order_id,user_id,created_at) VALUES (?,?,?,?,?,?,?,?)",
        [uid(), branchId, r.ingredient_id, -used, "order", orderId, userId, now()]);
    }
  }
  await t.run("UPDATE orders SET stock_deducted=1 WHERE id=?", [orderId]);
}
export async function restoreStockForOrder(t: Tx, orderId: string, branchId: string, userId: string | null) {
  const moves = await t.query<{ ingredient_id: string; delta: number }>("SELECT ingredient_id, delta FROM inventory_movements WHERE order_id=? AND reason='order'", [orderId]);
  for (const m of moves) {
    await t.run("UPDATE stock_levels SET qty = qty - ? WHERE branch_id=? AND ingredient_id=?", [m.delta, branchId, m.ingredient_id]);
    await t.run("INSERT INTO inventory_movements (id,branch_id,ingredient_id,delta,reason,order_id,user_id,created_at) VALUES (?,?,?,?,?,?,?,?)",
      [uid(), branchId, m.ingredient_id, -m.delta, "order_cancelled", orderId, userId, now()]);
  }
  await t.run("UPDATE orders SET stock_deducted=0 WHERE id=?", [orderId]);
}
export async function ensureStockRow(t: Tx, branchId: string, ingredientId: string) {
  const r = await t.one("SELECT 1 AS x FROM stock_levels WHERE branch_id=? AND ingredient_id=?", [branchId, ingredientId]);
  if (!r) await t.run("INSERT INTO stock_levels (branch_id, ingredient_id, qty) VALUES (?,?,0)", [branchId, ingredientId]);
}
export async function adjustStock(t: Tx, p: { branchId: string; ingredientId: string; delta: number; reason: "purchase" | "adjustment" | "waste"; userId: string | null; supplierId?: string | null; unitCostCents?: number | null; expiresOn?: string | null; note?: string | null }) {
  await ensureStockRow(t, p.branchId, p.ingredientId);
  await t.run("UPDATE stock_levels SET qty = qty + ? WHERE branch_id=? AND ingredient_id=?", [p.delta, p.branchId, p.ingredientId]);
  if (p.expiresOn) await t.run("UPDATE stock_levels SET expires_on=? WHERE branch_id=? AND ingredient_id=?", [p.expiresOn, p.branchId, p.ingredientId]);
  if (p.reason === "purchase" && p.unitCostCents != null) await t.run("UPDATE ingredients SET unit_cost_cents=? WHERE id=?", [p.unitCostCents, p.ingredientId]);
  await t.run("INSERT INTO inventory_movements (id,branch_id,ingredient_id,delta,reason,supplier_id,unit_cost_cents,expires_on,note,user_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    [uid(), p.branchId, p.ingredientId, p.delta, p.reason, p.supplierId ?? null, p.unitCostCents ?? null, p.expiresOn ?? null, p.note ?? null, p.userId, now()]);
}
export async function stockReport(db: Pick<Tx, "query">, branchId: string | null, today: string) {
  const rows = await db.query<any>(
    `SELECT s.branch_id, b.name AS branch, i.id AS ingredient_id, i.name, i.unit, i.low_stock_threshold, i.unit_cost_cents, s.qty, s.expires_on
     FROM stock_levels s JOIN ingredients i ON i.id=s.ingredient_id JOIN branches b ON b.id=s.branch_id
     ${branchId ? "WHERE s.branch_id=?" : ""} ORDER BY b.name, i.name`, branchId ? [branchId] : []);
  return rows.map((r) => ({
    ...r,
    low: r.qty <= r.low_stock_threshold,
    expired: !!r.expires_on && r.expires_on < today,
    expiring_soon: !!r.expires_on && r.expires_on >= today && r.expires_on <= addDays(today, 7),
    value_cents: r.unit_cost_cents != null ? Math.round(Math.max(0, r.qty) * r.unit_cost_cents) : null,
  }));
}
function addDays(d: string, n: number) { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
