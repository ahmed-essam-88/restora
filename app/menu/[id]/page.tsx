"use client";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApi, useCart, useUser, api, money, Err, Spinner } from "@/lib/client";
export default function ProductPage() {
  const { id } = useParams<{ id: string }>(); const router = useRouter();
  const { data: p, error, reload } = useApi<any>(`/api/products/${id}`); const cfg = useApi<any>("/api/config"); const br = useApi<any>("/api/branches");
  const cart = useCart(); const { user } = useUser();
  const [picked, setPicked] = useState<Record<string, string[]>>({}); const [qty, setQty] = useState(1); const [notes, setNotes] = useState(""); const [msg, setMsg] = useState("");
  const [rating, setRating] = useState(5); const [body, setBody] = useState(""); const [rmsg, setRmsg] = useState("");
  useEffect(() => { if (!p) return; const init: Record<string, string[]> = {}; for (const o of p.options) if (o.required && o.single_choice && !init[o.group_name]) init[o.group_name] = [o.id]; setPicked(init); }, [p]);
  if (error) return <p className="text-red-600">{error}</p>; if (!p) return <Spinner />;
  const groups: Record<string, any[]> = {}; for (const o of p.options) (groups[o.group_name] ||= []).push(o);
  const chosen = Object.values(picked).flat().map((i) => p.options.find((o: any) => o.id === i)).filter(Boolean);
  const unit = p.price_cents + chosen.reduce((a: number, o: any) => a + o.price_cents, 0);
  const toggle = (g: string, o: any) => setPicked((s) => { const cur = s[g] || []; if (o.single_choice) return { ...s, [g]: [o.id] }; return { ...s, [g]: cur.includes(o.id) ? cur.filter((x) => x !== o.id) : [...cur, o.id] }; });
  const add = () => {
    for (const [g, list] of Object.entries(groups)) if (list[0].required && !(picked[g] || []).length) return setMsg(`Please choose a ${g}`);
    cart.add({ product_id: p.id, name: p.name, unit_cents: unit, qty, option_ids: chosen.map((o: any) => o.id), option_names: chosen.map((o: any) => o.name), notes: notes || undefined, image: p.image }, cart.cart.branch_id || br.data?.branches?.[0]?.id);
    router.push("/cart");
  };
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <img src={p.image} alt={p.name} className="w-full rounded-3xl object-cover shadow" />
      <div>
        <h1 className="text-3xl font-bold">{p.name}</h1><p className="mt-1 text-2xl font-semibold text-brand-700">{money(unit, cfg.data?.currency)}</p>
        <p className="mt-3 text-stone-700">{p.description}</p>
        {p.ingredients_text && <p className="mt-3 text-sm"><b>Ingredients:</b> {p.ingredients_text}</p>}
        {Object.entries(groups).map(([g, list]) => (
          <fieldset key={g} className="mt-5"><legend className="label">{g}{list[0].required ? " (required)" : " (optional)"}</legend>
            <div className="space-y-1">{list.map((o) => <label key={o.id} className="flex cursor-pointer items-center justify-between rounded-xl border border-brand-100 bg-white px-3 py-2 text-sm hover:bg-brand-50"><span className="flex items-center gap-2"><input type={o.single_choice ? "radio" : "checkbox"} name={g} checked={(picked[g] || []).includes(o.id)} onChange={() => toggle(g, o)} />{o.name}</span><span className="text-stone-500">{o.price_cents ? `+${money(o.price_cents, cfg.data?.currency)}` : ""}</span></label>)}</div></fieldset>
        ))}
        <label className="mt-5 block"><span className="label">Special instructions</span><input className="input" maxLength={200} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="No onions, extra napkins…" /></label>
        <div className="mt-5 flex items-center gap-3"><div className="flex items-center rounded-full border border-brand-200 bg-white"><button className="px-3 py-2" aria-label="Less" onClick={() => setQty(Math.max(1, qty - 1))}>−</button><span className="w-8 text-center" aria-live="polite">{qty}</span><button className="px-3 py-2" aria-label="More" onClick={() => setQty(Math.min(50, qty + 1))}>+</button></div><button className="btn flex-1" onClick={add}>Add to cart · {money(unit * qty, cfg.data?.currency)}</button></div>
        <Err msg={msg} />
        <section className="mt-10"><h2 className="text-xl font-bold">Reviews</h2>
          {p.reviews.length === 0 && <p className="text-sm text-stone-500">No reviews yet.</p>}
          <ul className="mt-2 space-y-3">{p.reviews.map((r: any, i: number) => <li key={i} className="card p-3 text-sm"><b className="text-amber-600">{"★".repeat(r.rating)}</b> <span className="text-stone-500">{r.name}</span><p>{r.body}</p></li>)}</ul>
          {user ? <form className="mt-4 space-y-2" onSubmit={async (e) => { e.preventDefault(); try { await api("/api/reviews", { body: { product_id: p.id, rating, body } }); setBody(""); setRmsg("Thanks for your review!"); reload(); } catch (x: any) { setRmsg(x.message); } }}><label className="label" htmlFor="rt">Your rating</label><select id="rt" className="input w-28" value={rating} onChange={(e) => setRating(+e.target.value)}>{[5, 4, 3, 2, 1].map((n) => <option key={n}>{n}</option>)}</select><textarea className="input" rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Tell others what you thought" /><button className="btn-ghost">Post review</button><p className="text-sm text-stone-600">{rmsg}</p></form> : <p className="mt-3 text-sm text-stone-500">Sign in to review dishes you have received.</p>}
        </section>
      </div>
    </div>
  );
}
