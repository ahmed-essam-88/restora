import { getDb, migrate, uid, now } from "../lib/db";
import { seedDemo } from "../lib/seed";
import { hashPassword, validatePassword } from "../lib/auth";
(async () => {
  const db = getDb(); await migrate(db);
  const r = await seedDemo(db, { staff: process.env.SEED_DEMO_STAFF !== "0" });
  if (r.skipped) console.log("[seed] database already has a restaurant; nothing to do");
  else { console.log("[seed] demo restaurant created (all demo records are labelled as samples)"); if (r.credentials.length) { console.log("\nDemo staff logins (random passwords, shown ONCE, local use only. Delete these users before going live):"); for (const c of r.credentials) console.log(`  ${c.role.padEnd(9)} ${c.email}  ${c.password}`); } }
  const email = (process.env.ADMIN_EMAIL || "").toLowerCase(); const pw = process.env.ADMIN_PASSWORD || "";
  if (email && pw && email !== "owner@example.com") {
    const err = validatePassword(pw); if (err) { console.error("[seed] ADMIN_PASSWORD rejected: " + err); process.exit(1); }
    if (!(await db.one("SELECT 1 AS x FROM users WHERE email=?", [email]))) { await db.run("INSERT INTO users (id,email,name,password_hash,role,created_at) VALUES (?,?,?,?,?,?)", [uid(), email, "Owner", hashPassword(pw), "owner", now()]); console.log(`[seed] owner account created for ${email}`); }
  }
  await db.close();
})().catch((e) => { console.error(e); process.exit(1); });
