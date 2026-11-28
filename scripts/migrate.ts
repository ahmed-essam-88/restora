import { getDb, migrate } from "../lib/db";
(async () => { const db = getDb(); const done = await migrate(db); console.log(`[migrate] ${db.dialect}: applied ${done.length ? done.join(", ") : "nothing (up to date)"}`); await db.close(); })().catch((e) => { console.error(e); process.exit(1); });
