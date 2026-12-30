import { describe, expect, it } from "vitest";
import { embedUrl, isOwnBlob, parseVideoLink } from "@/lib/videoLinks";
import { parseAchievement } from "@/lib/achievementsServer";

const YT = "dQw4w9WgXcQ";
const DRIVE = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";

describe("reading video links", () => {
  it.each([
    `https://www.youtube.com/watch?v=${YT}&t=30s`,
    `https://youtu.be/${YT}?si=abc`,
    `https://m.youtube.com/watch?v=${YT}`,
    `https://www.youtube.com/shorts/${YT}`,
    `https://www.youtube.com/embed/${YT}`,
    `https://youtube.com/live/${YT}`,
  ])("understands YouTube link %s", (url) => {
    expect(parseVideoLink(url)).toMatchObject({ provider: "youtube", id: YT, url: `https://www.youtube.com/watch?v=${YT}` });
  });

  it.each([
    `https://drive.google.com/file/d/${DRIVE}/view?usp=sharing`,
    `https://drive.google.com/file/d/${DRIVE}/view`,
    `https://drive.google.com/open?id=${DRIVE}`,
    `https://drive.google.com/uc?id=${DRIVE}&export=download`,
  ])("understands Google Drive link %s", (url) => {
    expect(parseVideoLink(url)).toMatchObject({ provider: "gdrive", id: DRIVE, url: `https://drive.google.com/file/d/${DRIVE}/view` });
  });

  it.each(["not a link", "https://vimeo.com/12345", "https://www.youtube.com/watch?v=short", "https://drive.google.com/drive/folders/", "javascript:alert(1)", `https://evil.com/watch?v=${YT}`])("refuses %s", (url) => {
    expect(parseVideoLink(url)).toBeNull();
  });

  it("builds a silent looping preview only for YouTube", () => {
    expect(embedUrl(`https://youtu.be/${YT}`, "preview")).toContain("mute=1");
    expect(embedUrl(`https://drive.google.com/file/d/${DRIVE}/view`, "preview")).toBe(`https://drive.google.com/file/d/${DRIVE}/preview`);
  });

  it("only deletes files in our own storage", () => {
    expect(isOwnBlob("https://abc.public.blob.vercel-storage.com/u/achievements/x.mp4")).toBe(true);
    expect(isOwnBlob(`https://www.youtube.com/watch?v=${YT}`)).toBe(false);
    expect(isOwnBlob(null)).toBe(false);
  });
});

describe("saving an achievement with a video link", () => {
  const base = { title: "T", award: "Emas", year: 2025, level: "Daerah" };
  it("keeps a clean link and works out the thumbnail itself", () => {
    const r = parseAchievement({ ...base, files: [{ url: `https://youtu.be/${YT}`, contentType: "video/x-youtube", name: "Montaj", size: 999, thumbUrl: "https://evil.example/x.png" }] }, "u1");
    expect("error" in r).toBe(false);
    if (!("error" in r)) expect(r.files[0]).toMatchObject({ url: `https://www.youtube.com/watch?v=${YT}`, size: 0, thumbUrl: `https://i.ytimg.com/vi/${YT}/hqdefault.jpg`, name: "Montaj" });
  });
  it("refuses a link whose type doesn't match", () => {
    expect(parseAchievement({ ...base, files: [{ url: `https://youtu.be/${YT}`, contentType: "video/x-gdrive" }] }, "u1")).toEqual({ error: "files" });
    expect(parseAchievement({ ...base, files: [{ url: "https://evil.example/v.mp4", contentType: "video/x-youtube" }] }, "u1")).toEqual({ error: "files" });
  });
});
