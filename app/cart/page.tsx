"use client";
import Link from "next/link";
import { useLang } from "@/lib/lang";
import { Trash2 } from "lucide-react";
import { useCart, useApi, money } from "@/lib/client";
export default function CartPage() {
  const { t } = useLang();
  const { cart, subtotal, setQty } = useCart(); const cfg = useApi<any>("/api/config"); const cur = cfg.data?.currency || "EGP";
  if (!cart.lines.length) return <div className="py-16 text-center"><h1 className="text-2xl font-bold">{t("Your cart is empty", "سلتك فاضية")}</h1><Link href="/menu" className="btn mt-4">{t("Browse the menu", "اتفرج على المنيو")}</Link></div>;
  return (
    <div className="grid gap-8 md:grid-cols-[1fr_320px]">
      <div><h1 className="text-3xl font-bold">{t("Your cart", "سلتك")}</h1>{cart.table_label && <p className="mt-1 text-sm text-emerald-700">{t("Ordering for table", "الطلب لترابيزة")} {cart.table_label}</p>}
        <ul className="mt-4 space-y-3">{cart.lines.map((l) => (
          <li key={l.key} className="card flex gap-3 p-3">{l.image && <img src={l.image} alt="" className="h-20 w-24 rounded-xl object-cover" />}
            <div className="flex-1"><p className="font-semibold">{l.name}</p>{l.option_names.length > 0 && <p className="text-xs text-stone-500">{l.option_names.join(", ")}</p>}{l.notes && <p className="text-xs italic text-stone-500">“{l.notes}”</p>}
              <div className="mt-2 flex items-center gap-3"><div className="flex items-center rounded-full border border-brand-200"><button className="px-3 py-1" aria-label={`Less ${l.name}`} onClick={() => setQty(l.key, l.qty - 1)}>−</button><span className="w-6 text-center">{l.qty}</span><button className="px-3 py-1" aria-label={`More ${l.name}`} onClick={() => setQty(l.key, l.qty + 1)}>+</button></div><button aria-label={`Remove ${l.name}`} onClick={() => setQty(l.key, 0)} className="text-stone-400 hover:text-red-600"><Trash2 size={16} /></button></div></div>
            <p className="font-semibold">{money(l.unit_cents * l.qty, cur)}</p></li>))}</ul></div>
      <aside className="card h-fit p-5"><h2 className="font-bold">{t("Summary", "الملخص")}</h2><p className="mt-2 flex justify-between text-sm"><span>{t("Subtotal", "المجموع")}</span><span>{money(subtotal, cur)}</span></p><p className="mt-1 text-xs text-stone-500">{t("Tax, delivery fee and coupons are calculated at checkout.", "الضريبة والتوصيل والكوبونات بتتحسب عند الدفع.")}</p><Link href="/checkout" className="btn mt-4 w-full">{t("Checkout", "إتمام الطلب")}</Link></aside>
    </div>
  );
}
