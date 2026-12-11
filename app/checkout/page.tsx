"use client";
import { useEffect, useMemo, useState } from "react";
import { useLang } from "@/lib/lang";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useApi, useCart, useUser, api, money, Err } from "@/lib/client";
export default function Checkout() {
  const { t } = useLang();
  const router = useRouter(); const { cart, set, clear } = useCart(); const { user } = useUser();
  const br = useApi<any>("/api/branches"); const cfg = useApi<any>("/api/config"); const addr = useApi<any>(user ? "/api/my/addresses" : null, [user?.id]);
  const dine = !!cart.table_token;
  const [type, setType] = useState<string>(dine ? "dine_in" : "delivery"); const [pay, setPay] = useState(""); const [f, setF] = useState({ name: "", phone: "", email: "", address: "", notes: "" });
  const [coupon, setCoupon] = useState(cart.coupon || ""); const [q, setQ] = useState<any>(null); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [saveAddr, setSaveAddr] = useState(false);
  useEffect(() => { if (user) setF((x) => ({ ...x, name: x.name || user.name, phone: x.phone || user.phone || "", email: x.email || user.email })); }, [user]);
  useEffect(() => { if (dine) setType("dine_in"); }, [dine]);
  const branchId = cart.branch_id || br.data?.branches?.[0]?.id;
  const body = useMemo(() => ({ branch_id: branchId, type, table_token: cart.table_token || undefined, customer_name: f.name || "x", phone: f.phone || "000000", email: f.email || "", address: f.address || undefined, notes: f.notes || undefined, coupon_code: coupon || undefined, payment_method: pay || "cod", items: cart.lines.map((l) => ({ product_id: l.product_id, qty: l.qty, option_ids: l.option_ids, notes: l.notes })) }), [branchId, type, cart.table_token, f, coupon, pay, cart.lines]);
  useEffect(() => { if (!branchId || !cart.lines.length) return; const t = setTimeout(async () => { try { setQ(await api("/api/quote", { body: { ...body, address: body.address || "pending" } })); setErr(""); } catch (e: any) { setQ(null); setErr(e.message); } }, 300); return () => clearTimeout(t); }, [body, branchId, cart.lines.length]);
  const methods = cfg.data?.payment_methods || {};
  const avail = [
    type === "delivery" && methods.cod && ["cod", "Cash on delivery"], type !== "delivery" && methods.cash && ["cash", type === "dine_in" ? "Pay at the table / counter" : "Pay at pickup"],
    methods.bank_transfer && ["bank_transfer", "Bank transfer (we verify manually)"], methods.online && ["online", "Card / online (secure gateway)"],
  ].filter(Boolean) as string[][];
  useEffect(() => { if (avail.length && !avail.find((a) => a[0] === pay)) setPay(avail[0][0]); }, [type, cfg.data]); // eslint-disable-line
  if (!cart.lines.length) return <div className="py-16 text-center"><p>{t("Your cart is empty.", "سلتك فاضية.")}</p><Link className="btn mt-4" href="/menu">{t("Menu", "المنيو")}</Link></div>;
  const cur = cfg.data?.currency || "EGP";
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      if (user && saveAddr && type === "delivery" && f.address) await api("/api/my/addresses", { body: { label: "Saved", line: f.address } }).catch(() => {});
      const r = await api("/api/orders", { body: { ...body, branch_id: branchId } }); clear(); set({ coupon: "" });
      if (r.redirect_url) { location.href = r.redirect_url; return; } router.push(`/order/${r.tracking_token}`);
    } catch (x: any) { setErr(x.message); setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="grid gap-8 md:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        <h1 className="text-3xl font-bold">{t("Checkout", "إتمام الطلب")}</h1>
        {!user && <p className="card p-3 text-sm">{t("Checking out as a guest. ", "بتطلب كزائر. ")}<Link href="/login?next=/checkout" className="font-semibold text-brand-700">{t("Sign in", "ادخل")}</Link>{t(" to save addresses and see your order history.", " عشان تحفظ عناوينك وتشوف طلباتك.")}</p>}
        <fieldset><legend className="label">{t("How would you like it?", "تحبه إزاي؟")}</legend><div className="flex flex-wrap gap-2">
          {(dine ? [["dine_in", `At table ${cart.table_label || ""}`]] : [["delivery", t("Delivery", "توصيل")], ["pickup", t("Pickup", "استلام")]]).map(([v, l]) => <label key={v} className={`cursor-pointer rounded-full border px-4 py-2 text-sm font-medium ${type === v ? "border-brand-600 bg-brand-600 text-white" : "border-brand-200 bg-white"}`}><input className="sr-only" type="radio" name="type" checked={type === v} onChange={() => setType(v)} />{l}</label>)}</div></fieldset>
        {!dine && <label className="block"><span className="label">{t("Branch", "الفرع")}</span><select className="input" value={branchId || ""} onChange={(e) => set({ branch_id: e.target.value })}>{(br.data?.branches || []).map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label><span className="label">{t("Name", "الاسم")}</span><input required className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label><span className="label">{t("Phone", "الموبايل")}</span><input required className="input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          <label className="sm:col-span-2"><span className="label">{t("Email (for updates, optional)", "الإيميل (للتحديثات، اختياري)")}</span><input type="email" className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        </div>
        {type === "delivery" && <div><label><span className="label">{t("Delivery address", "عنوان التوصيل")}</span><textarea required className="input" rows={2} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
          {addr.data?.addresses?.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{addr.data.addresses.map((a: any) => <button type="button" key={a.id} className="btn-ghost btn-sm" onClick={() => setF({ ...f, address: a.line })}>{a.label}: {a.line.slice(0, 30)}</button>)}</div>}
          {user && <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={saveAddr} onChange={(e) => setSaveAddr(e.target.checked)} /> {t("Save this address", "احفظ العنوان ده")}</label>}</div>}
        <label className="block"><span className="label">{t("Order notes", "ملاحظات على الطلب")}</span><input className="input" maxLength={500} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder={t("Allergies, ring the bell…", "حساسية، رنّ الجرس…")} /></label>
        <fieldset><legend className="label">{t("Payment", "الدفع")}</legend><div className="space-y-2">{avail.map(([v, l]) => <label key={v} className="card flex cursor-pointer items-center gap-2 p-3 text-sm"><input type="radio" name="pay" checked={pay === v} onChange={() => setPay(v)} />{l}</label>)}</div>
          {pay === "bank_transfer" && <p className="mt-2 text-xs text-stone-600">{t("You will get the bank details after placing the order. Your order is confirmed after the restaurant verifies your transfer.", "هيوصلك حساب البنك بعد الطلب. الطلب يتأكد بعد ما المطعم يراجع التحويل.")}</p>}
          {pay === "online" && <p className="mt-2 text-xs text-stone-600">{t("You will be redirected to the payment page. The order is only marked paid after the gateway confirms it.", "هنوديك لصفحة الدفع. الطلب بيتحسب مدفوع بعد ما بوابة الدفع تأكد.")}</p>}</fieldset>
        <Err msg={err} />
      </div>
      <aside className="card h-fit space-y-2 p-5 text-sm">
        <h2 className="text-lg font-bold">{t("Order summary", "ملخص الطلب")}</h2>
        {cart.lines.map((l) => <p key={l.key} className="flex justify-between"><span>{l.qty} × {l.name}</span><span>{money(l.unit_cents * l.qty, cur)}</span></p>)}
        <div className="flex gap-2 pt-2"><input className="input" placeholder={t("Coupon code", "كود الخصم")} value={coupon} onChange={(e) => { setCoupon(e.target.value); set({ coupon: e.target.value }); }} /></div>
        {q && <div className="space-y-1 border-t border-brand-100 pt-2">
          <p className="flex justify-between"><span>{t("Subtotal", "المجموع")}</span><span>{money(q.subtotal_cents, cur)}</span></p>
          {q.discount_cents > 0 && <p className="flex justify-between text-emerald-700"><span>{t("Discount", "الخصم")} ({q.coupon_code})</span><span>−{money(q.discount_cents, cur)}</span></p>}
          <p className="flex justify-between"><span>{t("Tax", "ضريبة")}</span><span>{money(q.tax_cents, cur)}</span></p>
          {type === "delivery" && <p className="flex justify-between"><span>{t("Delivery fee", "التوصيل")}</span><span>{money(q.delivery_fee_cents, cur)}</span></p>}
          <p className="flex justify-between border-t border-brand-100 pt-2 text-lg font-bold"><span>{t("Total", "الإجمالي")}</span><span>{money(q.total_cents, cur)}</span></p></div>}
        <button className="btn mt-3 w-full" disabled={busy || !q || !pay}>{busy ? t("Placing…", "بيبعت…") : t("Place order", "أكد الطلب")}</button>
      </aside>
    </form>
  );
}
