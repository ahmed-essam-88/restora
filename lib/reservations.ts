import { getDb, Tx, uid, now, Row } from "./db";
import { bad, notFound, forbidden, addMinutes, localNow, clampInt } from "./util";
import { getSettings } from "./settings";
import { newToken, SessionUser } from "./auth";
import { notify } from "./orders";

// Reservation times are restaurant-local wall clock strings "YYYY-MM-DDTHH:MM".
export function slotsFor(s: Record<string, string>) {
  const [oh, om] = s.reservation_open.split(":").map(Number); const [ch, cm] = s.reservation_close.split(":").map(Number);
  const step = Number(s.reservation_slot_step) || 30; const dur = Number(s.reservation_minutes) || 90;
  const out: string[] = [];
  for (let m = oh * 60 + om; m + dur <= ch * 60 + cm + 1; m += step) out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  return out;
}

export async function availableTables(t: Pick<Tx, "query">, branchId: string, startsAt: string, endsAt: string, party: number, ignoreReservationId?: string) {
  return t.query<Row>(
    `SELECT tb.id, tb.label, tb.seats FROM tables_ tb
     WHERE tb.branch_id=? AND tb.active=1 AND tb.seats>=?
       AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.table_id=tb.id AND r.status IN ('pending','confirmed','seated')
          AND r.starts_at < ? AND r.ends_at > ? ${ignoreReservationId ? "AND r.id <> ?" : ""})
     ORDER BY tb.seats, tb.label`, [branchId, party, endsAt, startsAt, ...(ignoreReservationId ? [ignoreReservationId] : [])]);
}

export async function availability(branchId: string, date: string, party: number) {
  const db = getDb(); const s = await getSettings(); const dur = Number(s.reservation_minutes) || 90;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw bad("Invalid date");
  const nowLocal = localNow(s.timezone);
  const res = [];
  for (const time of slotsFor(s)) {
    const starts = `${date}T${time}`;
    if (starts < nowLocal) { res.push({ time, available: false, tables: [] as Row[], past: true }); continue; }
    const tables = await availableTables(db, branchId, starts, addMinutes(starts, dur), party);
    res.push({ time, available: tables.length > 0, tables });
  }
  return { slots: res, duration_minutes: dur };
}

export async function createReservation(p: { branch_id: string; date: string; time: string; party_size: number; name: string; phone: string; email?: string; notes?: string; table_id?: string }, user: SessionUser | null) {
  const s = await getSettings(); const dur = Number(s.reservation_minutes) || 90;
  const party = clampInt(p.party_size, 1, 30, 0); if (!party) throw bad("Invalid party size");
  if (!p.name?.trim() || !p.phone?.trim()) throw bad("Name and phone are required");
  if (!slotsFor(s).includes(p.time)) throw bad("That time is outside reservation hours");
  const starts = `${p.date}T${p.time}`; if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(starts)) throw bad("Invalid date/time");
  if (starts < localNow(s.timezone)) throw bad("That time has passed");
  const ends = addMinutes(starts, dur);
  return getDb().tx(async (t) => {
    const br = await t.one("SELECT id FROM branches WHERE id=? AND active=1", [p.branch_id]); if (!br) throw bad("Unknown branch");
    // PostgreSQL: lock the branch's table rows so two concurrent bookings cannot both pass the overlap check. SQLite: writes are already serialized.
    if (t.dialect === "postgres") await t.query("SELECT id FROM tables_ WHERE branch_id=? FOR UPDATE", [p.branch_id]);
    const free = await availableTables(t, p.branch_id, starts, ends, party);
    const table = p.table_id ? free.find((x) => x.id === p.table_id) : free[0];
    if (!table) throw new (await import("./util")).HttpError(409, "No table is free at that time. Choose another time.");
    const id = uid(); const code = newToken(3).toUpperCase();
    await t.run("INSERT INTO reservations (id,code,branch_id,table_id,user_id,name,phone,email,party_size,starts_at,ends_at,status,notes,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [id, code, p.branch_id, table.id, user?.id ?? null, p.name.trim(), p.phone.trim(), p.email || null, party, starts, ends, "confirmed", p.notes ?? null, now()]);
    await notify(t, "reservation_confirmed", { email: p.email, phone: p.phone, userId: user?.id }, `Reservation ${code} confirmed`, `Table ${table.label} for ${party} on ${p.date} at ${p.time}.`, id);
    return { id, code, table: table.label, starts_at: starts, ends_at: ends, status: "confirmed" };
  });
}

