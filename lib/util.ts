export class HttpError extends Error {
  constructor(public status: number, message: string, public detail?: any) { super(message); }
}
export const bad = (m: string, d?: any) => new HttpError(400, m, d);
export const forbidden = (m = "Forbidden") => new HttpError(403, m);
export const notFound = (m = "Not found") => new HttpError(404, m);
export const unauthorized = (m = "Sign in required") => new HttpError(401, m);

export const money = (cents: number, currency = "EGP") =>
  `${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

export const clampInt = (v: any, min: number, max: number, def: number) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

export function localNow(tz = "Africa/Cairo"): string {
  // Restaurant-local wall clock time as YYYY-MM-DDTHH:MM
  const parts = new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  return parts.replace(" ", "T");
}
export function addMinutes(local: string, min: number): string {
  const [d, t] = local.split("T");
  const [y, mo, da] = d.split("-").map(Number);
  const [h, mi] = t.split(":").map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, da, h, mi + min));
  return dt.toISOString().slice(0, 16);
}
