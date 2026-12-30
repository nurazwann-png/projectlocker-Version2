import { describe, expect, it } from "vitest";
import { heatLevel, localDay, projectDay } from "@/lib/heatmap";

describe("heatmap days", () => {
  it("uses the local calendar day, also just after midnight", () => {
    expect(localDay(new Date(2026, 6, 1, 0, 30))).toBe("2026-07-01");
    expect(localDay(new Date(2026, 6, 1, 7, 59))).toBe("2026-07-01");
    expect(localDay(new Date(2026, 6, 1, 23, 59))).toBe("2026-07-01");
  });

  it("counts a project on its ship date, else on the local day it was made", () => {
    expect(projectDay({ deploymentDate: "2026-07-01", createdAt: "2026-11-07T12:00:00Z" })).toBe("2026-07-01");
    expect(projectDay({ deploymentDate: " 2026-07-01T00:00:00Z ", createdAt: "2026-11-07T12:00:00Z" })).toBe("2026-07-01");
    const made = new Date(2026, 10, 7, 1, 15); // 1:15 am local
    expect(projectDay({ deploymentDate: "", createdAt: made.toISOString() })).toBe("2026-11-07");
    expect(projectDay({ deploymentDate: "July 2026", createdAt: made.toISOString() })).toBe("2026-11-07");
    expect(projectDay({ deploymentDate: "2026-13-45", createdAt: made.toISOString() })).toBe("2026-11-07");
    expect(projectDay({ deploymentDate: "", createdAt: "not a date" })).toBeNull();
  });

  it("shades one step per project when numbers are small, and scales when big", () => {
    expect([0, 1, 2, 3, 4, 7].map((n) => heatLevel(n, 4))).toEqual([0, 1, 2, 3, 4, 4]);
    expect(heatLevel(1, 1)).toBe(1);
    expect([1, 5, 10, 20].map((n) => heatLevel(n, 20))).toEqual([1, 1, 2, 4]);
  });
});
