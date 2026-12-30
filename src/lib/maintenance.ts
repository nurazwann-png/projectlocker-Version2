/** Pure helpers for the weekly maintenance job (kept free of the database so they can be tested). */

export type BlobInfo = { url: string; pathname: string; size: number; uploadedAt: Date | string };

/** Uploads must be this old before they count as abandoned (someone may still be filling in the form). */
export const ORPHAN_MIN_AGE_MS = 24 * 60 * 60_000;
const ACHIEVEMENT_PATH = /^[^/]+\/achievements\//;

/** Achievement uploads that no saved achievement points to and that are old enough to remove. */
export function findOrphans(blobs: BlobInfo[], referenced: Set<string>, now: Date = new Date(), minAgeMs = ORPHAN_MIN_AGE_MS): BlobInfo[] {
  return blobs.filter((b) =>
    ACHIEVEMENT_PATH.test(b.pathname) &&
    !referenced.has(b.url) &&
    now.getTime() - new Date(b.uploadedAt).getTime() >= minAgeMs,
  );
}

export type Counts = Record<string, number>;

/** Tables whose row count fell sharply since the last check: a sign that data was lost. */
export function countDrops(previous: Counts | null | undefined, current: Counts, threshold = 0.2, minRows = 5): string[] {
  if (!previous) return [];
  return Object.keys(current).filter((k) => {
    const before = previous[k];
    return typeof before === "number" && before >= minRows && current[k] < before * (1 - threshold);
  });
}
