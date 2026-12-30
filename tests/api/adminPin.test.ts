import { beforeEach, describe, expect, it, vi } from "vitest";

// The database is unreachable here, so the limiter uses its memory fallback.
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: () => Promise.reject(new Error("offline")) } }));

let n = 0;
const pinReq = (pin: string, ip = `10.9.0.${++n}`) =>
  new Request("http://localhost/api/admin/verify-pin", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ pin }),
  });

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.stubEnv("ADMIN_PASSWORD", "");
  vi.stubEnv("ADMIN_PIN", "4821");
  vi.stubEnv("AUTH_SECRET", "x".repeat(40));
});

describe("admin password", () => {
  it("uses ADMIN_PASSWORD, and the old ADMIN_PIN when that isn't set", async () => {
    const { pinIsRight } = await import("@/lib/adminPin");
    expect(pinIsRight("4821")).toBe(true); // only ADMIN_PIN set
    vi.stubEnv("ADMIN_PASSWORD", "long admin passphrase 2026");
    expect(pinIsRight("4821")).toBe(false);
    expect(pinIsRight("long admin passphrase 2026")).toBe(true);
  });

  it("returns an expiring token, never the PIN", async () => {
    const { POST } = await import("@/app/api/admin/verify-pin/route");
    const res = await POST(pinReq("4821"));
    expect(res.status).toBe(200);
    const { token } = await res.json();
    expect(token).not.toContain("4821");
    const { adminTokenIsValid } = await import("@/lib/adminPin");
    expect(adminTokenIsValid(token)).toBe(true);
    expect(adminTokenIsValid(token, Date.now() + 9 * 3600_000)).toBe(false); // expired after 8 h
    expect(adminTokenIsValid("4821")).toBe(false); // the raw PIN is not a token
    expect(adminTokenIsValid(token.slice(0, -2) + "xx")).toBe(false); // tampered
    vi.stubEnv("ADMIN_PIN", "9999");
    expect(adminTokenIsValid(token)).toBe(false); // changing the PIN ends PIN sign-ins
  });

  it("locks one device after 5 wrong PINs, even for the right one", async () => {
    const { POST } = await import("@/app/api/admin/verify-pin/route");
    for (let i = 0; i < 5; i++) expect((await POST(pinReq("0000", "10.8.0.1"))).status).toBe(401);
    expect((await POST(pinReq("4821", "10.8.0.1"))).status).toBe(429);
    expect((await POST(pinReq("4821", "10.8.0.2"))).status).toBe(200); // other devices still fine
  });

  it("closes PIN sign-in for the day after 10 wrong PINs across the site", async () => {
    const { POST } = await import("@/app/api/admin/verify-pin/route");
    for (let i = 0; i < 10; i++) expect((await POST(pinReq(String(1000 + i)))).status).toBe(401);
    expect((await POST(pinReq("4821"))).status).toBe(429);
  });

  it("admin routes accept the token, not the PIN", async () => {
    vi.doMock("@/lib/auth", () => ({ auth: async () => ({ userId: null, isAdmin: false }) }));
    const { adminActor } = await import("@/lib/adminAuth");
    const { issueAdminToken } = await import("@/lib/adminPin");
    const req = (v: string) => new Request("http://localhost/api/admin/log", { headers: { "x-admin-pin": v } });
    expect(await adminActor(req("4821"))).toBeNull();
    expect(await adminActor(req(issueAdminToken()))).toBe("PIN");
  });
});
