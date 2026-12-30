/** Pure helpers for share-link analytics (kept free of the database so they can be tested). */

export type ShareViewRow = { linkId: string; projectId: string | null; device: string; createdAt: Date | string };

export interface ShareStats {
  days: number;
  /** Portfolio opens in the period. */
  opens: number;
  /** Projects opened by visitors in the period. */
  projectViews: number;
  /** Share of opens from phones and tablets, 0–100. */
  phonePct: number;
  /** Opens per day, oldest first, `days` long. */
  daily: number[];
  /** Opens per link in the period. */
  perLink: Record<string, number>;
  /** Most-opened projects in the period. */
  topProjects: { projectId: string; title: string; views: number }[];
}

/** "mobile" for phones and tablets, otherwise "desktop". */
export function deviceOf(userAgent: string | null | undefined): "mobile" | "desktop" {
  return /Mobi|Android|iPhone|iPad|iPod|Tablet/i.test(userAgent ?? "") ? "mobile" : "desktop";
}

const dayKey = (d: Date) => `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;

export function summarize(rows: ShareViewRow[], titles: Record<string, string>, now: Date = new Date(), days = 30): ShareStats {
  const start = new Date(now.getTime() - (days - 1) * 86_400_000);
  start.setUTCHours(0, 0, 0, 0);
  const index = new Map<string, number>();
  for (let i = 0; i < days; i++) index.set(dayKey(new Date(start.getTime() + i * 86_400_000)), i);

  const daily = new Array<number>(days).fill(0);
  const perLink: Record<string, number> = {};
  const perProject: Record<string, number> = {};
  let opens = 0, projectViews = 0, phone = 0;

  for (const r of rows) {
    const at = new Date(r.createdAt);
    if (at < start || at > now) continue;
    if (r.projectId) {
      projectViews += 1;
      perProject[r.projectId] = (perProject[r.projectId] ?? 0) + 1;
      continue;
    }
    opens += 1;
    if (r.device === "mobile") phone += 1;
    perLink[r.linkId] = (perLink[r.linkId] ?? 0) + 1;
    const i = index.get(dayKey(at));
    if (i !== undefined) daily[i] += 1;
  }

  const topProjects = Object.entries(perProject)
    .filter(([id]) => titles[id])
    .map(([projectId, views]) => ({ projectId, title: titles[projectId], views }))
    .sort((a, b) => b.views - a.views || a.title.localeCompare(b.title))
    .slice(0, 5);

  return { days, opens, projectViews, phonePct: opens ? Math.round((phone / opens) * 100) : 0, daily, perLink, topProjects };
}
