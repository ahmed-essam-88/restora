"use client";
import Link from "next/link";
import { ArrowRight, CalendarCheck, QrCode, Truck } from "lucide-react";
import { useApi } from "@/lib/client";
import ProductCard from "@/components/ProductCard";
import { useLang } from "@/lib/lang";
export default function Home() {
  const { t } = useLang();
  const menu = useApi<any>("/api/menu"); const r = useApi<any>("/api/restaurant"); const rev = useApi<any>("/api/reviews"); const cfg = useApi<any>("/api/config");
  const featured = (menu.data?.products || []).filter((p: any) => p.featured).slice(0, 4);
  return (
    <div className="space-y-14">
      <section className="grid items-center gap-8 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-700 to-brand-500 p-8 text-white md:grid-cols-2 md:p-14">
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-brand-100">{t("Fresh. Warm. Yours.", "طازة. سخنة. على مزاجك.")}</p>
          <h1 className="mt-2 text-4xl font-bold leading-tight md:text-5xl">{r.data?.restaurant?.name || "RESTORA"}</h1>
          <p className="mt-4 max-w-md text-brand-50">{t("Order for delivery or pickup, reserve a table, or scan the QR code at your table. Cash on delivery and bank transfer available.", "اطلب توصيل أو استلام، احجز ترابيزة، أو امسح الكود اللي على ترابيزتك. الدفع كاش عند الاستلام أو تحويل بنكي.")}</p>
          <div className="mt-6 flex flex-wrap gap-3"><Link href="/menu" className="btn !bg-white !text-brand-700 shadow hover:!bg-brand-50" style={{ color: "#9a3412" }}>{t("Order now", "اطلب دلوقتي")} <ArrowRight size={16} /></Link><Link href="/reservations" className="btn-ghost !border-white/60 !bg-white/10 !text-white hover:!bg-white/20">{t("Book a table", "احجز ترابيزة")}</Link></div>
        </div>
        <div className="grid grid-cols-2 gap-3" aria-hidden="true">{(menu.data?.products || []).slice(0, 4).map((p: any) => <img key={p.id} src={p.image} alt="" className="aspect-square w-full rounded-2xl object-cover shadow-lg" />)}</div>
      </section>
      <section className="grid gap-4 md:grid-cols-3">
        {[[Truck, t("Delivery & pickup", "توصيل واستلام"), t("Live order tracking from kitchen to door.", "تتابع طلبك من المطبخ لحد الباب.")], [CalendarCheck, t("Table reservations", "حجز ترابيزات"), t("See free tables, book, change or cancel.", "شوف الترابيزات الفاضية، احجز أو عدّل أو الغي.")], [QrCode, t("QR table ordering", "طلب بكود الترابيزة"), t("Scan at your table, order, no app needed.", "امسح الكود على ترابيزتك واطلب من غير تطبيق.")]].map(([I, t, d]: any) => (<div key={t} className="card flex gap-3 p-5"><I className="mt-1 shrink-0 text-brand-600" /><div><h2 className="font-bold">{t}</h2><p className="text-sm text-stone-600">{d}</p></div></div>))}
      </section>
      <section><div className="mb-4 flex items-end justify-between"><h2 className="text-2xl font-bold">{t("Favourites", "الأكثر طلبًا")}</h2><Link href="/menu" className="text-sm font-semibold text-brand-700">{t("Full menu", "المنيو كامل")} →</Link></div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{featured.map((p: any) => <ProductCard key={p.id} p={p} currency={cfg.data?.currency || "EGP"} />)}</div></section>
      <section className="card p-8"><h2 className="text-2xl font-bold">{t("Our story", "حكايتنا")}</h2><p className="mt-3 max-w-3xl text-stone-700">{r.data?.restaurant?.story}</p></section>
      {rev.data?.reviews?.length ? <section><h2 className="mb-3 text-2xl font-bold">{t("What guests say", "الناس بتقول إيه")}</h2><div className="grid gap-4 md:grid-cols-3">{rev.data.reviews.slice(0, 3).map((x: any, i: number) => <blockquote key={i} className="card p-5 text-sm"><p>{"★".repeat(x.rating)}</p><p className="mt-2 text-stone-700">{x.body}</p><footer className="mt-2 text-xs text-stone-500">{x.name}</footer></blockquote>)}</div></section> : null}
    </div>
  );
}
