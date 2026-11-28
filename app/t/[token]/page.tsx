"use client";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, writeCart, Err } from "@/lib/client";
export default function TableLanding() {
  const { token } = useParams<{ token: string }>(); const router = useRouter(); const [err, setErr] = useState("");
  useEffect(() => { api(`/api/tables/by-token/${token}`).then((r) => { const t = r.table; const raw = localStorage.getItem("restora_cart_v1"); const old = raw ? JSON.parse(raw) : { lines: [] }; writeCart({ ...old, lines: old.branch_id === t.branch_id ? old.lines : [], branch_id: t.branch_id, table_token: token, table_label: t.label }); router.replace("/menu"); }).catch((e) => setErr(e.message)); }, [token, router]);
  return err ? <Err msg={err} /> : <p className="p-8 text-stone-600" role="status">Finding your table…</p>;
}
