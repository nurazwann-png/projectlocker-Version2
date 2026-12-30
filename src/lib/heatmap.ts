/** YYYY-MM-DD in the viewer's own time zone (toISOString would give the UTC day). */
export function localDay(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The day a project counts on: its ship date if it is a real date, else the local day it was created. */
export function projectDay(p: { deploymentDate?: string | null; createdAt: string }): string | null {
  const dep = p.deploymentDate?.trim().slice(0, 10);
  if (dep && /^\d{4}-\d{2}-\d{2}$/.test(dep) && !Number.isNaN(new Date(dep).getTime())) return dep;
  const c = new Date(p.createdAt);
  return Number.isNaN(c.getTime()) ? null : localDay(c);
}

/** Shade 0-4. With small numbers each extra project is one step darker; with bigger ones steps scale to the busiest day. */
export function heatLevel(count: number, max: number) {
  if (count <= 0) return 0;
  if (max <= 4) return Math.min(4, count);
  return Math.max(1, Math.ceil((count / max) * 4));
}
