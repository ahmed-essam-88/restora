import { getDb, Tx } from "./db";
export const DEFAULTS: Record<string, string> = {
  currency: "EGP", tax_rate_bp: "1400", timezone: "Africa/Cairo",
  cod_enabled: "1", cash_enabled: "1", bank_transfer_enabled: "1",
  bank_name: "", bank_account_name: "", bank_account_number: "", payment_instructions: "Transfer the total, then enter your transfer reference on the order page. The restaurant confirms it manually.",
  owner_payment_account: "owner-configured-account",
  reservation_open: "12:00", reservation_close: "23:00", reservation_minutes: "90", reservation_slot_step: "30",
  cancel_window_status: "confirmed", refund_policy: "Orders can be cancelled by the customer until the kitchen starts preparing. Paid orders cancelled this way are refunded in full after owner approval.",
  restaurant_name: "RESTORA Demo Kitchen",
};
export async function getSettings(t?: Pick<Tx, "query">): Promise<Record<string, string>> {
  const rows = await (t ?? getDb()).query<{ key: string; value: string }>("SELECT key, value FROM settings");
  const out = { ...DEFAULTS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}
export async function setSetting(key: string, value: string) {
  const db = getDb();
  const n = await db.run("UPDATE settings SET value=? WHERE key=?", [value, key]);
  if (!n) await db.run("INSERT INTO settings (key,value) VALUES (?,?)", [key, value]);
}
export const adminEmails = () => (process.env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
