import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process";
const stamp = new Date().toISOString().replace(/[:.]/g, "-"); fs.mkdirSync("backups", { recursive: true });
if (process.env.DATABASE_URL) { const out = `backups/restora-${stamp}.sql`; execFileSync("pg_dump", ["--no-owner", "-f", out, process.env.DATABASE_URL], { stdio: "inherit" }); console.log("PostgreSQL backup written to", out); }
else { const src = path.resolve(process.env.SQLITE_PATH || "./data/restora.sqlite"); const out = `backups/restora-${stamp}.sqlite`; const { DatabaseSync } = require("node:sqlite"); const d = new DatabaseSync(src); d.exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`); d.close(); console.log("SQLite backup written to", out); }
if (fs.existsSync(process.env.UPLOAD_DIR || "./uploads")) console.log("Also copy the uploads folder:", process.env.UPLOAD_DIR || "./uploads");
