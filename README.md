<p align="center"><img src="public/icon-512.png" width="120" alt="RESTORA icon"></p>

# RESTORA

A complete, free and self-hosted restaurant platform: public website with online ordering, QR table ordering, table reservations, kitchen display, role dashboards (owner, branch manager, cashier, kitchen, delivery manager, customer), inventory with recipes and automatic stock deduction, payments (cash on delivery, pay at counter, manual bank transfer, optional signed-webhook gateway adapter), refunds, invoices, audit log and business analytics.

**Stack:** Next.js 14 · React · TypeScript · Tailwind CSS · Node.js API · SQLite (default) or PostgreSQL · Recharts · Lucide. No paid service, no card, no Firebase/Supabase/paid AI.

## Quick start
```bash
npm install && cp .env.example .env
npm run setup        # migrations + demo restaurant (prints demo staff passwords once)
npm run build && npm start
```
Full guide: [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md) · Costs: [docs/FREE_SERVICES.md](docs/FREE_SERVICES.md) · Payments: [docs/PAYMENTS.md](docs/PAYMENTS.md) · API: [docs/API.md](docs/API.md) · Security: [docs/SECURITY.md](docs/SECURITY.md)

## What works (verified)
- 18 workflow tests pass on **SQLite and PostgreSQL** (`npm test`), plus a 33-check end-to-end smoke test against the running server (`tests/smoke.mjs`): pricing/tax/coupons, COD and bank-transfer flows, webhook signature checks, stock deduction/restore, cancellation and refunds, double-booking prevention, role limits, analytics, QR table orders.
- `npm run audit` finds no forbidden/paid dependencies and lists all external URLs.

## Honest limits
- **Online card payments** need a gateway account (always paid per transaction). The adapter is included but disabled until you configure it; the free payment modes work now. No payment is ever shown as paid unless it is confirmed.
- **Email/SMS** are queued in an outbox, not sent (no free sender can be bundled).
- **Demo food images are labelled illustrations**; upload your own photos.
- **Local AI** (menu description drafts) needs Ollama running; otherwise it reports "unavailable".
- Real-time updates use Server-Sent Events (order tracking) and short polling (kitchen, delivery, orders).
- The hosted demo on Vercel Hobby is non-commercial only and has no image uploads. See the docs.
- Demo data is labelled `[SAMPLE]`. Replace it from the owner dashboard (Menu & data, Settings).
