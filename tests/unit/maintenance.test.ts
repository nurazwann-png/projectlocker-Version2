import { describe, expect, it } from "vitest";
import { countDrops, findOrphans } from "@/lib/maintenance";
import { deviceOf, summarize } from "@/lib/shareStats";

const now = new Date("2026-12-30T12:00:00Z");
const blob = (pathname: string, hoursOld: number) => ({ url: `https://x.blob/${pathname}`, pathname, size: 10, uploadedAt: new Date(now.getTime() - hoursOld * 3600_000) });

describe("unused upload cleanup", () => {
  it("removes only old achievement uploads that nothing points to", () => {
    const saved = blob("u1/achievements/saved.webp", 100);
    const fresh = blob("u1/achievements/new.webp", 2);
    const orphan = blob("u1/achievements/left.webp", 48);
    const cover = blob("u1/covers/c.webp", 400);
    const out = findOrphans([saved, fresh, orphan, cover], new Set([saved.url]), now);
    expect(out.map((b) => b.pathname)).toEqual(["u1/achievements/left.webp"]);
  });
});

describe("database check", () => {
  it("flags tables that lost a lot of rows", () => {
    expect(countDrops({ users: 10, projects: 40 }, { users: 10, projects: 20 })).toEqual(["projects"]);
    expect(countDrops({ users: 10 }, { users: 9 })).toEqual([]);
    expect(countDrops({ users: 2 }, { users: 0 })).toEqual([]); // too small to judge
    expect(countDrops(null, { users: 0 })).toEqual([]);
  });
});

describe("share analytics", () => {
  it("tells phones from computers", () => {
    expect(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe("mobile");
    expect(deviceOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("desktop");
    expect(deviceOf(null)).toBe("desktop");
  });
  it("counts visits per day, per link and per project", () => {
    const rows = [
      { linkId: "L1", projectId: null, device: "mobile", createdAt: "2026-12-30T08:00:00Z" },
      { linkId: "L1", projectId: null, device: "desktop", createdAt: "2026-12-29T08:00:00Z" },
      { linkId: "L2", projectId: null, device: "desktop", createdAt: "2026-12-30T09:00:00Z" },
      { linkId: "L1", projectId: "p1", device: "desktop", createdAt: "2026-12-30T08:01:00Z" },
      { linkId: "L1", projectId: "p1", device: "desktop", createdAt: "2026-12-30T08:02:00Z" },
      { linkId: "L1", projectId: "p2", device: "desktop", createdAt: "2026-12-30T08:03:00Z" },
      { linkId: "L1", projectId: null, device: "desktop", createdAt: "2025-01-01T00:00:00Z" }, // too old
    ];
    const s = summarize(rows, { p1: "Alpha", p2: "Beta" }, now, 30);
    expect(s.opens).toBe(3);
    expect(s.projectViews).toBe(3);
    expect(s.phonePct).toBe(33);
    expect(s.perLink).toEqual({ L1: 2, L2: 1 });
    expect(s.daily).toHaveLength(30);
    expect(s.daily[29]).toBe(2);
    expect(s.daily[28]).toBe(1);
    expect(s.topProjects).toEqual([{ projectId: "p1", title: "Alpha", views: 2 }, { projectId: "p2", title: "Beta", views: 1 }]);
  });
  it("skips projects that were deleted", () => {
    const s = summarize([{ linkId: "L", projectId: "gone", device: "desktop", createdAt: now }], {}, now);
    expect(s.topProjects).toEqual([]);
  });
});

import { retryAt, REREQUEST_DAYS } from "@/lib/access";
describe("access request cool-down", () => {
  const now = new Date("2026-12-30T00:00:00Z");
  it("only applies to rejected requests inside the window", () => {
    expect(retryAt(null, now)).toBeNull();
    expect(retryAt({ status: "pending", decidedAt: null }, now)).toBeNull();
    const recent = retryAt({ status: "rejected", decidedAt: new Date("2026-12-20T00:00:00Z") }, now);
    expect(recent?.toISOString()).toBe(new Date(Date.parse("2026-12-20T00:00:00Z") + REREQUEST_DAYS * 86_400_000).toISOString());
    expect(retryAt({ status: "rejected", decidedAt: new Date("2026-10-01T00:00:00Z") }, now)).toBeNull();
  });
});
