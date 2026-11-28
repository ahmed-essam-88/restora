"use client";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useApi, useCart, useUser, api, money, StatusBadge, Err, Spinner, STATUS_LABEL } from "@/lib/client";
const STEPS = ["confirmed", "preparing", "ready", "out_for_delivery", "completed"];
export default function OrderPage() {
  const { token } = useParams<{ token: string }>(); const { data, error, reload } = useApi<any>(`/api/orders/track/${token}`);
  const { user } = useUser(); const cart = useCart(); const [live, setLive] = useState(""); const [ref, setRef] = useState(""); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  useEffect(() => { const es = new EventSource(`/api/orders/track/${token}/stream`); es.onmessage = (e) => { setLive("live"); reload(); }; es.onerror = () => setLive("reconnecting"); return () => es.close(); }, [token]); // eslint-disable-line
  if (error) return <p className="text-red-600">{error}</p>; if (!data) return <Spinner />;
  const o = data.order; const cur = data.currency; const steps = o.type === "delivery" ? STEPS : STEPS.filter((s) => s !== "out_for_delivery"); const idx = steps.indexOf(o.status);
  const act = async (fn: () => Promise<any>, ok: string) => { setErr(""); try { await fn(); setMsg(ok); reload(); } catch (e: any) { setErr(e.message); } };
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-3xl font-bold">Order #{o.number}</h1><div className="flex items-center gap-2"><StatusBadge s={o.status} />{live && <span className="text-xs text-stone-500" aria-live="polite">● {live === "live" ? "live" : live}</span>}</div></div>
      {o.status !== "cancelled" && o.status !== "awaiting_payment" && <ol className="flex items-center justify-between gap-1 text-xs" aria-label="Progress">{steps.map((s, i) => <li key={s} className={`flex-1 rounded-full px-2 py-1.5 text-center ${i <= idx ? "bg-brand-600 text-white" : "bg-brand-100 text-brand-800"}`}>{STATUS_LABEL[s]}</li>)}</ol>}
      {o.status === "awaiting_payment" && o.payment_method === "bank_transfer" && data.bank && (
        <section className="card space-y-2 p-5 text-sm"><h2 className="text-lg font-bold">Pay by bank transfer</h2>
          <p>Transfer <b>{money(o.total_cents, cur)}</b> to:</p><p>{data.bank.bank_name || "Bank details not set yet"} · {data.bank.account_name} · <b>{data.bank.account_number}</b></p><p className="text-stone-600">{data.bank.instructions}</p>
          {o.payment?.submitted_reference ? <p className="text-emerald-700">Reference submitted: {o.payment.submitted_reference}. Waiting for the restaurant to verify.</p> : <div className="flex gap-2"><input className="input" placeholder="Transfer reference" value={ref} onChange={(e) => setRef(e.target.value)} /><button className="btn" onClick={() => act(() => api(`/api/orders/track/${token}/transfer-reference`, { body: { reference: ref } }), "Reference sent")}>Submit</button></div>}</section>)}
      {o.status === "awaiting_payment" && o.payment_method === "online" && <p className="card p-4 text-sm">Waiting for the payment gateway to confirm your payment. This page updates automatically.</p>}
      <section className="card p-5"><h2 className="font-bold">Items</h2><ul className="mt-2 divide-y divide-brand-50 text-sm">{o.items.map((i: any) => <li key={i.id} className="flex justify-between py-2"><span>{i.qty} × {i.name}{i.options?.length ? <span className="text-stone-500"> ({i.options.map((x: any) => x.name).join(", ")})</span> : null}{i.notes && <em className="text-stone-500"> “{i.notes}”</em>}</span><span>{money(i.unit_price_cents * i.qty, cur)}</span></li>)}</ul>
        <dl className="mt-3 space-y-1 border-t border-brand-100 pt-3 text-sm"><div className="flex justify-between"><dt>Subtotal</dt><dd>{money(o.subtotal_cents, cur)}</dd></div>{o.discount_cents > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>−{money(o.discount_cents, cur)}</dd></div>}<div className="flex justify-between"><dt>Tax</dt><dd>{money(o.tax_cents, cur)}</dd></div>{o.delivery_fee_cents > 0 && <div className="flex justify-between"><dt>Delivery</dt><dd>{money(o.delivery_fee_cents, cur)}</dd></div>}<div className="flex justify-between text-lg font-bold"><dt>Total</dt><dd>{money(o.total_cents, cur)}</dd></div></dl></section>
      <section className="card grid gap-1 p-5 text-sm sm:grid-cols-2"><p><b>Branch:</b> {o.branch_name}</p><p><b>Type:</b> {o.type.replace("_", " ")}{o.table_label ? ` · table ${o.table_label}` : ""}</p><p><b>Payment:</b> {o.payment_method.replace("_", " ")} · {o.payment_status}</p>{o.address && <p><b>Address:</b> {o.address}</p>}{o.cancel_reason && <p className="sm:col-span-2"><b>Cancelled:</b> {o.cancel_reason}</p>}</section>
      {o.refunds.length > 0 && <section className="card p-5 text-sm"><h2 className="font-bold">Refund</h2>{o.refunds.map((r: any) => <p key={r.id}>{money(r.amount_cents, cur)} · {r.status}</p>)}</section>}
      <div className="flex flex-wrap gap-3">
        <a className="btn-ghost" href={`/invoice/${token}`} target="_blank" rel="noreferrer">Invoice / print</a>
        {["awaiting_payment", "confirmed"].includes(o.status) && <button className="btn-danger" onClick={() => confirm("Cancel this order?") && act(() => api(`/api/orders/track/${token}/cancel`, { body: {} }), "Order cancelled")}>Cancel order</button>}
        {user && o.status === "completed" && <Link href="/account" className="btn-ghost">Order again from your history</Link>}
        <Link href="/menu" className="btn-ghost">Menu</Link>
      </div>
      {["confirmed", "awaiting_payment"].includes(o.status) && <p className="text-xs text-stone-500">You can cancel until the kitchen starts preparing. {o.status === "confirmed" && o.payment_status === "paid" ? "Paid orders are refunded after the restaurant approves the refund." : ""}</p>}
      <p className="text-sm text-emerald-700" role="status">{msg}</p><Err msg={err} />
    </div>
  );
}
