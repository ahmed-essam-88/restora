"use client";
import { useMemo, useState } from "react";
import { useLang } from "@/lib/lang";
import { Search } from "lucide-react";
import { useApi, Spinner } from "@/lib/client";
import ProductCard from "@/components/ProductCard";
export default function Menu() {
  const { t } = useLang();
  const { data, loading, error } = useApi<any>("/api/menu"); const cfg = useApi<any>("/api/config");
  const [q, setQ] = useState(""); const [cat, setCat] = useState("all"); const [tag, setTag] = useState("");
  const tags = useMemo(() => [...new Set<string>((data?.products || []).flatMap((p: any) => p.tags))], [data]);
  if (loading) return <Spinner />; if (error) return <p className="text-red-600">{error}</p>;
  const list = data.products.filter((p: any) => (cat === "all" || p.category_id === cat) && (!tag || p.tags.includes(tag)) && (!q || (p.name + " " + p.description + " " + p.ingredients_text).toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <h1 className="text-3xl font-bold">{t("Menu", "المنيو")}</h1>
      <div className="mt-4 flex flex-wrap gap-3">
        <label className="relative min-w-[200px] flex-1"><span className="sr-only">Search dishes</span><Search size={16} className="absolute left-3 top-3 text-stone-400" /><input className="input pl-9" placeholder={t("Search dishes or ingredients", "ابحث عن طبق أو مكوّن")} value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <label><span className="sr-only">Dietary filter</span><select className="input" value={tag} onChange={(e) => setTag(e.target.value)}><option value="">{t("All diets", "كل الأنظمة")}</option>{tags.map((t) => <option key={t}>{t}</option>)}</select></label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Categories">
        {[{ id: "all", name: t("All", "الكل") }, ...data.categories].map((c: any) => <button key={c.id} role="tab" aria-selected={cat === c.id} onClick={() => setCat(c.id)} className={`rounded-full px-4 py-1.5 text-sm font-medium ${cat === c.id ? "bg-brand-600 text-white" : "bg-white text-brand-800 border border-brand-200 hover:bg-brand-50"}`}>{c.name}</button>)}
      </div>
      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{list.map((p: any) => <ProductCard key={p.id} p={p} currency={cfg.data?.currency || "EGP"} />)}</div>
      {!list.length && <p className="mt-8 text-stone-500">{t("No dishes match your search.", "مفيش أطباق مطابقة لبحثك.")}</p>}
    </div>
  );
}
