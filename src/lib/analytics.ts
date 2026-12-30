/** Periods the Analytics page offers, in days. */
export const ANALYTICS_PERIODS = [7, 30, 90, 365] as const;
export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];
export const asPeriod = (v: unknown): AnalyticsPeriod => {
  const n = Number(v);
  return (ANALYTICS_PERIODS as readonly number[]).includes(n) ? (n as AnalyticsPeriod) : 30;
};

/** A valid IANA time zone name, else Malaysia's. */
export function asTimeZone(v: unknown): string {
  if (typeof v !== "string" || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(v)) return "Asia/Kuala_Lumpur";
  try { new Intl.DateTimeFormat("en", { timeZone: v }); return v; } catch { return "Asia/Kuala_Lumpur"; }
}

/** Whole-percent change, or null when there is nothing to compare with. */
export function trendPct(now: number, before: number): number | null {
  return before > 0 ? Math.round(((now - before) / before) * 100) : null;
}

/** YYYY-MM-DD of a date in a time zone. */
export function dayIn(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/**
 * A continuous series ending today: one point per day (≤ 90 days) or per week
 * starting Monday (longer periods), filled with zeros where nothing happened.
 */
export function fillSeries(points: { day: string; count: number }[], days: number, timeZone: string, now = new Date()) {
  const byDay = new Map(points.map((p) => [p.day, p.count]));
  const weekly = days > 90;
  const out: { start: string; count: number }[] = [];
  const DAY = 86_400_000;
  const today = dayIn(now, timeZone);
  const base = Date.parse(`${today}T12:00:00Z`); // noon UTC on the local date: safe day arithmetic
  if (!weekly) {
    for (let i = days - 1; i >= 0; i--) {
      const k = new Date(base - i * DAY).toISOString().slice(0, 10);
      out.push({ start: k, count: byDay.get(k) ?? 0 });
    }
    return out;
  }
  const dow = (new Date(base).getUTCDay() + 6) % 7; // Monday = 0
  const thisMonday = base - dow * DAY;
  const weeks = Math.ceil(days / 7);
  for (let w = weeks - 1; w >= 0; w--) {
    const start = thisMonday - w * 7 * DAY;
    let count = 0;
    for (let i = 0; i < 7; i++) count += byDay.get(new Date(start + i * DAY).toISOString().slice(0, 10)) ?? 0;
    out.push({ start: new Date(start).toISOString().slice(0, 10), count });
  }
  return out;
}
