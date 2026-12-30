import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

// A fake database where every model method is a mock, created on first use.
const db = vi.hoisted(() => {
  const models = new Map<string, Record<string, unknown>>();
  const model = (name: string) => {
    if (!models.has(name)) {
      const fns: Record<string, unknown> = {};
      models.set(name, new Proxy(fns, { get: (t, k: string) => (t[k] ??= vi.fn(async () => (k.startsWith("find") && k !== "findUnique" ? [] : null))) }));
    }
    return models.get(name)!;
  };
  return new Proxy({} as Record<string, unknown>, {
    get: (_t, k: string) => {
      if (k === "$transaction") return async (ops: Promise<unknown>[]) => Promise.all(ops);
      if (k === "$queryRaw") return (model("raw").query as Mock);
      if (k === "__reset") return () => models.clear();
      return model(k);
    },
  }) as Record<string, Record<string, Mock>> & { __reset: () => void; $queryRaw: Mock };
});
vi.mock("@/lib/prisma", () => ({ prisma: db }));

const session = vi.hoisted(() => ({ userId: null as string | null, isAdmin: false }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), auth: async () => ({ ...session }) }));
const blob = vi.hoisted(() => ({ del: vi.fn(async () => {}) }));
vi.mock("@vercel/blob", () => ({ del: blob.del, list: vi.fn(async () => ({ blobs: [], hasMore: false })) }));
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string }[] }));
vi.mock("@/lib/mailer", async (orig) => ({ ...(await orig<typeof import("@/lib/mailer")>()), sendMail: async (m: { to: string; subject: string }) => { mail.sent.push(m); } }));

const req = (method = "GET", body?: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/admin/x", { method, headers: { "Content-Type": "application/json", ...headers }, body: body ? JSON.stringify(body) : undefined });
const params = (userId: string) => ({ params: Promise.resolve({ userId }) });

beforeEach(() => {
  db.__reset();
  blob.del.mockClear();
  mail.sent = [];
  session.userId = null; session.isAdmin = false;
  process.env.ADMIN_PIN = "4321";
  process.env.ADMIN_EMAIL = "boss@x.my";
});

function asAdmin() {
  session.userId = "admin1"; session.isAdmin = true;
  db.user.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
    where.id === "admin1" ? { id: "admin1", email: "boss@x.my", name: "Boss" }
    : where.id === "m1" ? { id: "m1", email: "member@x.my", name: "Member" }
    : where.id === "a2" ? { id: "a2", email: "boss@x.my", name: "Boss" }
    : null);
}

describe("admin access", () => {
  it("refuses everyone who isn't an admin, and accepts a PIN sign-in token only", async () => {
    const { GET } = await import("@/app/api/admin/members/route");
    expect((await GET(req())).status).toBe(403);
    session.userId = "someone";
    expect((await GET(req())).status).toBe(403);
    expect((await GET(req("GET", undefined, { "x-admin-pin": "0000" }))).status).toBe(403);
    db.user.findMany.mockResolvedValue([]);
    db.$queryRaw.mockResolvedValue([]);
    // the raw PIN is no longer accepted; only the expiring token from /api/admin/verify-pin
    expect((await GET(req("GET", undefined, { "x-admin-pin": "4321" }))).status).toBe(403);
    process.env.AUTH_SECRET ??= "t".repeat(40);
    const { issueAdminToken } = await import("@/lib/adminPin");
    expect((await GET(req("GET", undefined, { "x-admin-pin": issueAdminToken() }))).status).toBe(200);
  });
});

describe("members list", () => {
  it("shows every account with storage, lock and profile details", async () => {
    asAdmin();
    const { GET } = await import("@/app/api/admin/members/route");
    db.user.findMany.mockResolvedValue([
      { id: "m1", name: "Member", email: "member@x.my", createdAt: new Date(), lastLoginAt: null, lockedUntil: new Date(Date.now() + 60_000), failedLogins: 0 },
      { id: "m2", name: "No profile", email: "np@x.my", createdAt: new Date(), lastLoginAt: new Date(), lockedUntil: null, failedLogins: 2 },
    ]);
    db.profile.findMany.mockResolvedValue([{ userId: "m1", username: "mem", avatarUrl: null, isPublic: true }]);
    db.project.groupBy.mockResolvedValue([{ userId: "m1", _count: { id: 3 } }]);
    db.achievement.groupBy.mockResolvedValue([]);
    db.shareLink.groupBy.mockResolvedValue([]);
    db.$queryRaw.mockResolvedValue([{ userId: "m1", bytes: BigInt(2048) }]);
    const { members } = await (await GET(req())).json();
    expect(members[0]).toMatchObject({ username: "mem", isPublic: true, locked: true, projects: 3, storageBytes: 2048 });
    expect(members[1]).toMatchObject({ username: null, locked: false, projects: 0, storageBytes: 0 });
  });
});

