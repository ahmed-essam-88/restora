"use client";
import { useLang } from "@/lib/lang";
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
const NAV_AR: Record<string, string> = { Overview: "نظرة عامة", "Orders & payments": "الطلبات والمدفوعات", "Cashier / POS": "الكاشير / نقطة البيع", "Kitchen display": "شاشة المطبخ", Deliveries: "التوصيل", Reservations: "الحجوزات", "Tables & QR": "الترابيزات وQR", Inventory: "المخزون", Analytics: "التحليلات", "Menu & data": "المنيو والبيانات", "Settings & users": "الإعدادات والمستخدمين" };
const ROLE_AR: Record<string, string> = { owner: "مالك", manager: "مدير", cashier: "كاشير", kitchen: "مطبخ", delivery: "توصيل" };

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLang();
  const { user, loading } = useUser(); const path = usePathname(); const { lang, setLang } = useLang();
  if (loading) return <Spinner />;
  if (!user || user.role === "customer") return <div className="py-12 text-center"><h1 className="text-2xl font-bold">{t("Staff area", "مساحة الموظفين")}</h1><p className="mt-2 text-stone-600">{t("Sign in with a staff account.", "ادخل بحساب موظف.")}</p><Link className="btn mt-4" href="/login?next=/staff">{t("Sign in", "تسجيل الدخول")}</Link></div>;
  return (
    <div className="grid gap-6 md:grid-cols-[200px_1fr]">
      <aside><div className="mb-2"><button onClick={() => setLang(lang === "ar" ? "en" : "ar")} className="rounded-full border border-brand-200 px-3 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50">{lang === "ar" ? "English" : "العربية"}</button></div><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">{t(user.role, ROLE_AR[user.role] || user.role)}{user.branch_id ? t(" · branch", " · فرع") : t(" · all branches", " · كل الفروع")}</p>
        <nav className="flex flex-wrap gap-1 md:flex-col" aria-label={"Staff"}>{NAV.filter((n) => n[2].includes(user.role)).map(([h, l]) => <Link key={h} href={h} className={`rounded-xl px-3 py-2 text-sm font-medium ${path === h ? "bg-brand-600 text-white" : "hover:bg-brand-100"}`}>{t(l, NAV_AR[l] || l)}</Link>)}</nav></aside>
      <section className="min-w-0">{children}</section>
    </div>
  );
}
