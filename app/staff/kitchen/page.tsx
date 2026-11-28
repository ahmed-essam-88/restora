"use client";
import { useEffect, useState } from "react";
import { useApi, api, Err } from "@/lib/client";
const mins = (iso?: string | null) => iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000)) : 0;
export default function Kitchen() {
  const { data, reload, error } = useApi<any>("/api/staff/kitchen"); const [err, setErr] = useState(""); const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => { reload(); tick((x) => x + 1); }, 4000); return () => clearInterval(t); }, []); // eslint-disable-line
  const go = async (id: string, status: string) => { try { await api(`/api/staff/orders/${id}/status`, { body: { status } }); reload(); } catch (e: any) { setErr(e.message); } };
  const col = (st: string, title: string, next?: [string, string]) => (
    <section className="rounded-2xl bg-white/60 p-3"><h2 className="mb-2 text-lg font-bold">{title} <span className="text-sm text-stone-500">({data?.orders.filter((o: any) => o.status === st).length || 0})</span></h2>
      <div className="space-y-3">{data?.orders.filter((o: any) => o.status === st).map((o: any) => (
        <article key={o.id} className="card border-2 border-brand-200 p-3"><header className="flex items-center justify-between"><b className="text-lg">#{o.number}</b><span className={`badge ${mins(o.confirmed_at) > 20 ? "bg-red-100 text-red-700" : "bg-stone-100"}`}>{mins(st === "preparing" ? o.preparing_at : o.confirmed_at)} min</span></header>
          <p className="text-xs uppercase text-stone-500">{o.type.replace("_", " ")}{o.table_label ? ` · table ${o.table_label}` : ""}</p>
          <ul className="mt-2 space-y-1 text-sm">{o.items.map((i: any, k: number) => <li key={k}><b>{i.qty}×</b> {i.name}{i.options.length > 0 && <span className="block pl-5 text-xs text-brand-700">+ {i.options.map((x: any) => x.name).join(", ")}</span>}{i.notes && <span className="block pl-5 text-xs italic">“{i.notes}”</span>}</li>)}</ul>
          {o.notes && <p className="mt-2 rounded bg-amber-50 p-1 text-xs">Note: {o.notes}</p>}
          {next && <button className="btn mt-3 w-full" onClick={() => go(o.id, next[0])}>{next[1]}</button>}</article>))}</div></section>);
  return (<div><h1 className="mb-1 text-2xl font-bold">Kitchen display</h1><p className="mb-3 text-xs text-stone-500">Refreshes every 4 seconds. Orders appear once payment is secured.</p><Err msg={err || error} />
    <div className="grid gap-4 lg:grid-cols-3">{col("confirmed", "New", ["preparing", "Start preparing"])}{col("preparing", "Preparing", ["ready", "Mark ready"])}{col("ready", "Ready")}</div></div>);
}
