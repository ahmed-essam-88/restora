"use client";
import { useApi, Spinner } from "@/lib/client";
import { useLang } from "@/lib/lang";
export default function Offers() {
  const { t } = useLang();
  const { data } = useApi<any>("/api/offers"); if (!data) return <Spinner />;
  return <div><h1 className="text-3xl font-bold">{t("Offers", "العروض")}</h1><div className="mt-5 grid gap-4 md:grid-cols-2">{data.promotions.map((p: any) => <div key={p.id} className="card border-brand-200 bg-gradient-to-br from-white to-brand-50 p-6"><h2 className="text-xl font-bold">{p.title}</h2><p className="mt-1 text-sm text-stone-600">{p.description}</p>{p.coupon_code && <p className="mt-3 inline-block rounded-lg border-2 border-dashed border-brand-400 px-3 py-1 font-mono font-bold text-brand-700">{p.coupon_code}</p>}</div>)}{!data.promotions.length && <p className="text-stone-500">{t("No offers right now.", "مفيش عروض دلوقتي.")}</p>}</div></div>;
}
