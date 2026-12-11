"use client";
import { Suspense, useState } from "react";
import { useLang } from "@/lib/lang";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api, Err } from "@/lib/client";
function Form() {
  const { t } = useLang();
  const next = useSearchParams().get("next") || ""; const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  return (
    <form className="card mx-auto max-w-md space-y-4 p-8" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(""); try { const r = await api("/api/auth/login", { body: { email, password } }); location.href = next.startsWith("/") ? next : r.user.role === "customer" ? "/account" : "/staff"; } catch (x: any) { setErr(x.message); setBusy(false); } }}>
      <h1 className="text-2xl font-bold">{t("Sign in", "دخول")}</h1>
      <label className="block"><span className="label">{t("Email", "الإيميل")}</span><input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="block"><span className="label">{t("Password", "كلمة السر")}</span><input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <Err msg={err} /><button className="btn w-full" disabled={busy}>{busy ? t("Signing in…", "بيدخل…") : t("Sign in", "دخول")}</button>
      <p className="text-center text-sm text-stone-600">{t("New here? ", "أول مرة هنا؟ ")}<Link className="font-semibold text-brand-700" href="/register">{t("Create an account", "اعمل حساب")}</Link></p>
    </form>
  );
}
export default function Login() { return <Suspense><Form /></Suspense>; }
