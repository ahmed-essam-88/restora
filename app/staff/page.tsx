"use client";
import Link from "next/link";
import { useUser, useApi, money } from "@/lib/client";
export default function Overview() {
  const { user } = useUser(); const mgmt = user && ["owner", "manager"].includes(user.role);
  const a = useApi<any>(mgmt ? "/api/staff/analytics?days=1" : null); const inv = useApi<any>(mgmt ? "/api/staff/inventory" : null);
  const ord = useApi<any>(user && ["owner", "manager", "cashier"].includes(user.role) ? "/api/staff/orders?status=awaiting_payment" : null);
  return (<div className="space-y-6"><h1 className="text-3xl font-bold">Welcome, {user?.name}</h1>
    <div className="grid gap-4 sm:grid-cols-3">
      {a.data && <div className="card p-5"><p className="text-xs uppercase text-stone-500">Revenue (last 24h)</p><p className="text-2xl font-bold">{money(a.data.revenue_cents, a.data.currency)}</p><p className="text-xs text-stone-500">{a.data.paid_orders} paid orders</p></div>}
      {ord.data && <Link href="/staff/orders" className="card p-5"><p className="text-xs uppercase text-stone-500">Awaiting payment</p><p className="text-2xl font-bold">{ord.data.orders.length}</p></Link>}
      {inv.data && <Link href="/staff/inventory" className="card p-5"><p className="text-xs uppercase text-stone-500">Stock alerts</p><p className="text-2xl font-bold">{inv.data.alerts.length}</p></Link>}
    </div><p className="text-sm text-stone-600">Use the menu to open your tools. Everything you do here is recorded in the audit log.</p></div>);
}
