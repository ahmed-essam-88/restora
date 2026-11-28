"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUser, Spinner } from "@/lib/client";
const NAV: [string, string, string[]][] = [
  ["/staff", "Overview", ["owner", "manager", "cashier", "kitchen", "delivery"]],
  ["/staff/orders", "Orders & payments", ["owner", "manager", "cashier"]], ["/staff/pos", "Cashier / POS", ["owner", "manager", "cashier"]],
  ["/staff/kitchen", "Kitchen display", ["owner", "manager", "kitchen"]], ["/staff/delivery", "Deliveries", ["owner", "manager", "delivery"]],
  ["/staff/reservations", "Reservations", ["owner", "manager", "cashier"]], ["/staff/tables", "Tables & QR", ["owner", "manager", "cashier"]],
  ["/staff/inventory", "Inventory", ["owner", "manager"]], ["/staff/analytics", "Analytics", ["owner", "manager"]],
  ["/staff/manage", "Menu & data", ["owner", "manager"]], ["/staff/settings", "Settings & users", ["owner"]],
];
export default function StaffLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useUser(); const path = usePathname();
  if (loading) return <Spinner />;
  if (!user || user.role === "customer") return <div className="py-12 text-center"><h1 className="text-2xl font-bold">Staff area</h1><p className="mt-2 text-stone-600">Sign in with a staff account.</p><Link className="btn mt-4" href="/login?next=/staff">Sign in</Link></div>;
  return (
    <div className="grid gap-6 md:grid-cols-[200px_1fr]">
      <aside><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">{user.role}{user.branch_id ? " · branch" : " · all branches"}</p>
        <nav className="flex flex-wrap gap-1 md:flex-col" aria-label="Staff">{NAV.filter((n) => n[2].includes(user.role)).map(([h, l]) => <Link key={h} href={h} className={`rounded-xl px-3 py-2 text-sm font-medium ${path === h ? "bg-brand-600 text-white" : "hover:bg-brand-100"}`}>{l}</Link>)}</nav></aside>
      <section className="min-w-0">{children}</section>
    </div>
  );
}
