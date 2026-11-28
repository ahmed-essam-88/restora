import { DB, uid, now } from "./db";
import { hashPassword, newToken } from "./auth";
import { randomBytes } from "node:crypto";

export const DEMO_MARK = "[SAMPLE]";

type P = { n: string; cat: string; price: number; d: string; ing: string; e: string; tags?: string; feat?: boolean; opts?: [string, string, number, boolean?, boolean?][]; rec: [string, number][] };

/** Seeds a clearly labelled demo restaurant. Safe to run once on an empty database. Returns generated demo staff credentials (printed locally only). */
export async function seedDemo(db: DB, opts: { staff?: boolean; sampleOrders?: boolean } = {}) {
  const already = await db.one("SELECT 1 AS x FROM restaurants LIMIT 1");
  if (already) return { skipped: true as const, credentials: [] as { email: string; role: string; password: string }[] };
  const ts = now(); const creds: { email: string; role: string; password: string }[] = [];
  const rid = uid();
  await db.run("INSERT INTO restaurants (id,name,story,phone,email,currency,tax_rate_bp,created_at) VALUES (?,?,?,?,?,?,?,?)", [rid, "RESTORA Demo Kitchen",
    "RESTORA Demo Kitchen is a sample restaurant that ships with the platform so you can try every workflow. Replace this story, the menu, branches and prices with your own from the owner dashboard. Everything with the label [SAMPLE] is demo data.", "+20 100 000 0000", "hello@example.com", "EGP", 1400, ts]);
  const branches = [
    { id: uid(), name: "Alexandria - Stanley", address: "Corniche Rd, Stanley, Alexandria (sample address)", lat: 31.2331, lon: 29.9519, fee: 3500 },
    { id: uid(), name: "Cairo - Zamalek", address: "26th of July St, Zamalek, Cairo (sample address)", lat: 30.0626, lon: 31.2197, fee: 4500 },
  ];
  for (const b of branches) await db.run("INSERT INTO branches (id,restaurant_id,name,address,phone,lat,lon,opening_hours,delivery_fee_cents,min_order_cents) VALUES (?,?,?,?,?,?,?,?,?,?)", [b.id, rid, b.name, b.address, "+20 100 000 0000", b.lat, b.lon, "Daily 12:00 - 23:00", b.fee, 15000]);
  const cats = ["Starters", "Grill", "Pizza & Pasta", "Desserts", "Drinks"]; const cid: Record<string, string> = {};
  for (const [i, c] of cats.entries()) { cid[c] = uid(); await db.run("INSERT INTO categories (id,name,description,sort) VALUES (?,?,?,?)", [cid[c], c, null, i]); }
  const ingDefs: [string, string, number | null, number][] = [["Chicken breast", "kg", 18000, 3], ["Beef (minced)", "kg", 32000, 3], ["Flour", "kg", 2200, 5], ["Mozzarella", "kg", 21000, 2], ["Tomato sauce", "l", 3500, 3], ["Pasta (dry)", "kg", 3000, 4], ["Cream", "l", 9000, 2], ["Rice", "kg", 2800, 5], ["Salad greens", "kg", 4000, 2], ["Chocolate", "kg", 24000, 1], ["Sugar", "kg", 2500, 3], ["Coffee beans", "kg", 40000, 1], ["Lemons", "kg", 2000, 2], ["Mint", "kg", 6000, 0.5], ["Sparkling water", "l", 800, 10], ["Eggs", "pcs", 300, 30], ["Hummus base", "kg", 5000, 2]];
  const ing: Record<string, string> = {};
  for (const [n, u, c, low] of ingDefs) { ing[n] = uid(); await db.run("INSERT INTO ingredients (id,name,unit,unit_cost_cents,low_stock_threshold) VALUES (?,?,?,?,?)", [ing[n], n, u, c, low]); for (const b of branches) await db.run("INSERT INTO stock_levels (branch_id,ingredient_id,qty,expires_on) VALUES (?,?,?,?)", [b.id, ing[n], low * 12, null]); }
  const sizeOpt: [string, string, number, boolean, boolean][] = [["Size", "Regular", 0, true, true], ["Size", "Large", 3000, true, true]];
  const prods: P[] = [
    { n: "Mezze Platter", cat: "Starters", price: 14500, d: "Hummus, baba ghanoush, tabbouleh and warm pita.", ing: "Chickpeas, tahini, eggplant, parsley, wheat", e: "🥙", tags: "vegetarian", feat: true, rec: [["Hummus base", 0.25], ["Salad greens", 0.1]] },
    { n: "Crispy Calamari", cat: "Starters", price: 17500, d: "Lightly fried squid with lemon aioli.", ing: "Squid, flour, lemon, garlic", e: "🦑", rec: [["Flour", 0.1], ["Lemons", 0.05]] },
    { n: "Garden Salad", cat: "Starters", price: 9500, d: "Seasonal greens, cucumber and lemon dressing.", ing: "Greens, cucumber, tomato, lemon", e: "🥗", tags: "vegan,vegetarian", rec: [["Salad greens", 0.2], ["Lemons", 0.03]] },
    { n: "Grilled Chicken Plate", cat: "Grill", price: 21500, d: "Marinated chicken breast, rice and grilled vegetables.", ing: "Chicken, rice, herbs, vegetables", e: "🍗", tags: "high-protein", feat: true, opts: [["Side", "Rice", 0, true, true], ["Side", "Salad", 0, true, true], ["Extras", "Garlic sauce", 1000], ["Extras", "Extra chicken", 6000]], rec: [["Chicken breast", 0.25], ["Rice", 0.15]] },
    { n: "Beef Burger", cat: "Grill", price: 19500, d: "Hand-pressed beef patty, cheddar, house sauce, brioche bun.", ing: "Beef, flour, cheese, lettuce, tomato", e: "🍔", feat: true, opts: [["Extras", "Extra patty", 7000], ["Extras", "Fried egg", 1500], ["Extras", "Cheese", 1200]], rec: [["Beef (minced)", 0.2], ["Flour", 0.08]] },
    { n: "Mixed Grill", cat: "Grill", price: 34500, d: "Kofta, chicken and lamb chops with rice.", ing: "Beef, chicken, lamb, rice", e: "🍖", rec: [["Beef (minced)", 0.2], ["Chicken breast", 0.2], ["Rice", 0.15]] },
    { n: "Margherita Pizza", cat: "Pizza & Pasta", price: 16500, d: "Tomato, mozzarella and basil on a thin hand-stretched base.", ing: "Flour, tomato sauce, mozzarella, basil", e: "🍕", tags: "vegetarian", feat: true, opts: [...sizeOpt, ["Extras", "Extra mozzarella", 2500]], rec: [["Flour", 0.25], ["Tomato sauce", 0.1], ["Mozzarella", 0.15]] },
    { n: "Creamy Chicken Pasta", cat: "Pizza & Pasta", price: 18500, d: "Penne, grilled chicken and a light cream sauce.", ing: "Pasta, chicken, cream, parmesan", e: "🍝", rec: [["Pasta (dry)", 0.15], ["Chicken breast", 0.12], ["Cream", 0.1]] },
    { n: "Arrabbiata Pasta", cat: "Pizza & Pasta", price: 13500, d: "Spicy tomato sauce with garlic and chili.", ing: "Pasta, tomato sauce, garlic, chili", e: "🌶️", tags: "vegan,spicy", rec: [["Pasta (dry)", 0.15], ["Tomato sauce", 0.12]] },
    { n: "Chocolate Lava Cake", cat: "Desserts", price: 9500, d: "Warm chocolate cake with a molten centre.", ing: "Chocolate, eggs, sugar, flour", e: "🍫", tags: "vegetarian", feat: true, rec: [["Chocolate", 0.08], ["Eggs", 2], ["Sugar", 0.03]] },
    { n: "Om Ali", cat: "Desserts", price: 8500, d: "Traditional Egyptian bread pudding with nuts and cream.", ing: "Pastry, milk, cream, nuts, sugar", e: "🍮", tags: "vegetarian", rec: [["Cream", 0.1], ["Sugar", 0.04]] },
    { n: "Fresh Lemon & Mint", cat: "Drinks", price: 5500, d: "Freshly squeezed lemon blended with mint.", ing: "Lemon, mint, sugar", e: "🍋", tags: "vegan", opts: [...sizeOpt], rec: [["Lemons", 0.15], ["Mint", 0.01], ["Sugar", 0.02]] },
    { n: "Espresso", cat: "Drinks", price: 4500, d: "Double shot, freshly ground.", ing: "Coffee", e: "☕", tags: "vegan", opts: [["Extras", "Extra shot", 1500]], rec: [["Coffee beans", 0.018]] },
    { n: "Sparkling Water", cat: "Drinks", price: 3000, d: "330 ml bottle.", ing: "Water", e: "💧", tags: "vegan", rec: [["Sparkling water", 0.33]] },
  ];
  const pid: Record<string, string> = {};
  for (const [i, p] of prods.entries()) {
    const id = uid(); pid[p.n] = id;
    await db.run("INSERT INTO products (id,category_id,name,description,ingredients_text,price_cents,image,tags,available,featured,sort) VALUES (?,?,?,?,?,?,?,?,1,?,?)", [id, cid[p.cat], p.n, p.d, p.ing, p.price, `/food/${p.n.toLowerCase().replace(/[^a-z]+/g, "-")}.svg`, p.tags ?? null, p.feat ? 1 : 0, i]);
    for (const [j, o] of (p.opts || []).entries()) await db.run("INSERT INTO product_options (id,product_id,group_name,name,price_cents,single_choice,required,sort) VALUES (?,?,?,?,?,?,?,?)", [uid(), id, o[0], o[1], o[2], o[3] ? 1 : 0, o[4] ? 1 : 0, j]);
    for (const [n, q] of p.rec) await db.run("INSERT INTO recipes (product_id,ingredient_id,qty) VALUES (?,?,?)", [id, ing[n], q]);
  }
  for (const b of branches) for (let i = 1; i <= 8; i++) await db.run("INSERT INTO tables_ (id,branch_id,label,seats,qr_token) VALUES (?,?,?,?,?)", [uid(), b.id, `T${i}`, i <= 4 ? 2 : i <= 7 ? 4 : 8, newToken(10)]);
  await db.run("INSERT INTO coupons (id,code,kind,value,min_order_cents) VALUES (?,?,?,?,?)", [uid(), "WELCOME10", "percent", 10, 10000]);
  await db.run("INSERT INTO coupons (id,code,kind,value,min_order_cents) VALUES (?,?,?,?,?)", [uid(), "SAVE50", "fixed", 5000, 25000]);
  await db.run("INSERT INTO promotions (id,title,description,coupon_code) VALUES (?,?,?,?)", [uid(), "10% off your first order", "Use code WELCOME10 on orders above 100 EGP. (Sample offer)", "WELCOME10"]);
  await db.run("INSERT INTO promotions (id,title,description,coupon_code) VALUES (?,?,?,?)", [uid(), "50 EGP off big orders", "Use code SAVE50 on orders above 250 EGP. (Sample offer)", "SAVE50"]);
  await db.run("INSERT INTO suppliers (id,name,phone,notes) VALUES (?,?,?,?)", [uid(), "Sample Fresh Produce Co.", "+20 100 111 1111", "Demo supplier"]);
  await db.run("INSERT INTO suppliers (id,name,phone,notes) VALUES (?,?,?,?)", [uid(), "Sample Butcher & Dairy", "+20 100 222 2222", "Demo supplier"]);
  for (const [n, r, b] of [["Sample guest", 5, "Great pizza, quick service. (sample review)"], ["Sample guest", 4, "The lava cake is worth it. (sample review)"]] as const)
    await db.run("INSERT INTO reviews (id,product_id,name,rating,body,approved,created_at) VALUES (?,?,?,?,?,1,?)", [uid(), pid[r === 5 ? "Margherita Pizza" : "Chocolate Lava Cake"], `${DEMO_MARK} ${n}`, r, b, ts]);
  if (opts.staff) {
    const mk = async (email: string, name: string, role: string, branch: string | null) => { const pw = randomBytes(9).toString("base64url") + "7a"; await db.run("INSERT INTO users (id,email,name,password_hash,role,branch_id,created_at) VALUES (?,?,?,?,?,?,?)", [uid(), email, name, hashPassword(pw), role, branch, ts]); creds.push({ email, role, password: pw }); };
    await mk("owner@restora.local", "Demo Owner", "owner", null);
    await mk("manager@restora.local", "Demo Manager", "manager", branches[0].id);
    await mk("cashier@restora.local", "Demo Cashier", "cashier", branches[0].id);
    await mk("kitchen@restora.local", "Demo Kitchen", "kitchen", branches[0].id);
    await mk("delivery@restora.local", "Demo Delivery", "delivery", branches[0].id);
  }
  return { skipped: false as const, credentials: creds, branchIds: branches.map((b) => b.id), productIds: pid };
}
