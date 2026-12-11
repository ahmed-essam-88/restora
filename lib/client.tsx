"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useLang } from "@/lib/lang";

export async function api<T = any>(path: string, opts: { method?: string; body?: any } = {}): Promise<T> {
  const r = await fetch(path, { method: opts.method || (opts.body ? "POST" : "GET"), headers: opts.body ? { "content-type": "application/json" } : undefined, body: opts.body ? JSON.stringify(opts.body) : undefined, credentials: "same-origin" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.detail ? `${j.error}: ${[].concat(j.detail).join("; ")}` : j.error || `Error ${r.status}`);
  return j;
}
export const money = (c: number, cur = "EGP") => `${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;

export function useApi<T = any>(path: string | null, deps: any[] = []) {
  const [data, setData] = useState<T | null>(null); const [error, setError] = useState(""); const [loading, setLoading] = useState(!!path);
  const reload = useCallback(async () => { if (!path) return; try { setData(await api<T>(path)); setError(""); } catch (e: any) { setError(e.message); } finally { setLoading(false); } }, [path]); // eslint-disable-line
  useEffect(() => { reload(); }, [reload, ...deps]); // eslint-disable-line
  return { data, error, loading, reload };
}
export interface User { id: string; email: string; name: string; phone: string | null; role: string; branch_id: string | null }
export function useUser() {
  const { data, loading, reload } = useApi<{ user: User | null }>("/api/auth/me");
  return { user: data?.user ?? null, loading, reload };
}

// ---- cart (localStorage) ----
export interface CartLine { key: string; product_id: string; name: string; unit_cents: number; qty: number; option_ids: string[]; option_names: string[]; notes?: string; image?: string | null }
export interface CartState { branch_id: string | null; lines: CartLine[]; table_token?: string | null; table_label?: string | null; coupon?: string }
const KEY = "restora_cart_v1"; const empty: CartState = { branch_id: null, lines: [] };
let cache: CartState | null = null; let raw = ""; const subs = new Set<() => void>();
function read(): CartState { if (typeof window === "undefined") return empty; const s = localStorage.getItem(KEY) || ""; if (s !== raw || !cache) { raw = s; try { cache = s ? JSON.parse(s) : empty; } catch { cache = empty; } } return cache!; }
export function writeCart(c: CartState) { localStorage.setItem(KEY, JSON.stringify(c)); subs.forEach((f) => f()); }
export function useCart() {
  const cart = useSyncExternalStore((f) => { subs.add(f); window.addEventListener("storage", f); return () => { subs.delete(f); window.removeEventListener("storage", f); }; }, read, () => empty);
  return {
    cart,
    count: cart.lines.reduce((a, l) => a + l.qty, 0),
    subtotal: cart.lines.reduce((a, l) => a + l.qty * l.unit_cents, 0),
    add(line: Omit<CartLine, "key">, branch?: string | null) {
      const c = read(); const key = line.product_id + "|" + [...line.option_ids].sort().join(",") + "|" + (line.notes || "");
      const lines = [...c.lines]; const i = lines.findIndex((l) => l.key === key);
      if (i >= 0) lines[i] = { ...lines[i], qty: Math.min(50, lines[i].qty + line.qty) }; else lines.push({ ...line, key });
      writeCart({ ...c, branch_id: branch ?? c.branch_id, lines });
    },
    setQty(key: string, qty: number) { const c = read(); writeCart({ ...c, lines: qty <= 0 ? c.lines.filter((l) => l.key !== key) : c.lines.map((l) => (l.key === key ? { ...l, qty: Math.min(50, qty) } : l)) }); },
    set(patch: Partial<CartState>) { writeCart({ ...read(), ...patch }); },
    clear() { const c = read(); writeCart({ branch_id: c.branch_id, lines: [], table_token: c.table_token, table_label: c.table_label }); },
  };
}
export const STATUS_LABEL: Record<string, string> = { awaiting_payment: "Awaiting payment", confirmed: "Confirmed", preparing: "Preparing", ready: "Ready", out_for_delivery: "Out for delivery", completed: "Completed", cancelled: "Cancelled" };
export const STATUS_COLOR: Record<string, string> = { awaiting_payment: "bg-amber-100 text-amber-800", confirmed: "bg-sky-100 text-sky-800", preparing: "bg-orange-100 text-orange-800", ready: "bg-emerald-100 text-emerald-800", out_for_delivery: "bg-violet-100 text-violet-800", completed: "bg-stone-200 text-stone-700", cancelled: "bg-red-100 text-red-700" };
export const STATUS_LABEL_AR: Record<string, string> = { awaiting_payment: "بانتظار الدفع", confirmed: "مؤكد", preparing: "قيد التحضير", ready: "جاهز", out_for_delivery: "خرج للتوصيل", completed: "مكتمل", cancelled: "ملغي" };
export function statusLabel(s: string, lang: "en" | "ar" = "en") { const m = lang === "ar" ? STATUS_LABEL_AR : STATUS_LABEL; return m[s] || s; }
export function StatusBadge({ s }: { s: string }) { const { lang } = useLang(); return <span className={`badge ${STATUS_COLOR[s] || "bg-stone-100 text-stone-700"}`}>{statusLabel(s, lang)}</span>; }
export function Err({ msg }: { msg: string }) { return msg ? <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</p> : null; }
export function Spinner() { return <p className="p-6 text-sm text-stone-500" role="status">Loading…</p>; }
