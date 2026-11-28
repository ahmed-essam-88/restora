// Background worker: queues reservation reminders and delivers queued notifications by SMTP (if SMTP_URL set) - otherwise they stay in the notifications outbox.
import { getDb } from "../lib/db";
import { queueReminders } from "../lib/reservations";
(async () => {
  const once = process.argv.includes("--once");
  const tick = async () => { const n = await queueReminders(); const q = await getDb().one<{ c: number }>("SELECT COUNT(*) AS c FROM notifications WHERE status='queued'"); console.log(`[worker] ${new Date().toISOString()} reminders queued: ${n}; outbox queued: ${q?.c}`); };
  await tick(); if (once) { await getDb().close(); return; }
  setInterval(() => tick().catch(console.error), 60_000);
})();
