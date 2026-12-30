import { describe, expect, it } from "vitest";
import { asSource, dailyVisitors, popularProjectId, rankProjects } from "@/lib/popularity";

const now = new Date("2026-12-30T12:00:00");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
const P = [{ id: "a", name: "Alpha" }, { id: "b", name: "Beta" }];

describe("popularity", () => {
  it("ranks by unique visitors and compares with the period before", () => {
    const rows = [
      { projectId: "a", visitorKey: "x", createdAt: ago(1) },
      { projectId: "a", visitorKey: "x", createdAt: ago(3) }, // same person again: 2 visits, 1 visitor
      { projectId: "a", visitorKey: "y", createdAt: ago(2) },
      { projectId: "a", visitorKey: "z", createdAt: ago(10) }, // previous 7 days
      { projectId: "b", visitorKey: "x", createdAt: ago(1) },
      { projectId: "b", visitorKey: "old", createdAt: ago(40) },
    ];
    const r = rankProjects(P, rows, 7, now);
    expect(r[0]).toMatchObject({ id: "a", visitors: 2, visits: 3, prevVisitors: 1, trend: 100 });
    expect(r[1]).toMatchObject({ id: "b", visitors: 1, trend: null });
    expect(rankProjects(P, rows, 0, now).find((x) => x.id === "b")).toMatchObject({ visitors: 2, trend: null });
  });

  it("gives the badge only to a clear leader with enough visitors", () => {
    const mk = (a: number, b: number) => [{ id: "a", name: "A", visitors: a, visits: a, prevVisitors: 0, trend: null }, { id: "b", name: "B", visitors: b, visits: b, prevVisitors: 0, trend: null }];
    expect(popularProjectId(mk(5, 2))).toBe("a");
    expect(popularProjectId(mk(2, 1))).toBeNull();
    expect(popularProjectId(mk(4, 4))).toBeNull();
    expect(popularProjectId([])).toBeNull();
  });

  it("counts unique visitors per day, oldest first", () => {
    const d = dailyVisitors([
      { visitorKey: "x", createdAt: new Date("2026-12-30T09:00:00") },
      { visitorKey: "x", createdAt: new Date("2026-12-30T10:00:00") },
      { visitorKey: "y", createdAt: new Date("2026-12-30T11:00:00") },
      { visitorKey: "x", createdAt: new Date("2026-12-28T11:00:00") },
    ], 3, now);
    expect(d).toEqual([{ date: "2026-12-28", count: 1 }, { date: "2026-12-29", count: 0 }, { date: "2026-12-30", count: 2 }]);
  });

  it("only accepts known sources", () => {
    expect(asSource("community")).toBe("community");
    expect(asSource("evil")).toBe("profile");
  });
});
