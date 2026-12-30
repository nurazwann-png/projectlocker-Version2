import { beforeEach, describe, expect, it, vi } from "vitest";

// A fake database: every test sets what each call returns. Nothing touches the real one.
const db = vi.hoisted(() => {
  const fn = () => vi.fn();
  return {
    user: { findUnique: fn(), update: fn(), count: fn() },
    project: { findUnique: fn(), findMany: fn(), create: fn(), count: fn() },
    achievement: { create: fn(), count: fn(), findMany: fn() },
    achievementFile: { aggregate: fn(), findMany: fn(), count: fn() },
    shareLink: { findUnique: fn(), update: fn(), count: fn() },
    shareView: { create: fn(), deleteMany: fn() },
    profile: { findUnique: fn() },
    errorLog: { create: fn(), findFirst: fn(), update: fn(), count: fn(), deleteMany: fn() },
    maintenanceRun: { findFirst: fn(), create: fn() },
  };
});
vi.mock("@/lib/prisma", () => ({ prisma: db }));

const session = vi.hoisted(() => ({ userId: null as string | null, isAdmin: false }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), auth: async () => ({ ...session }) }));
vi.mock("@/lib/portfolio", async (orig) => ({
  ...(await orig<typeof import("@/lib/portfolio")>()),
  loadPublicProfile: async () => ({ username: "owner" }),
  loadPublicProjects: async () => [],
  displayNameFor: async () => "Owner",
  loadPublicEvidence: async () => [],
}));
vi.mock("@vercel/blob", () => ({ list: vi.fn(async () => ({ blobs: [], hasMore: false })), del: vi.fn() }));

const json = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  session.userId = null; session.isAdmin = false;
});

describe("login", () => {
  it("signs in with the right password and sets the session cookie", async () => {
    const { hashPassword } = await import("@/lib/auth");
    db.user.findUnique.mockResolvedValue({ id: "u1", email: "a@b.my", name: "A", appearance: null, passwordHash: await hashPassword("Betul-123!"), failedLogins: 0, lockedUntil: null, sessionVersion: 0 });
    const { POST } = await import("@/app/api/auth/login/route");
    const res = await POST(json({ email: "A@B.my", password: "Betul-123!" }, { "x-forwarded-for": "10.0.0.1" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/pl_session=/);
  });

  it("refuses a wrong password and counts the attempt", async () => {
    const { hashPassword } = await import("@/lib/auth");
    db.user.findUnique.mockResolvedValue({ id: "u1", email: "a@b.my", passwordHash: await hashPassword("Betul-123!"), failedLogins: 2, lockedUntil: null, sessionVersion: 0 });
    const { POST } = await import("@/app/api/auth/login/route");
    const res = await POST(json({ email: "a@b.my", password: "salah" }, { "x-forwarded-for": "10.0.0.2" }));
    expect(res.status).toBe(401);
    expect(db.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: { failedLogins: 3 } }));
  });

  it("keeps a locked account locked", async () => {
    db.user.findUnique.mockResolvedValue({ id: "u1", email: "a@b.my", passwordHash: "x", failedLogins: 0, lockedUntil: new Date(Date.now() + 60_000) });
    const { POST } = await import("@/app/api/auth/login/route");
    const res = await POST(json({ email: "a@b.my", password: "anything" }, { "x-forwarded-for": "10.0.0.3" }));
    expect(res.status).toBe(423);
  });
});

describe("saving a project", () => {
  it("needs a signed-in user", async () => {
    const { POST } = await import("@/app/api/projects/route");
    expect((await POST(json({ title: "X" }))).status).toBe(401);
  });
  it("always saves it under the signed-in user", async () => {
    session.userId = "me";
    db.project.create.mockImplementation(async ({ data }: { data: object }) => ({ id: "p1", ...data }));
    const { POST } = await import("@/app/api/projects/route");
    const res = await POST(json({ title: "X", userId: "someone-else" }));
    expect(res.status).toBe(201);
    expect(db.project.create.mock.calls[0][0].data.userId).toBe("me");
  });
});

