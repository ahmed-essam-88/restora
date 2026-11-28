"use client";
import Link from "next/link";
import { ShoppingBag, UtensilsCrossed, User, LogOut, LayoutDashboard } from "lucide-react";
import { useCart, useUser, api } from "@/lib/client";

export default function Nav() {
  const { count } = useCart(); const { user, reload } = useUser();
  const staff = user && user.role !== "customer";
  return (
    <header className="sticky top-0 z-30 border-b border-brand-100 bg-cream/95 backdrop-blur">
      <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3" aria-label="Main">
        <Link href="/" className="flex items-center gap-2 font-display text-xl font-bold text-brand-700"><img src="/icon-192.png" alt="" className="h-8 w-8 rounded-lg" />RESTORA</Link>
        <div className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium">
          <Link href="/menu" className="hover:text-brand-600">Menu</Link>
          <Link href="/reservations" className="hover:text-brand-600">Reserve</Link>
          <Link href="/offers" className="hover:text-brand-600">Offers</Link>
          <Link href="/branches" className="hover:text-brand-600">Branches</Link>
        </div>
        <div className="flex items-center gap-2 text-sm">
          {staff && <Link href="/staff" className="btn-ghost btn-sm"><LayoutDashboard size={14} />Dashboard</Link>}
          {user ? (<>
            <Link href="/account" className="btn-ghost btn-sm"><User size={14} />{user.name.split(" ")[0]}</Link>
            <button className="btn-ghost btn-sm" aria-label="Sign out" onClick={async () => { await api("/api/auth/logout", { method: "POST", body: {} }); await reload(); location.href = "/"; }}><LogOut size={14} /></button>
          </>) : <Link href="/login" className="btn-ghost btn-sm">Sign in</Link>}
          <Link href="/cart" className="btn btn-sm relative" aria-label={`Cart, ${count} items`}><ShoppingBag size={14} />Cart{count > 0 && <span className="ml-1 rounded-full bg-white px-1.5 text-xs font-bold text-brand-700">{count}</span>}</Link>
        </div>
      </nav>
    </header>
  );
}
export function Footer() {
  return <footer className="mt-16 border-t border-brand-100 bg-white py-8 text-center text-sm text-stone-500"><p className="flex items-center justify-center gap-2"><UtensilsCrossed size={14} /> RESTORA. Free, open-source restaurant platform. Demo data is labelled [SAMPLE].</p></footer>;
}