describe("member actions", () => {
  it("unlocks, signs out devices and emails a reset link, logging each", async () => {
    asAdmin();
    const { POST } = await import("@/app/api/admin/members/[userId]/route");
    expect((await POST(req("POST", { action: "unlock" }), params("m1"))).status).toBe(200);
    expect(db.user.update).toHaveBeenLastCalledWith({ where: { id: "m1" }, data: { failedLogins: 0, lockedUntil: null } });
    expect((await POST(req("POST", { action: "signout" }), params("m1"))).status).toBe(200);
    expect(db.user.update).toHaveBeenLastCalledWith({ where: { id: "m1" }, data: { sessionVersion: { increment: 1 } } });
    expect((await POST(req("POST", { action: "reset" }), params("m1"))).status).toBe(200);
    expect(mail.sent.map((m) => m.to)).toEqual(["member@x.my"]);
    expect(db.adminAction.create.mock.calls.map((c) => c[0].data.action)).toEqual(["member.unlock", "member.signout", "member.reset"]);
    expect(db.adminAction.create.mock.calls[0][0].data.actor).toBe("boss@x.my");
    expect((await POST(req("POST", { action: "explode" }), params("m1"))).status).toBe(400);
  });

  it("deletes everything a member stored, including their own uploaded files only", async () => {
    asAdmin();
    const { DELETE } = await import("@/app/api/admin/members/[userId]/route");
    db.profile.findUnique.mockResolvedValue({ avatarUrl: "https://abc.public.blob.vercel-storage.com/a.jpg", coverUrl: null });
    db.project.findMany.mockResolvedValue([{ id: "p1", coverImage: "https://abc.public.blob.vercel-storage.com/c.jpg" }]);
    db.achievement.findMany.mockResolvedValue([{ id: "a1", files: [
      { url: "https://abc.public.blob.vercel-storage.com/f.pdf", thumbUrl: null },
      { url: "https://www.youtube.com/watch?v=x", thumbUrl: "https://i.ytimg.com/vi/x/hq.jpg" },
    ] }]);
    db.shareLink.findMany.mockResolvedValue([{ id: "s1" }]);
    const res = await DELETE(req("DELETE"), params("m1"));
    expect(res.status).toBe(200);
    for (const [model, fn] of [["user", "deleteMany"], ["profile", "deleteMany"], ["achievement", "deleteMany"], ["shareLink", "deleteMany"], ["shareView", "deleteMany"], ["accessRequest", "deleteMany"], ["passwordResetToken", "deleteMany"], ["project", "deleteMany"]] as const) {
      expect(db[model][fn], `${model}.${fn}`).toHaveBeenCalled();
    }
    expect(blob.del).toHaveBeenCalledWith([
      "https://abc.public.blob.vercel-storage.com/a.jpg",
      "https://abc.public.blob.vercel-storage.com/c.jpg",
      "https://abc.public.blob.vercel-storage.com/f.pdf",
    ]);
    const log = db.adminAction.create.mock.calls[0][0].data;
    expect(log).toMatchObject({ action: "member.delete", target: "member@x.my", detail: { projects: 1, achievements: 1, blobs: 3 } });
  });

  it("won't delete an admin account", async () => {
    asAdmin();
    const { DELETE } = await import("@/app/api/admin/members/[userId]/route");
    expect((await DELETE(req("DELETE"), params("a2"))).status).toBe(400);
    expect(db.user.deleteMany).not.toHaveBeenCalled();
  });
});

describe("announcements", () => {
  it("only admins post; members see the ones still showing", async () => {
    const admin = await import("@/app/api/admin/announcements/route");
    expect((await admin.POST(req("POST", { message: "Hi" }))).status).toBe(403);
    asAdmin();
    expect((await admin.POST(req("POST", { message: "   " }))).status).toBe(400);
    db.announcement.create.mockImplementation(async ({ data }: { data: unknown }) => data);
    const posted = await (await admin.POST(req("POST", { message: "Down on Friday", tone: "warning", days: 3 }))).json();
    expect(posted).toMatchObject({ message: "Down on Friday", tone: "warning", createdBy: "boss@x.my" });
    expect(new Date(posted.endsAt).getTime()).toBeGreaterThan(Date.now() + 2.9 * 86_400_000);

    const pub = await import("@/app/api/announcement/route");
    session.userId = null; session.isAdmin = false;
    expect(await (await pub.GET()).json()).toEqual([]);
  });
});

describe("weekly growth counts", () => {
  it("puts each date in the right week and ignores older ones", async () => {
    const { weeklyCounts } = await import("@/lib/adminStats");
    const now = new Date("2026-12-30T12:00:00Z");
    const day = 86_400_000;
    const weeks = weeklyCounts([new Date(now.getTime() - day), new Date(now.getTime() - 2 * day), new Date(now.getTime() - 8 * day), new Date(now.getTime() - 200 * day)], now, 12);
    expect(weeks).toHaveLength(12);
    expect(weeks[11].count).toBe(2);
    expect(weeks[10].count).toBe(1);
    expect(weeks.reduce((n, w) => n + w.count, 0)).toBe(3);
  });
});
