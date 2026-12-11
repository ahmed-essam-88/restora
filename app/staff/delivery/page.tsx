"use client";
import { useLang } from "@/lib/lang";
import { useEffect, useState } from "react";
import { useApi, api, money, StatusBadge, Err } from "@/lib/client";
export default function Delivery() {
  const { t } = useLang();
  const { data, reload } = useApi<any>("/api/staff/delivery"); const [err, setErr] = useState("");
  useEffect(() => { const t = setInterval(reload, 5000); return () => clearInterval(t); }, []); // eslint-disable-line
  const go = async (id: string, status: string) => { try { await api(`/api/staff/orders/${id}/status`, { body: { status } }); reload(); } catch (e: any) { setErr(e.message); } };
  return (<div><h1 className="mb-3 text-2xl font-bold">{t("Deliveries", "التوصيل")}</h1><Err msg={err} /><div className="grid gap-3 md:grid-cols-2">{data?.orders.map((o: any) => (<article key={o.id} className="card space-y-1 p-4 text-sm"><div className="flex justify-between"><b>#{o.number} · {o.customer_name}</b><StatusBadge s={o.status} /></div><p>{o.address}</p><p><a className="text-brand-700 underline" href={`tel:${o.phone}`}>{o.phone}</a> · {o.payment_method === "cod" ? <b>{t("Collect", "حصّل")} {money(o.total_cents)} {t("cash", "كاش")}</b> : t("Prepaid", "مدفوع مقدمًا")}</p>{o.notes && <p className="italic">“{o.notes}”</p>}
    {o.status === "ready" && <button className="btn w-full" onClick={() => go(o.id, "out_for_delivery")}>{t("Out for delivery", "خرج للتوصيل")}</button>}{o.status === "out_for_delivery" && <button className="btn w-full" onClick={() => go(o.id, "completed")}>{t("Delivered", "تم التوصيل")}{o.payment_method === "cod" ? t(" & cash collected", " وتحصيل الكاش") : ""}</button>}{["confirmed", "preparing"].includes(o.status) && <p className="text-xs text-stone-500">{t("Kitchen is working on it.", "المطبخ شغّال عليه.")}</p>}</article>))}{data && !data.orders.length && <p className="text-stone-500">{t("No active deliveries.", "مفيش توصيلات نشطة.")}</p>}</div></div>);
}
