import { orderDetail } from "@/lib/orders";
import { getSettings } from "@/lib/settings";
import { money } from "@/lib/util";
import { getDb } from "@/lib/db";
export const dynamic = "force-dynamic";
export default async function Invoice({ params }: { params: { token: string } }) {
  const o = await orderDetail("o.tracking_token=?", params.token);
  if (!o) return <p>Invoice not found.</p>;
  const s = await getSettings(); const r = await getDb().one<any>("SELECT name,phone,email FROM restaurants LIMIT 1");
  const c = s.currency;
  return (
    <div className="mx-auto max-w-2xl bg-white p-8 text-sm print:shadow-none">
      <div className="flex justify-between"><div><h1 className="text-2xl font-bold">Invoice #{o.number}</h1><p>{r?.name}</p><p>{o.branch_name}</p></div><div className="text-right"><p>{String(o.created_at).slice(0, 10)}</p><p>Status: {o.status}</p><p>Payment: {o.payment_method.replace("_", " ")} ({o.payment_status})</p></div></div>
      <p className="mt-4">Billed to: <b>{o.customer_name}</b> · {o.phone}</p>
      <table className="mt-4 w-full"><thead><tr className="border-b text-left"><th className="py-1">Item</th><th>Qty</th><th className="text-right">Amount</th></tr></thead><tbody>{o.items.map((i: any) => <tr key={i.id} className="border-b"><td className="py-1">{i.name}{i.options.length ? ` (${i.options.map((x: any) => x.name).join(", ")})` : ""}</td><td>{i.qty}</td><td className="text-right">{money(i.unit_price_cents * i.qty, c)}</td></tr>)}</tbody></table>
      <div className="mt-4 ml-auto w-64 space-y-1"><p className="flex justify-between"><span>Subtotal</span><span>{money(o.subtotal_cents, c)}</span></p>{o.discount_cents > 0 && <p className="flex justify-between"><span>Discount</span><span>−{money(o.discount_cents, c)}</span></p>}<p className="flex justify-between"><span>Tax ({Number(s.tax_rate_bp) / 100}%)</span><span>{money(o.tax_cents, c)}</span></p>{o.delivery_fee_cents > 0 && <p className="flex justify-between"><span>Delivery</span><span>{money(o.delivery_fee_cents, c)}</span></p>}<p className="flex justify-between border-t pt-1 text-base font-bold"><span>Total</span><span>{money(o.total_cents, c)}</span></p></div>
      <p className="mt-8 text-xs text-stone-500">Use your browser's Print / Save as PDF to download this invoice. Payment recorded to: {s.owner_payment_account}.</p>
    </div>
  );
}
