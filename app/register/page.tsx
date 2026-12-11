"use client";
import { useState } from "react";
import { useLang } from "@/lib/lang";
import Link from "next/link";
import { api, Err } from "@/lib/client";
export default function Register() {
  const { t } = useLang();
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "" }); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  return (
    <form className="card mx-auto max-w-md space-y-4 p-8" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(""); try { const r = await api("/api/auth/register", { body: f }); location.href = r.user.role === "customer" ? "/account" : "/staff"; } catch (x: any) { setErr(x.message); setBusy(false); } }}>
      <h1 className="text-2xl font-bold">{t("Create your account", "اعمل حسابك")}</h1>
      {(["name", "email", "phone"] as const).map((k) => <label key={k} className="block"><span className="label">{k === "name" ? t("name", "الاسم") : k === "email" ? t("email", "الإيميل") : t("phone (optional)", "الموبايل (اختياري)")}</span><input className="input" required={k !== "phone"} type={k === "email" ? "email" : "text"} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}
      <label className="block"><span className="label">{t("Password", "كلمة السر")}</span><input className="input" type="password" autoComplete="new-password" required minLength={10} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /><span className="text-xs text-stone-500">{t("At least 10 characters, letters and numbers.", "10 حروف على الأقل، حروف وأرقام.")}</span></label>
      <Err msg={err} /><button className="btn w-full" disabled={busy}>{t("Create account", "اعمل الحساب")}</button>
      <p className="text-center text-sm text-stone-600">{t("Already registered? ", "عندك حساب؟ ")}<Link className="font-semibold text-brand-700" href="/login">{t("Sign in", "ادخل")}</Link></p>
    </form>
  );
}