export async function modifyReservation(codeOrId: string, user: SessionUser | null, phone: string | undefined, patch: { date?: string; time?: string; party_size?: number }) {
  const s = await getSettings(); const dur = Number(s.reservation_minutes) || 90;
  return getDb().tx(async (t) => {
    const r = await t.one<Row>("SELECT * FROM reservations WHERE code=? OR id=?", [codeOrId, codeOrId]);
    if (!r) throw notFound("Reservation not found");
    authorize(r, user, phone);
    if (!["pending", "confirmed"].includes(r.status)) throw bad("This reservation can no longer be changed");
    const date = patch.date ?? r.starts_at.slice(0, 10); const time = patch.time ?? r.starts_at.slice(11, 16);
    const party = patch.party_size ?? r.party_size;
    if (!slotsFor(s).includes(time)) throw bad("That time is outside reservation hours");
    const starts = `${date}T${time}`; if (starts < localNow(s.timezone)) throw bad("That time has passed");
    const ends = addMinutes(starts, dur);
    if (t.dialect === "postgres") await t.query("SELECT id FROM tables_ WHERE branch_id=? FOR UPDATE", [r.branch_id]);
    const free = await availableTables(t, r.branch_id, starts, ends, party, r.id);
    const table = free.find((x) => x.id === r.table_id) || free[0];
    if (!table) throw new (await import("./util")).HttpError(409, "No table is free at the new time");
    await t.run("UPDATE reservations SET table_id=?, party_size=?, starts_at=?, ends_at=?, reminder_sent=0 WHERE id=?", [table.id, party, starts, ends, r.id]);
    return { id: r.id, code: r.code, table: table.label, starts_at: starts, status: r.status };
  });
}
function authorize(r: Row, user: SessionUser | null, phone?: string) {
  const staff = user && user.role !== "customer" && (user.role === "owner" || user.branch_id === r.branch_id);
  const owner = user && r.user_id === user.id;
  const byPhone = phone && phone.replace(/\D/g, "").slice(-8) === r.phone.replace(/\D/g, "").slice(-8);
  if (!staff && !owner && !byPhone) throw forbidden("Enter the phone number used for the booking to manage it");
}
export async function setReservationStatus(codeOrId: string, user: SessionUser | null, phone: string | undefined, status: string) {
  const allowed = ["cancelled", "confirmed", "seated", "completed", "no_show"];
  if (!allowed.includes(status)) throw bad("Invalid status");
  const db = getDb();
  const r = await db.one<Row>("SELECT * FROM reservations WHERE code=? OR id=?", [codeOrId, codeOrId]);
  if (!r) throw notFound("Reservation not found");
  authorize(r, user, phone);
  const isStaff = !!user && user.role !== "customer";
  if (!isStaff && status !== "cancelled") throw forbidden();
  if (["cancelled", "completed", "no_show"].includes(r.status)) throw bad("Reservation is already closed");
  await db.run("UPDATE reservations SET status=? WHERE id=?", [status, r.id]);
  return { id: r.id, status };
}

/** Background job: queue reminders for reservations starting within the next 3 hours. */
export async function queueReminders() {
  const s = await getSettings(); const nowL = localNow(s.timezone); const until = addMinutes(nowL, 180);
  const db = getDb();
  const due = await db.query<Row>("SELECT * FROM reservations WHERE status='confirmed' AND reminder_sent=0 AND starts_at > ? AND starts_at <= ?", [nowL, until]);
  for (const r of due) await db.tx(async (t) => {
    await notify(t, "reservation_reminder", { email: r.email, phone: r.phone, userId: r.user_id }, `Reminder: table at ${r.starts_at.slice(11)}`, `Your reservation ${r.code} is today at ${r.starts_at.slice(11)} for ${r.party_size}.`, r.id);
    await t.run("UPDATE reservations SET reminder_sent=1 WHERE id=?", [r.id]);
  });
  return due.length;
}
