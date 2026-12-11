"use client";
import { useEffect, useState } from "react";
import { useLang } from "@/lib/lang";
import { useApi, useUser, api, Err } from "@/lib/client";
export default function Reservations() {
  const { t } = useLang();
  const br = useApi<any>("/api/branches"); const { user } = useUser();
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ branch: "", date: today, party: 2, time: "", name: "", phone: "", email: "", notes: "" });
  const [av, setAv] = useState<any>(null); const [done, setDone] = useState<any>(null); const [err, setErr] = useState("");
  const [lk, setLk] = useState({ code: "", phone: "" }); const [found, setFound] = useState<any>(null); const [lerr, setLerr] = useState(""); const [mod, setMod] = useState({ date: "", time: "" });
  useEffect(() => { if (!f.branch && br.data?.branches?.[0]) setF((x) => ({ ...x, branch: br.data.branches[0].id })); }, [br.data, f.branch]);
  useEffect(() => { if (user) setF((x) => ({ ...x, name: x.name || user.name, phone: x.phone || user.phone || "", email: x.email || user.email })); }, [user]);
  useEffect(() => { if (!f.branch) return; api(`/api/availability?branch=${f.branch}&date=${f.date}&party=${f.party}`).then((r) => { setAv(r); setErr(""); }).catch((e) => setErr(e.message)); }, [f.branch, f.date, f.party, done]);
  const book = async (e: React.FormEvent) => { e.preventDefault(); setErr(""); try { setDone(await api("/api/reservations", { body: { branch_id: f.branch, date: f.date, time: f.time, party_size: +f.party, name: f.name, phone: f.phone, email: f.email, notes: f.notes } })); } catch (x: any) { setErr(x.message); } };
  const lookup = async () => { setLerr(""); try { const r = await api(`/api/reservations/lookup?code=${lk.code}&phone=${encodeURIComponent(lk.phone)}`); setFound(r.reservation); setMod({ date: r.reservation.starts_at.slice(0, 10), time: r.reservation.starts_at.slice(11, 16) }); } catch (e: any) { setFound(null); setLerr(e.message); } };
  return (
    <div className="grid gap-10 md:grid-cols-[1fr_340px]">
      <div><h1 className="text-3xl font-bold">{t("Reserve a table", "احجز ترابيزة")}</h1>
        {done ? <div className="card mt-4 space-y-2 border-emerald-200 p-6"><h2 className="text-xl font-bold text-emerald-700">{t("Reservation confirmed", "الحجز اتأكد")}</h2><p>Code <b className="text-lg">{done.code}</b> · table {done.table} · {done.starts_at.replace("T", " ")}</p><p className="text-sm text-stone-600">{t("Keep this code and your phone number to change or cancel.", "احتفظ بالكود ورقم الموبايل عشان تعدّل أو تلغي.")}</p><button className="btn-ghost" onClick={() => setDone(null)}>{t("Book another", "احجز تاني")}</button></div> :
          <form onSubmit={book} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <label><span className="label">{t("Branch", "الفرع")}</span><select className="input" value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value, time: "" })}>{(br.data?.branches || []).map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
              <label><span className="label">{t("Date", "التاريخ")}</span><input type="date" className="input" min={today} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value, time: "" })} /></label>
              <label><span className="label">{t("Party size", "عدد الأفراد")}</span><input type="number" min={1} max={30} className="input" value={f.party} onChange={(e) => setF({ ...f, party: +e.target.value, time: "" })} /></label></div>
            <fieldset><legend className="label">{t("Available times", "المواعيد المتاحة")}</legend><div className="flex flex-wrap gap-2">{av?.slots.map((s: any) => <button type="button" key={s.time} disabled={!s.available} onClick={() => setF({ ...f, time: s.time })} className={`rounded-full border px-3 py-1.5 text-sm ${f.time === s.time ? "border-brand-600 bg-brand-600 text-white" : "border-brand-200 bg-white disabled:bg-stone-100 disabled:text-stone-400 disabled:line-through"}`}>{s.time}</button>)}</div>
              {av && <p className="mt-1 text-xs text-stone-500">{t("Each booking holds a table for", "كل حجز بيمسك الترابيزة لمدة")} {av.duration_minutes} {t("minutes.", "دقيقة.")} {f.time && av.slots.find((s: any) => s.time === f.time)?.tables?.length ? `Tables free at ${f.time}: ${av.slots.find((s: any) => s.time === f.time).tables.map((t: any) => `${t.label} (${t.seats} seats)`).join(", ")}` : ""}</p>}</fieldset>
            <div className="grid gap-4 sm:grid-cols-2"><label><span className="label">{t("Name", "الاسم")}</span><input required className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label><label><span className="label">{t("Phone", "الموبايل")}</span><input required className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label><label><span className="label">{t("Email (for reminders)", "الإيميل (للتذكير)")}</span><input type="email" className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label><label><span className="label">{t("Notes", "ملاحظات")}</span><input className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label></div>
            <Err msg={err} /><button className="btn" disabled={!f.time}>{t("Confirm reservation", "أكد الحجز")}</button></form>}
      </div>
      <aside className="card h-fit space-y-3 p-5"><h2 className="font-bold">{t("Change or cancel a booking", "عدّل أو الغي حجز")}</h2>
        <input className="input" placeholder={t("Reservation code", "كود الحجز")} value={lk.code} onChange={(e) => setLk({ ...lk, code: e.target.value })} /><input className="input" placeholder={t("Phone used for booking", "الموبايل اللي حجزت بيه")} value={lk.phone} onChange={(e) => setLk({ ...lk, phone: e.target.value })} /><button className="btn-ghost w-full" onClick={lookup}>{t("Find", "دوّر")}</button><Err msg={lerr} />
        {found && <div className="space-y-2 text-sm"><p><b>{found.branch_name}</b> · table {found.table_label} · {found.party_size} guests · <b>{found.status}</b></p><p>{found.starts_at.replace("T", " ")}</p>
          {["pending", "confirmed"].includes(found.status) && <><div className="flex gap-2"><input type="date" className="input" value={mod.date} onChange={(e) => setMod({ ...mod, date: e.target.value })} /><input type="time" step={1800} className="input" value={mod.time} onChange={(e) => setMod({ ...mod, time: e.target.value })} /></div>
            <button className="btn-ghost w-full" onClick={async () => { try { await api(`/api/reservations/${found.code}/modify`, { body: { phone: lk.phone, ...mod } }); await lookup(); setLerr(""); } catch (e: any) { setLerr(e.message); } }}>{t("Change time", "غيّر الميعاد")}</button>
            <button className="btn-danger w-full" onClick={async () => { try { await api(`/api/reservations/${found.code}/cancel`, { body: { phone: lk.phone } }); await lookup(); } catch (e: any) { setLerr(e.message); } }}>{t("Cancel reservation", "الغي الحجز")}</button></>}</div>}
      </aside>
    </div>
  );
}
