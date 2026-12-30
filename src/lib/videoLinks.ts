/** Videos kept on YouTube or Google Drive: the app stores only the link, so there is no size limit and no storage used. */

export type VideoProvider = "youtube" | "gdrive";
export const LINK_TYPES: Record<string, VideoProvider> = { "video/x-youtube": "youtube", "video/x-gdrive": "gdrive" };
export const LINK_LABELS: Record<string, string> = { "video/x-youtube": "YouTube", "video/x-gdrive": "Drive" };
export const isLinkVideo = (type: string) => type in LINK_TYPES;

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const DRIVE_ID = /^[A-Za-z0-9_-]{20,80}$/;

export interface VideoLink { provider: VideoProvider; id: string; contentType: string; url: string; thumbUrl: string; pathname: string }

/** Reads a YouTube or Google Drive link (any of the usual forms). Null if it isn't one. */
export function parseVideoLink(input: string): VideoLink | null {
  let u: URL;
  try { u = new URL(input.trim()); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  const parts = u.pathname.split("/").filter(Boolean);

  let yt: string | null = null;
  if (host === "youtu.be") yt = parts[0] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (parts[0] === "watch") yt = u.searchParams.get("v");
    else if (["shorts", "embed", "live", "v"].includes(parts[0] ?? "")) yt = parts[1] ?? null;
  }
  if (yt && YT_ID.test(yt)) return make("youtube", yt);

  if (host === "drive.google.com" || host === "docs.google.com") {
    let id: string | null = null;
    const at = parts.indexOf("d");
    if (parts.includes("file") && at >= 0) id = parts[at + 1] ?? null;
    else id = u.searchParams.get("id");
    if (id && DRIVE_ID.test(id)) return make("gdrive", id);
  }
  return null;
}

function make(provider: VideoProvider, id: string): VideoLink {
  return provider === "youtube"
    ? { provider, id, contentType: "video/x-youtube", url: `https://www.youtube.com/watch?v=${id}`, thumbUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, pathname: `link/youtube/${id}` }
    : { provider, id, contentType: "video/x-gdrive", url: `https://drive.google.com/file/d/${id}/view`, thumbUrl: `https://drive.google.com/thumbnail?id=${id}&sz=w800`, pathname: `link/gdrive/${id}` };
}

/**
 * Address of the player to put in a frame.
 * "preview": silent, looping, no controls (YouTube only — Drive can't autoplay, so callers show its picture instead).
 * "full": normal player with sound and controls.
 */
export function embedUrl(url: string, mode: "preview" | "full"): string | null {
  const v = parseVideoLink(url);
  if (!v) return null;
  if (v.provider === "gdrive") return `https://drive.google.com/file/d/${v.id}/preview`;
  const q = mode === "preview"
    ? `autoplay=1&mute=1&loop=1&playlist=${v.id}&controls=0&playsinline=1&rel=0&modestbranding=1`
    : `autoplay=1&playsinline=1&rel=0&modestbranding=1`;
  return `https://www.youtube-nocookie.com/embed/${v.id}?${q}`;
}

/** Only files kept in our own storage can (and should) be deleted from it. */
export const isOwnBlob = (url: string | null | undefined): url is string => {
  if (!url) return false;
  try { return new URL(url).hostname.endsWith(".blob.vercel-storage.com"); } catch { return false; }
};
