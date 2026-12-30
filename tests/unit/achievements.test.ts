import { describe, expect, it } from "vitest";
import { parseAchievement } from "@/lib/achievementsServer";
import { STORAGE_QUOTA_BYTES, formatBytes, maxBytesFor } from "@/lib/achievements";
import { overQuota } from "@/lib/storage";

const U = "user123";
const file = (over: Record<string, unknown> = {}) => ({
  url: `https://abc.public.blob.vercel-storage.com/${U}/achievements/photo-x1.webp`,
  pathname: `${U}/achievements/photo-x1.webp`,
  name: "photo.webp", contentType: "image/webp", size: 1000, ...over,
});
const base = { title: "Projek A", award: "Emas", year: 2025, level: "Daerah" };

describe("parseAchievement", () => {
  it("accepts a valid achievement and keeps it private unless asked", () => {
    const r = parseAchievement({ ...base, files: [file()] }, U);
    expect("error" in r).toBe(false);
    if (!("error" in r)) { expect(r.isPublic).toBe(false); expect(r.files).toHaveLength(1); }
    const pub = parseAchievement({ ...base, isPublic: true, files: [] }, U);
    expect(!("error" in pub) && pub.isPublic).toBe(true);
  });

  it("only treats a real true as public", () => {
    const r = parseAchievement({ ...base, isPublic: "true" }, U);
    expect(!("error" in r) && r.isPublic).toBe(false);
  });

  it("rejects missing fields and a bad year or level", () => {
    expect(parseAchievement({ ...base, title: " " }, U)).toEqual({ error: "title" });
    expect(parseAchievement({ ...base, award: "" }, U)).toEqual({ error: "award" });
    expect(parseAchievement({ ...base, year: 1800 }, U)).toEqual({ error: "year" });
    expect(parseAchievement({ ...base, level: "Galaksi" }, U)).toEqual({ error: "level" });
  });

  it("refuses files from another user's folder or another host", () => {
    expect(parseAchievement({ ...base, files: [file({ pathname: "other/achievements/x.webp", url: "https://abc.public.blob.vercel-storage.com/other/achievements/x.webp" })] }, U)).toEqual({ error: "files" });
    expect(parseAchievement({ ...base, files: [file({ url: `https://evil.example.com/${U}/achievements/photo-x1.webp` })] }, U)).toEqual({ error: "files" });
  });

  it("refuses a thumbnail outside the user's folder", () => {
    expect(parseAchievement({ ...base, files: [file({ thumbUrl: "https://abc.public.blob.vercel-storage.com/other/achievements/t.webp" })] }, U)).toEqual({ error: "files" });
  });

  it("refuses files that are too big or of an unknown type", () => {
    expect(parseAchievement({ ...base, files: [file({ size: maxBytesFor("image/webp") + 1 })] }, U)).toEqual({ error: "files" });
    expect(parseAchievement({ ...base, files: [file({ contentType: "application/x-msdownload" })] }, U)).toEqual({ error: "files" });
  });
});

describe("storage quota", () => {
  it("allows uploads up to the limit and refuses beyond it", () => {
    expect(overQuota(0, STORAGE_QUOTA_BYTES)).toBe(false);
    expect(overQuota(STORAGE_QUOTA_BYTES - 10, 11)).toBe(true);
    expect(overQuota(100, 50, 120)).toBe(true);
  });
  it("formats sizes for people", () => {
    expect(formatBytes(STORAGE_QUOTA_BYTES)).toMatch(/^500(\.0)? MB$/);
  });
});
