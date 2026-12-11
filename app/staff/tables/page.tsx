"use client";
import { useLang } from "@/lib/lang";
import { useApi } from "@/lib/client";
export default function TablesPage() {
  const { t } = useLang();
  const { data } = useApi<any>("/api/staff/tables");
  return (<div><h1 className="mb-1 text-2xl font-bold">{t("Tables & QR codes", "الترابيزات وأكواد QR")}</h1><p className="mb-4 text-sm text-stone-600">{t("Print a QR code for each table. Guests scan it, see the menu and order without installing an app. Set APP_URL to your public address so codes point to the right site.", "اطبع كود QR لكل ترابيزة. الضيوف يمسحوه، يشوفوا المنيو ويطلبوا من غير تطبيق. اضبط APP_URL على عنوانك العام عشان الأكواد تشاور على الموقع الصح.")}</p>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3">{data?.tables.map((t: any) => <figure key={t.id} className="card p-4 text-center"><img src={`/api/staff/tables/${t.id}/qr`} alt={`QR code for table ${t.label}`} className="mx-auto h-44 w-44" /><figcaption className="mt-2 font-bold">{t.branch_name} · {t("Table", "ترابيزة")} {t.label}</figcaption><p className="break-all text-xs text-stone-500">{t.url}</p></figure>)}</div><button className="btn mt-6 print:hidden" onClick={() => window.print()}>{t("Print", "طباعة")}</button></div>);
}
