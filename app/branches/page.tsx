"use client";
import { MapPin, Phone, Clock } from "lucide-react";
import { useLang } from "@/lib/lang";
import { useApi, Spinner } from "@/lib/client";
export default function Branches() {
  const { t } = useLang();
  const { data } = useApi<any>("/api/branches"); if (!data) return <Spinner />;
  return <div><h1 className="text-3xl font-bold">{t("Branches", "الفروع")}</h1><div className="mt-5 grid gap-5 md:grid-cols-2">{data.branches.map((b: any) => (
    <div key={b.id} className="card p-6"><h2 className="text-xl font-bold">{b.name}</h2><p className="mt-2 flex gap-2 text-sm"><MapPin size={16} className="shrink-0 text-brand-600" />{b.address}</p><p className="mt-1 flex gap-2 text-sm"><Phone size={16} className="text-brand-600" />{b.phone}</p><p className="mt-1 flex gap-2 text-sm"><Clock size={16} className="text-brand-600" />{b.opening_hours}</p>
      {b.lat && <a className="btn-ghost btn-sm mt-3" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${b.lat}&mlon=${b.lon}#map=16/${b.lat}/${b.lon}`}>{t("View on OpenStreetMap", "شوفها على الخريطة")}</a>}</div>))}</div></div>;
}
