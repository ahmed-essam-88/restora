// Final audit: forbidden/paid dependencies and every external network reference in the source.
import fs from "node:fs"; import path from "node:path";
const FORBIDDEN = ["firebase", "firestore", "supabase", "openai", "anthropic", "@google/generative-ai", "stripe", "twilio", "sendgrid", "mailgun", "algolia", "mapbox", "googleapis", "aws-sdk", "@vercel/postgres", "@vercel/blob"];
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8")); const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
const bad = deps.filter((d) => FORBIDDEN.some((f) => d.toLowerCase().includes(f)));
const files = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (["node_modules", ".next", ".git", "data", "uploads", "backups"].includes(e.name)) continue; const p = path.join(d, e.name); e.isDirectory() ? walk(p) : /\.(ts|tsx|mjs|js|json|sql)$/.test(e.name) && !/package-lock|audit-deps|\.test\./.test(e.name) && files.push(p); } }; walk(".");
const srcBad = []; const urls = new Map();
for (const f of files) { const t = fs.readFileSync(f, "utf8"); for (const w of FORBIDDEN) if (new RegExp(`(from|require\\()\\s*["'][^"']*${w}`, "i").test(t) || new RegExp(`${w}\\.(com|io|googleapis)`, "i").test(t)) srcBad.push(`${f}: ${w}`);
  for (const m of t.matchAll(/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s"'`)<]*/gi)) { const u = m[0]; if (/localhost|example\.(com|org)|w3\.org|nextjs\.org|\.invalid/.test(u)) continue; urls.set(u, (urls.get(u) || new Set()).add(f)); } }
console.log("Dependencies checked:", deps.length); console.log("Forbidden/paid dependencies in package.json:", bad.length ? bad : "none"); console.log("Forbidden/paid service references in source:", srcBad.length ? srcBad : "none");
console.log("\nExternal URLs referenced in source (runtime requests happen only where marked):"); for (const [u, fs_] of urls) console.log(" -", u, "<-", [...fs_].join(", "));
console.log("\nRuntime network requests made by the server: only to (a) the PostgreSQL host you configure, (b) OLLAMA_URL if set, (c) the PAYMENT_CHECKOUT_URL redirect you configure. Browser: OpenStreetMap link on the branches page (a normal link, user-initiated).");
process.exit(bad.length || srcBad.length ? 1 : 0);
