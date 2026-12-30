import { describe, expect, it } from "vitest";
import { monthsSince, staleProjects, healthScore } from "@/lib/projectMeta";
import { cleanImpact, hasImpact } from "@/lib/impact";
import { cleanTechDetails } from "@/lib/techDetails";
import { cleanMeasures } from "@/lib/security";
import type { Project } from "@/types/project";

const now = new Date("2026-12-30T00:00:00Z");
const p = (id: string, updatedAt: string, status: Project["status"] = "Live") => ({ id, updatedAt, createdAt: "2020-01-01T00:00:00Z", status });

describe("stale project reminders", () => {
  it("finds projects untouched for six months, oldest first", () => {
    const list = [p("fresh", "2026-11-01T00:00:00Z"), p("old", "2026-03-01T00:00:00Z"), p("older", "2025-01-01T00:00:00Z")];
    expect(staleProjects(list, now).map((x) => x.id)).toEqual(["older", "old"]);
  });
  it("leaves out deprecated projects", () => {
    expect(staleProjects([p("gone", "2020-01-01T00:00:00Z", "Deprecated")], now)).toEqual([]);
  });
  it("counts whole months", () => {
    expect(monthsSince(new Date("2026-06-30T00:00:00Z"), now)).toBe(6);
    expect(monthsSince(new Date("2026-07-15T00:00:00Z"), now)).toBe(5);
  });
});

describe("form data cleaning", () => {
  it("keeps only known impact groups and trims the statement", () => {
    const i = cleanImpact({ who: ["students", "aliens"], statement: "  Helps 300 pupils  " });
    expect(i).toEqual({ who: ["students"], statement: "Helps 300 pupils" });
    expect(hasImpact(cleanImpact(null))).toBe(false);
  });
  it("drops unknown security measures", () => {
    expect(cleanMeasures(["https", "magic", "pdpa"])).toEqual(["https", "pdpa"]);
    expect(cleanMeasures("https")).toEqual([]);
  });
  it("ignores junk in tech details", () => {
    expect(cleanTechDetails({ host: "mars", database: "postgres" }).database).toBe("postgres");
    expect(cleanTechDetails({ host: "mars" }).host).toBeFalsy();
  });
});

describe("health score", () => {
  it("rises as a project is filled in", () => {
    const bare = { id: "a", name: "A", description: "", liveUrl: "", repoUrl: "", techStack: [], deploymentDate: "", status: "Live", thumbnail: null, notes: "", features: [], createdAt: "", updatedAt: "" } as unknown as Project;
    const full = { ...bare, liveUrl: "https://a.example", description: "An app", impact: { who: ["students"], statement: "x" }, securityMeasures: ["https", "login"], techDetails: { host: "vercel", monitoring: ["uptime"], backup: "auto" } } as unknown as Project;
    expect(healthScore(full)).toBeGreaterThan(healthScore(bare));
    expect(healthScore(full)).toBeLessThanOrEqual(100);
  });
});

describe("health score with odd dates", () => {
  it("never shows NaN when a project has no readable date", () => {
    const p = { id: "a", name: "A", status: "Live", deploymentDate: "", createdAt: "not a date", techStack: [] } as unknown as Project;
    expect(Number.isNaN(healthScore(p))).toBe(false);
  });
});
