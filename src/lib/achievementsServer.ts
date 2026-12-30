import "server-only";
import { parseVideoLink, isLinkVideo } from "@/lib/videoLinks";
import { ACHIEVEMENT_FILE_TYPES, ACHIEVEMENT_LEVELS, MAX_FILES, maxBytesFor, type AchievementFileData } from "@/lib/achievements";

export type AchievementInput = { title: string; award: string; year: number; level: string; isPublic: boolean; files: AchievementFileData[] };

/** Checks the form fields. Files must be uploads this user made into their own achievements folder. */
export function parseAchievement(body: Record<string, unknown>, userId: string): AchievementInput | { error: string } {
  const title = String(body.title ?? "").trim().slice(0, 160);
  const award = String(body.award ?? "").trim().slice(0, 80);
  const year = Number(body.year);
  const level = String(body.level ?? "");
  const thisYear = new Date().getFullYear();

  if (!title) return { error: "title" };
  if (!award) return { error: "award" };
  if (!Number.isInteger(year) || year < 1990 || year > thisYear + 1) return { error: "year" };
  if (!(ACHIEVEMENT_LEVELS as readonly string[]).includes(level)) return { error: "level" };

  const raw = Array.isArray(body.files) ? body.files : [];
  if (raw.length > MAX_FILES) return { error: "files" };
  const files: AchievementFileData[] = [];
  for (const f of raw as Record<string, unknown>[]) {
    // A YouTube or Google Drive link: nothing is stored, so the link itself is all we keep (rebuilt from its id)
    if (isLinkVideo(String(f?.contentType ?? ""))) {
      const v = parseVideoLink(String(f?.url ?? ""));
      if (!v || v.contentType !== f.contentType) return { error: "files" };
      const caption = typeof f?.caption === "string" ? f.caption.trim().slice(0, 200) || null : null;
      const name = String(f?.name ?? "").trim().slice(0, 200) || (v.provider === "youtube" ? "YouTube video" : "Google Drive video");
      files.push({ url: v.url, pathname: v.pathname, contentType: v.contentType, size: 0, caption, thumbUrl: v.thumbUrl, name });
      continue;
    }
    const url = String(f?.url ?? "");
    const pathname = String(f?.pathname ?? "");
    const contentType = String(f?.contentType ?? "");
    const size = Number(f?.size ?? 0);
    let host = "";
    try { host = new URL(url).host; } catch { return { error: "files" }; }
    if (!host.endsWith(".public.blob.vercel-storage.com")) return { error: "files" };
    if (!pathname.startsWith(`${userId}/achievements/`) || !url.includes(pathname)) return { error: "files" };
    if (!ACHIEVEMENT_FILE_TYPES[contentType] || !(size > 0 && size <= maxBytesFor(contentType))) return { error: "files" };
    const caption = typeof f?.caption === "string" ? f.caption.trim().slice(0, 200) || null : null;
    // The thumbnail must also be this user's own upload
    let thumbUrl: string | null = null;
    if (typeof f?.thumbUrl === "string" && f.thumbUrl) {
      try {
        const u = new URL(f.thumbUrl);
        if (!u.host.endsWith(".public.blob.vercel-storage.com") || !decodeURIComponent(u.pathname).startsWith(`/${userId}/achievements/`)) return { error: "files" };
        thumbUrl = u.toString();
      } catch { return { error: "files" }; }
    }
    files.push({ url, pathname, contentType, size, caption, thumbUrl, name: String(f?.name ?? "fail").slice(0, 200) });
  }
  return { title, award, year, level, isPublic: body.isPublic === true, files };
}
