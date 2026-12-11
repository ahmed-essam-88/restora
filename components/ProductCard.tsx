"use client";
import Link from "next/link";
import { useLang } from "@/lib/lang";
import { Star } from "lucide-react";
import { money } from "@/lib/client";
export default function ProductCard({ p, currency }: { p: any; currency: string }) {
  const { t } = useLang();
  return (
    <Link href={`/menu/${p.id}`} className="card group overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
      <div className="aspect-[4/3] overflow-hidden bg-brand-50">{p.image ? <img src={p.image} alt={p.name} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" /> : null}</div>
      <div className="p-4">
        <div className="flex items-start justify-between gap-2"><h3 className="text-lg font-bold leading-tight">{p.name}</h3><span className="whitespace-nowrap font-semibold text-brand-700">{money(p.price_cents, currency)}</span></div>
        <p className="mt-1 line-clamp-2 text-sm text-stone-600">{p.description}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          {p.rating ? <span className="inline-flex items-center gap-0.5 text-amber-600"><Star size={12} fill="currentColor" />{Number(p.rating).toFixed(1)} ({p.review_count})</span> : null}
          {(p.tags || []).map((t: string) => <span key={t} className="badge bg-emerald-50 text-emerald-700">{t}</span>)}
        </div>
      </div>
    </Link>
  );
}
