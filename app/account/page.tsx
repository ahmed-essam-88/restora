"use client";
import Link from "next/link";
import { useLang } from "@/lib/lang";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApi, useUser, useCart, api, money, StatusBadge, Spinner, Err } from "@/lib/client";
export default function Account() {
  const { t } = useLang();
  const { user, loading } = useUser(); const router = useRouter(); const cart = useCart();
  const orders = useApi<any>(user ? "/api/my/orders" : null, [user?.id]); const res = useApi<any>(user ? "/api/my/reservations" : null, [user?.id]); const addr = useApi<any>(user ? "/api/my/addresses" : null, [user?.id]); const menu = useApi<any>("/api/menu");
  const [a, setA] = useState({ label: "", line: "" }); const [err, setErr] = useState("");
  if (loading) return <Spinner />; if (!user) return <div className="py-12 text-center"><p>{t("Please sign in to see your account.", "سجّل دخول عشان تشوف حسابك.")}</p><Link href="/login?next=/account" className="btn mt-4">{t("Sign in", "دخول")}</Link></div>;
  const reorder = async (token: string) => { try { const r = await api(`/api/my/orders/${token}/reorder`); if (!r.items.length) return setErr(t("None of those dishes are available right now.", "مفيش من الأطباق دي متاح دلوقتي.")); cart.set({ branch_id: r.branch_id, lines: [], table_token: null, table_label: null }); for (const i of r.items) { const p = menu.data.products.find((x: any) => x.id === i.product_id); if (!p) continue; const opts = p.options.filter((o: any) => i.option_ids.includes(o.id)); cart.add({ product_id: p.id, name: p.name, unit_cents: p.price_cents + opts.reduce((s: number, o: any) => s + o.price_cents, 0), qty: i.qty, option_ids: opts.map((o: any) => o.id), option_names: opts.map((o: any) => o.name), image: p.image }, r.branch_id); } router.push("/cart"); } catch (e: any) { setErr(e.message); } };
  return (
    <div className="space-y-8">
      <div><h1 className="text-3xl font-bold">{t("Hello,", "أهلاً")} {user.name}</h1><p className="text-sm text-stone-600">{user.email} · {user.role}</p>{user.role !== "customer" && <Link href="/staff" className="btn mt-3">{t("Open dashboard", "افتح لوحة التحكم")}</Link>}</div>
      <Err msg={err} />
      <section><h2 className="mb-2 text-xl font-bold">{t("Order history", "طلباتي")}</h2>
        <div className="card divide-y divide-brand-50">{orders.data?.orders.map((o: any) => <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"><span>#{o.number} · {o.created_at.slice(0, 10)} · {money(o.total_cents)}</span><span className="flex items-center gap-2"><StatusBadge s={o.status} /><Link className="btn-ghost btn-sm" href={`/order/${o.tracking_token}`}>{t("View", "اعرض")}</Link><button className="btn btn-sm" onClick={() => reorder(o.tracking_token)}>{t("Order again", "اطلب تاني")}</button></span></div>)}{orders.data && !orders.data.orders.length && <p className="p-4 text-sm text-stone-500">{t("No orders yet.", "مفيش طلبات لسه.")}</p>}</div></section>
      <section><h2 className="mb-2 text-xl font-bold">{t("Reservations", "حجوزاتي")}</h2><div className="card divide-y divide-brand-50">{res.data?.reservations.map((r: any) => <p key={r.id} className="p-3 text-sm">{r.code} · {r.branch_name} · table {r.table_label} · {r.starts_at.replace("T", " ")} · <b>{r.status}</b></p>)}{res.data && !res.data.reservations.length && <p className="p-4 text-sm text-stone-500">{t("No reservations.", "مفيش حجوزات.")}</p>}</div></section>
      <section><h2 className="mb-2 text-xl font-bold">{t("Delivery addresses", "عناوين التوصيل")}</h2><div className="card divide-y divide-brand-50">{addr.data?.addresses.map((x: any) => <p key={x.id} className="flex justify-between p-3 text-sm"><span><b>{x.label}</b> · {x.line}</span><button className="text-red-600" onClick={async () => { await api(`/api/my/addresses/${x.id}`, { method: "DELETE" }); addr.reload(); }}>{t("Delete", "امسح")}</button></p>)}</div>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={async (e) => { e.preventDefault(); await api("/api/my/addresses", { body: { ...a, is_default: false } }); setA({ label: "", line: "" }); addr.reload(); }}><input className="input w-32" required placeholder={t("Label", "اسم العنوان")} value={a.label} onChange={(e) => setA({ ...a, label: e.target.value })} /><input className="input flex-1" required minLength={3} placeholder={t("Address", "العنوان")} value={a.line} onChange={(e) => setA({ ...a, line: e.target.value })} /><button className="btn-ghost">{t("Add", "ضيف")}</button></form></section>
    </div>
  );
}
