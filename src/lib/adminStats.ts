/** Counts per week for the last `weeks` weeks, oldest first. Each week ends at `now` minus whole weeks. */
export function weeklyCounts(dates: Date[], now: Date, weeks = 12): { start: string; count: number }[] {
  const week = 7 * 86_400_000;
  const end = now.getTime();
  const out = Array.from({ length: weeks }, (_, i) => ({ start: new Date(end - (weeks - i) * week).toISOString(), count: 0 }));
  for (const d of dates) {
    const age = end - d.getTime();
    if (age < 0 || age >= weeks * week) continue;
    out[weeks - 1 - Math.floor(age / week)].count += 1;
  }
  return out;
}
