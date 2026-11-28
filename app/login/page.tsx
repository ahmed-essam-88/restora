"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api, Err } from "@/lib/client";
function Form() {
  const next = useSearchParams().get("next") || ""; const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  return (
    <form className="card mx-auto max-w-md space-y-4 p-8" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(""); try { const r = await api("/api/auth/login", { body: { email, password } }); location.href = next.startsWith("/") ? next : r.user.role === "customer" ? "/account" : "/staff"; } catch (x: any) { setErr(x.message); setBusy(false); } }}>
      <h1 className="text-2xl font-bold">Sign in</h1>
      <label className="block"><span className="label">Email</span><input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="block"><span className="label">Password</span><input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <Err msg={err} /><button className="btn w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      <p className="text-center text-sm text-stone-600">New here? <Link className="font-semibold text-brand-700" href="/register">Create an account</Link></p>
    </form>
  );
}
export default function Login() { return <Suspense><Form /></Suspense>; }
