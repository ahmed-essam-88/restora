"use client";
import Link from "next/link";
import { ShoppingBag, UtensilsCrossed, User, LogOut, LayoutDashboard } from "lucide-react";
import { useCart, useUser, api } from "@/lib/client";
import { useLang } from "@/lib/lang";

export default function Nav() {
  const { count } = useCart(); const { user, reload } = useUser();
  const { lang, setLang, t } = useLang();
  const staff = user && user.role !== "customer";
  return (
    <header className="sticky top-0 z-30 border-b border-brand-100 bg-cream/95 backdrop-blur">
      <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3" aria-label="Main">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-display text-xl font-bold text-brand-700"><img src="/icon-192.png" alt="" className="h-8 w-8 rounded-lg" />RESTORA</Link>
        <div className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium">
          <Link href="/menu" className="hover:text-brand-600">{t("Menu", "المنيو")}</Link>
          <Link href="/reservations" className="hover:text-brand-600">{t("Reserve", "احجز ترابيزة")}</Link>
          <Link href="/offers" className="hover:text-brand-600">{t("Offers", "العروض")}</Link>
          <Link href="/branches" className="hover:text-brand-600">{t("Branches", "الفروع")}</Link>
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 text-sm">
          {staff && <Link href="/staff" className="btn-ghost btn-sm"><LayoutDashboard size={14} /><span className="hidden sm:inline">{t("Dashboard", "لوحة التحكم")}</span></Link>}
          {user ? (<>
            <Link href="/account" className="btn-ghost btn-sm"><User size={14} /><span className="max-w-[7rem] truncate">{user.name.split(" ")[0]}</span></Link>
            <button className="btn-ghost btn-sm" aria-label="Sign out" onClick={async () => { await api("/api/auth/logout", { method: "POST", body: {} }); await reload(); location.href = "/"; }}><LogOut size={14} /></button>
          </>) : <Link href="/login" className="btn-ghost btn-sm">{t("Sign in", "دخول")}</Link>}
          <button onClick={() => setLang(lang === "ar" ? "en" : "ar")} className="rounded-full border border-brand-200 px-3 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50" aria-label={t("Switch to Arabic", "التبديل للإنجليزي")}>{lang === "ar" ? "English" : "العربية"}</button>
          <Link href="/cart" className="btn btn-sm relative shrink-0" aria-label={t(`Cart, ${count} items`, `السلة فيها ${count}`)}><ShoppingBag size={14} />{t("Cart", "السلة")}{count > 0 && <span className="ml-1 rounded-full bg-white px-1.5 text-xs font-bold text-brand-700">{count}</span>}</Link>
        </div>
      </nav>
    </header>
  );
}
export function Footer() {
  const { t } = useLang();
  return <footer className="mt-16 border-t border-brand-100 bg-white py-8 text-center text-sm text-stone-500"><p className="flex items-center justify-center gap-2"><UtensilsCrossed size={14} /> {t("RESTORA. Free, open-source restaurant platform. Demo data is labelled [SAMPLE].", "رستورا. منصة مطاعم مجانية ومفتوحة المصدر. البيانات التجريبية معلّمة بـ [نموذج].")}</p></footer>;
}
