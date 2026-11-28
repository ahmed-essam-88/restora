# FREE_SERVICES.md - every dependency and its cost conditions

RESTORA needs **no paid service and no credit card** to run. Everything below is open source (MIT/Apache/BSD/ISC/PostgreSQL licence) unless marked optional.

## Runtime (all free, open source)
| Part | What | Cost / limits | Can it stop working when a quota ends? | Replacement |
|---|---|---|---|---|
| Framework | Next.js 14, React 18, TypeScript, Tailwind CSS | Free (MIT) | No | - |
| Icons / charts | lucide-react (ISC), Recharts (MIT) | Free | No | Chart.js |
| Database (default) | SQLite via Node's built-in `node:sqlite` | Free, a single file | No | PostgreSQL |
| Database (production) | PostgreSQL (`pg` driver, BSD) | Free to self-host. Hosted free tiers exist (e.g. Neon) with storage/compute limits | Hosted free tiers can pause/limit; self-hosting never does | Any PostgreSQL |
| Passwords | bcryptjs (bcrypt, cost 11) | Free | No | argon2 |
| QR codes | `qrcode` (MIT), generated on your server | Free | No | - |
| Validation | zod (MIT) | Free | No | - |
| Maps | Only an OpenStreetMap link on the Branches page | Free, user-initiated | No | Leaflet embed |
| Local AI (optional) | Ollama + an open model (default `qwen2.5:1.5b`) | Free, runs on your machine, CPU works | No (your hardware) | Any Ollama model |
| Tests | PGlite (PostgreSQL in WebAssembly, Apache-2.0), tsx | Free (dev only) | - | - |

## Not included because they are not free
- **Online card payments**: every card gateway (Stripe, Paymob, etc.) needs an account and charges a processing fee per transaction. RESTORA ships a provider-neutral adapter (see `PAYMENTS.md`); it is **off until you configure it**, and the free modes (cash on delivery, pay at counter, manual bank transfer) work without it. A processing fee is not a subscription.
- **Email/SMS sending**: no free sending service is bundled. Notifications and reservation reminders are written to the **notifications outbox** (visible in Settings) and are *not* sent. You can wire your own free SMTP server to read that table.
- **Real food photography**: demo dishes use labelled illustrations. Upload your own photos (local storage) or paste image URLs.

## Hosting
- **Local / your own server / VPS**: free software, you pay only for the machine you already own.
- **Vercel Hobby (hosted demo)**: free, no card, but Vercel's Hobby plan is **for non-commercial use only**. A real commercial restaurant must not run on Hobby; use your own server or a paid/commercial host. Vercel has no persistent disk, so the hosted demo uses a free PostgreSQL database and has image upload disabled.
- **GitHub Actions** CI: free for public repositories.

## Forbidden dependencies check
`npm run audit` scans `package.json` and the source for Firebase, Supabase, OpenAI/Anthropic/Gemini SDKs, Stripe/Twilio/SendGrid, Mapbox, AWS SDK, etc. and lists every external URL. Last run: none found.

## Vercel build step
`npm run vercel-build` runs migrations and the sample-data seed against `DATABASE_URL` (free Neon Postgres) before `next build`, with no staff demo accounts. It is skipped when `DATABASE_URL` is not set.
