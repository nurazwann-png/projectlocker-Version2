import { describe, expect, it } from "vitest";
import { asPeriod, asTimeZone, dayIn, fillSeries, trendPct } from "@/lib/analytics";

describe("analytics helpers", () => {
  it("accepts only the offered periods and real time zones", () => {
    expect([7, 30, 90, 365].map(asPeriod)).toEqual([7, 30, 90, 365]);
    expect(asPeriod("1000")).toBe(30);
    expect(asPeriod(null)).toBe(30);
    expect(asTimeZone("Asia/Kuching")).toBe("Asia/Kuching");
    expect(asTimeZone("Mars/Olympus")).toBe("Asia/Kuala_Lumpur");
    expect(asTimeZone("'; drop table x; --")).toBe("Asia/Kuala_Lumpur");
  });

  it("works out the change in percent", () => {
    expect(trendPct(14, 6)).toBe(133);
    expect(trendPct(8, 10)).toBe(-20);
    expect(trendPct(5, 0)).toBeNull();
  });

  it("uses the local day, even just after midnight", () => {
    // 30 Dec 00:30 in Malaysia is still 29 Dec in UTC
    expect(dayIn(new Date("2026-12-29T16:30:00Z"), "Asia/Kuala_Lumpur")).toBe("2026-12-30");
  });

  it("fills every day up to today with zeros where nothing happened", () => {
    const now = new Date("2026-12-30T04:00:00Z"); // 12 pm in Malaysia
    const s = fillSeries([{ day: "2026-12-30", count: 3 }, { day: "2026-12-28", count: 1 }, { day: "2026-11-01", count: 9 }], 7, "Asia/Kuala_Lumpur", now);
    expect(s).toHaveLength(7);
    expect(s[0].start).toBe("2026-12-24");
    expect(s.at(-1)).toEqual({ start: "2026-12-30", count: 3 });
    expect(s.reduce((n, p) => n + p.count, 0)).toBe(4);
  });

  it("groups a year into Monday weeks", () => {
    const now = new Date("2026-12-30T04:00:00Z"); // a Wednesday
    const s = fillSeries([{ day: "2026-12-28", count: 2 }, { day: "2026-12-30", count: 1 }, { day: "2026-12-27", count: 5 }], 365, "Asia/Kuala_Lumpur", now);
    expect(s).toHaveLength(53);
    expect(s.at(-1)).toEqual({ start: "2026-12-28", count: 3 });
    expect(s.at(-2)).toEqual({ start: "2026-12-21", count: 5 });
  });
});