describe("saving an achievement (upload limit)", () => {
  const body = {
    title: "T", award: "Emas", year: 2025, level: "Daerah",
    files: [{ url: "https://s.public.blob.vercel-storage.com/me/achievements/a.webp", pathname: "me/achievements/a.webp", name: "a.webp", contentType: "image/webp", size: 2_000_000 }],
  };
  it("refuses when the user's storage is full", async () => {
    session.userId = "me";
    db.project.findUnique.mockResolvedValue({ userId: "me" });
    db.achievementFile.aggregate.mockResolvedValue({ _sum: { size: 499 * 1024 * 1024 } });
    const { POST } = await import("@/app/api/projects/[id]/achievements/route");
    const res = await POST(json(body), { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(413);
    expect(db.achievement.create).not.toHaveBeenCalled();
  });
  it("saves when there is room, with the public switch", async () => {
    session.userId = "me";
    db.project.findUnique.mockResolvedValue({ userId: "me" });
    db.achievementFile.aggregate.mockResolvedValue({ _sum: { size: 0 } });
    db.achievement.create.mockResolvedValue({ id: "a1" });
    const { POST } = await import("@/app/api/projects/[id]/achievements/route");
    const res = await POST(json({ ...body, isPublic: true }), { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(201);
    expect(db.achievement.create.mock.calls[0][0].data.isPublic).toBe(true);
  });
});

describe("share links", () => {
  const get = async (token: string, ua = "Mozilla/5.0 (iPhone)") => {
    const { GET } = await import("@/app/api/public/share/[token]/route");
    return GET(new Request(`http://localhost/api/public/share/${token}`, { headers: { "user-agent": ua } }), { params: Promise.resolve({ token }) });
  };
  it("is closed when the owner closed it", async () => {
    db.shareLink.findUnique.mockResolvedValue({ id: "L", userId: "owner", status: "closed" });
    expect((await get("tok")).status).toBe(403);
  });
  it("counts a visitor's visit, with the device", async () => {
    db.shareLink.findUnique.mockResolvedValue({ id: "L", userId: "owner", status: "active" });
    const res = await get("tok");
    expect(res.status).toBe(200);
    expect(db.shareView.create).toHaveBeenCalledWith({ data: { linkId: "L", userId: "owner", device: "mobile" } });
    expect((await res.json()).evidence).toEqual([]);
  });
  it("doesn't count the owner's own visit", async () => {
    session.userId = "owner";
    db.shareLink.findUnique.mockResolvedValue({ id: "L", userId: "owner", status: "active" });
    await get("tok");
    expect(db.shareView.create).not.toHaveBeenCalled();
    expect(db.shareLink.update).not.toHaveBeenCalled();
  });
});

describe("weekly check", () => {
  it("won't run without the cron secret", async () => {
    process.env.CRON_SECRET = "s3cret";
    const { GET } = await import("@/app/api/cron/weekly/route");
    expect((await GET(new Request("http://localhost/api/cron/weekly"))).status).toBe(401);
    expect((await GET(new Request("http://localhost/api/cron/weekly", { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
  });
  it("only lets admins run it by hand", async () => {
    session.userId = "u";
    const { POST } = await import("@/app/api/cron/weekly/route");
    expect((await POST(new Request("http://localhost/api/cron/weekly?dry=1", { method: "POST" }))).status).toBe(403);
  });
  it("a preview run reports without deleting anything", async () => {
    process.env.CRON_SECRET = "s3cret";
    for (const t of [db.user, db.project, db.achievement, db.achievementFile, db.shareLink]) t.count.mockResolvedValue(3);
    db.maintenanceRun.findFirst.mockResolvedValue(null);
    db.achievementFile.findMany.mockResolvedValue([]);
    const { GET } = await import("@/app/api/cron/weekly/route");
    const res = await GET(new Request("http://localhost/api/cron/weekly?dry=1", { headers: { authorization: "Bearer s3cret" } }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.problems).toEqual([]);
    expect(db.maintenanceRun.create).not.toHaveBeenCalled();
    expect(db.errorLog.deleteMany).not.toHaveBeenCalled();
  });
});

describe("ended sessions", () => {
  it("drops the old cookie when the session is no longer valid", async () => {
    const { GET } = await import("@/app/api/auth/me/route");
    const res = await GET();
    expect((await res.json()).user).toBeNull();
    expect(res.headers.get("set-cookie")).toMatch(/pl_session=;.*Max-Age=0/i);
  });
  it("keeps the cookie for a signed-in user", async () => {
    session.userId = "u1";
    db.user.findUnique.mockResolvedValue({ id: "u1", email: "a@b.my", name: "A", appearance: null });
    const { GET } = await import("@/app/api/auth/me/route");
    const res = await GET();
    expect((await res.json()).user.id).toBe("u1");
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});
