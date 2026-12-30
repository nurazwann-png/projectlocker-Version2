/** Visits are counted once per visitor per project every this many hours. */
export const VISIT_WINDOW_HOURS = 24;
export const VISIT_SOURCES = ["link", "community", "profile"] as const;
export type VisitSource = (typeof VISIT_SOURCES)[number];
export const asSource = (v: unknown): VisitSource => (VISIT_SOURCES as readonly string[]).includes(v as string) ? (v as VisitSource) : "profile";

/** A project needs at least this many visitors in 30 days to earn the Popular badge. */
export const POPULAR_MIN = 3;

export type VisitRow = { projectId: string; visitorKey: string; createdAt: Date };
export type ProjectRank = { id: string; name: string; visitors: number; visits: number; prevVisitors: number; trend: number | null };

const distinct = (rows: VisitRow[]) => new Set(rows.map((r) => r.visitorKey)).size;

/**
 * Rank projects by unique visitors in the last `days` days (0 = all time), with the
 * change against the `days` before that. trend is a whole percent, or null when there
 * is nothing to compare with.
 */
export function rankProjects(projects: { id: string; name: string }[], rows: VisitRow[], days: number, now = new Date()): ProjectRank[] {
  const since = days ? now.getTime() - days * 86_400_000 : -Infinity;
  const prevSince = days ? since - days * 86_400_000 : -Infinity;
  return projects
    .map((p) => {
      const mine = rows.filter((r) => r.projectId === p.id);
      const cur = mine.filter((r) => r.createdAt.getTime() >= since);
      const prev = days ? mine.filter((r) => r.createdAt.getTime() >= prevSince && r.createdAt.getTime() < since) : [];
      const visitors = distinct(cur);
      const prevVisitors = distinct(prev);
      const trend = !days || prevVisitors === 0 ? null : Math.round(((visitors - prevVisitors) / prevVisitors) * 100);
      return { id: p.id, name: p.name, visitors, visits: cur.length, prevVisitors, trend };
    })
    .sort((a, b) => b.visitors - a.visitors || b.visits - a.visits || a.name.localeCompare(b.name));
}

/** The project that gets the Popular badge: most visitors in 30 days, with at least POPULAR_MIN, and no tie at the top. */
export function popularProjectId(ranks: ProjectRank[]): string | null {
  const [a, b] = ranks;
  if (!a || a.visitors < POPULAR_MIN) return null;
  if (b && b.visitors === a.visitors) return null;
  return a.id;
}

/** Unique visitors per local day for the last `days` days, oldest first. */
export function dailyVisitors(rows: { visitorKey: string; createdAt: Date }[], days: number, now = new Date()) {
  const out: { date: string; count: number }[] = [];
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const sets = new Map<string, Set<string>>();
  for (const r of rows) {
    const k = key(r.createdAt);
    if (!sets.has(k)) sets.set(k, new Set());
    sets.get(k)!.add(r.visitorKey);
  }
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - (days - 1));
  for (let i = 0; i < days; i++) {
    const k = key(d);
    out.push({ date: k, count: sets.get(k)?.size ?? 0 });
    d.setDate(d.getDate() + 1);
  }
  return out;
}
