# LOCAL_SETUP.md - run everything with no paid service

Requirements: Node.js 22.13 or newer. Nothing else (SQLite is built in).

```bash
git clone https://github.com/ahmed-essam-88/restora.git && cd restora
npm install
cp .env.example .env          # edit APP_SECRET and ADMIN_EMAILS
npm run setup                 # runs migrations + seeds the demo restaurant
npm run build && npm start    # http://localhost:3000   (or: npm run dev)
```

`npm run setup` prints random passwords for five demo staff accounts (owner, manager, cashier, kitchen, delivery) **once**. They are for local testing only; delete them before going live (Settings > Staff accounts).

## Your own owner account (no password in the repo)
Put your email in `ADMIN_EMAILS` in `.env`, start the app, open `/register` and sign up with that email. Accounts registered with a listed email become **owner**. Or set `ADMIN_EMAIL` + `ADMIN_PASSWORD` before `npm run setup` to create an owner directly (remove the password from `.env` afterwards). Register your admin email first, before publishing the site, because anyone who registers a listed email before you gets the role.

## PostgreSQL instead of SQLite
Set `DATABASE_URL=postgres://user:pass@host:5432/restora` and run `npm run setup`. A `docker-compose.yml` with PostgreSQL is included: `docker compose up -d db`.

## Background worker (reminders)
`npm run worker` queues reservation reminders every minute (`--once` for cron). Reminders land in the notifications outbox.

## Local AI (optional)
Install Ollama (free), `ollama pull qwen2.5:1.5b` (about 1 GB, CPU is fine; a GPU is used automatically if Ollama finds one), keep `OLLAMA_URL=http://localhost:11434`. `GET /api/ai/status` shows availability. If no model is running, AI buttons show a clear "unavailable" message. No fake answers are ever produced.

## Tests
`npm test` runs the workflow tests on SQLite and on PostgreSQL (PGlite). `node tests/smoke.mjs http://localhost:3000` runs an end-to-end check against a running server.

## Backup and restore
- SQLite: `npm run backup` writes `backups/restora-<time>.sqlite` (uses `VACUUM INTO`). Restore: stop the app, copy the file over `data/restora.sqlite`.
- PostgreSQL: `npm run backup` runs `pg_dump`. Restore: `psql "$DATABASE_URL" < backups/restora-<time>.sql`.
- Copy the `uploads/` folder too (product photos).

## Deploying on your own server
`npm run build && npm start` behind a reverse proxy (Caddy gives free automatic HTTPS). Set `APP_URL` to your public https URL (cookies become `Secure`, QR codes use it). Use PostgreSQL for multi-user production.
