"use client";
import { useState } from "react";
import Link from "next/link";
import { api, Err } from "@/lib/client";
export default function Register() {
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "" }); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  return (
    <form className="card mx-auto max-w-md space-y-4 p-8" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(""); try { const r = await api("/api/auth/register", { body: f }); location.href = r.user.role === "customer" ? "/account" : "/staff"; } catch (x: any) { setErr(x.message); setBusy(false); } }}>
      <h1 className="text-2xl font-bold">Create your account</h1>
      {(["name", "email", "phone"] as const).map((k) => <label key={k} className="block"><span className="label">{k}{k === "phone" ? " (optional)" : ""}</span><input className="input" required={k !== "phone"} type={k === "email" ? "email" : "text"} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}
      <label className="block"><span className="label">Password</span><input className="input" type="password" autoComplete="new-password" required minLength={10} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /><span className="text-xs text-stone-500">At least 10 characters, letters and numbers.</span></label>
      <Err msg={err} /><button className="btn w-full" disabled={busy}>Create account</button>
      <p className="text-center text-sm text-stone-600">Already registered? <Link className="font-semibold text-brand-700" href="/login">Sign in</Link></p>
    </form>
  );
}
