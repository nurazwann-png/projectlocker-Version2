import { beforeEach, describe, expect, it, vi } from "vitest";

// A fake database: every test sets what each call returns. Nothing touches the real one.
const db = vi.hoisted(() => {
  const fn = () => vi.fn();
  return {
    user: { findUnique: fn(), update: fn(), count: fn(), findMany: fn() },
    project: { findUnique: fn(), findMany: fn(), create: fn(), count: fn() },
    achievement: { create: fn(), count: fn(), findMany: fn() },
    achievementFile: { aggregate: fn(), findMany: fn(), count: fn() },
    shareLink: { findUnique: fn(), update: fn(), count: fn() },
    shareView: { create: fn(), deleteMany: fn() },
    profile: { findUnique: fn(), findMany: fn(), upsert: fn() },
    accessRequest: { findUnique: fn(), upsert: fn(), update: fn(), delete: fn(), findMany: fn() },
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
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string }[] }));
vi.mock("@/lib/mailer", async (orig) => ({ ...(await orig<typeof import("@/lib/mailer")>()), sendMail: async (m: { to: string; subject: string }) => { mail.sent.push(m); } }));
vi.mock("@vercel/blob", () => ({ list: vi.fn(async () => ({ blobs: [], hasMore: false })), del: vi.fn() }));

const json = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  session.userId = null; session.isAdmin = false;
  mail.sent = [];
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

describe("access requests", () => {
  const params = (username: string) => ({ params: Promise.resolve({ username }) });
  const owner = { userId: "owner1" };

  it("lets a member whose request was accepted see the profile, but not one still waiting", async () => {
    const { GET } = await import("@/app/api/public/[username]/profile/route");
    session.userId = "visitor";
    db.profile.findUnique.mockResolvedValue(owner);
    db.accessRequest.findUnique.mockResolvedValue({ status: "pending" });
    expect((await GET(new Request("http://localhost/x"), params("owner"))).status).toBe(403);
    db.accessRequest.findUnique.mockResolvedValue({ status: "accepted" });
    expect((await GET(new Request("http://localhost/x"), params("owner"))).status).toBe(200);
    db.accessRequest.findUnique.mockResolvedValue({ status: "rejected" });
    expect((await GET(new Request("http://localhost/x"), params("owner"))).status).toBe(403);
  });

  it("sends a request and emails the owner", async () => {
    const { POST } = await import("@/app/api/access/user/[username]/route");
    session.userId = "visitor";
    db.profile.findUnique.mockResolvedValue(owner);
    db.accessRequest.findUnique.mockResolvedValue(null);
    db.accessRequest.upsert.mockResolvedValue({ status: "pending", decidedAt: null });
    db.user.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
      where.id === "owner1" ? { email: "owner@x.my", name: "Owner" } : { name: "Visitor" });
    const res = await POST(new Request("http://localhost/x", { method: "POST" }), params("owner"));
    expect((await res.json()).status).toBe("pending");
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe("owner@x.my");
    expect(mail.sent[0].subject).toContain("Visitor");
  });

  it("needs a sign-in, and you can't request your own portfolio", async () => {
    const { POST } = await import("@/app/api/access/user/[username]/route");
    expect((await POST(new Request("http://localhost/x", { method: "POST" }), params("owner"))).status).toBe(401);
    session.userId = "owner1";
    db.profile.findUnique.mockResolvedValue(owner);
    const res = await POST(new Request("http://localhost/x", { method: "POST" }), params("owner"));
    expect((await res.json()).status).toBe("owner");
    expect(db.accessRequest.upsert).not.toHaveBeenCalled();
  });

  it("makes a rejected member wait 30 days before asking again", async () => {
    const { POST } = await import("@/app/api/access/user/[username]/route");
    session.userId = "visitor";
    db.profile.findUnique.mockResolvedValue(owner);
    db.accessRequest.findUnique.mockResolvedValue({ status: "rejected", decidedAt: new Date(Date.now() - 5 * 86_400_000) });
    const res = await POST(new Request("http://localhost/x", { method: "POST" }), params("owner"));
    expect(res.status).toBe(409);
    expect(db.accessRequest.upsert).not.toHaveBeenCalled();

    db.accessRequest.findUnique.mockResolvedValue({ status: "rejected", decidedAt: new Date(Date.now() - 31 * 86_400_000) });
    db.accessRequest.upsert.mockResolvedValue({ status: "pending", decidedAt: null });
    db.user.findUnique.mockResolvedValue({ email: "o@x.my", name: "O" });
    expect((await POST(new Request("http://localhost/x", { method: "POST" }), params("owner"))).status).toBe(200);
  });

  it("only the owner can answer, and accepting emails the requester", async () => {
    const { PATCH } = await import("@/app/api/access/requests/[id]/route");
    const req = (action: string) => new Request("http://localhost/x", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const p = { params: Promise.resolve({ id: "r1" }) };
    db.accessRequest.findUnique.mockResolvedValue({ id: "r1", ownerId: "owner1", requesterId: "visitor", status: "pending" });

    session.userId = "someone-else";
    expect((await PATCH(req("accept"), p)).status).toBe(404);
    expect(db.accessRequest.update).not.toHaveBeenCalled();

    session.userId = "owner1";
    db.user.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
      where.id === "visitor" ? { email: "v@x.my", name: "Visitor" } : { name: "Owner" });
    db.profile.findUnique.mockResolvedValue({ username: "owner" });
    expect((await (await PATCH(req("accept"), p)).json()).status).toBe("accepted");
    expect(mail.sent.map((m) => m.to)).toEqual(["v@x.my"]);

    mail.sent = [];
    expect((await (await PATCH(req("reject"), p)).json()).status).toBe("rejected");
    expect(mail.sent).toHaveLength(0);
  });
});

describe("public and private profiles", () => {
  const params = { params: Promise.resolve({ username: "owner" }) };

  it("anyone, even signed out, can open a public profile; a private one stays closed", async () => {
    const { GET } = await import("@/app/api/public/[username]/profile/route");
    db.profile.findUnique.mockResolvedValue({ userId: "owner1", isPublic: true });
    const open = await GET(new Request("http://localhost/x"), params);
    expect(open.status).toBe(200);
    expect((await open.json()).isPublic).toBe(true);

    db.profile.findUnique.mockResolvedValue({ userId: "owner1", isPublic: false });
    db.accessRequest.findUnique.mockResolvedValue(null);
    expect((await GET(new Request("http://localhost/x"), params)).status).toBe(403);
  });

  it("saves the Public switch, and only as true/false", async () => {
    const { PUT } = await import("@/app/api/profile/route");
    session.userId = "owner1";
    const put = (body: unknown) => new Request("http://localhost/api/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    expect((await PUT(put({ isPublic: "yes" }))).status).toBe(400);
    db.profile.upsert.mockResolvedValue({ isPublic: true });
    expect((await PUT(put({ isPublic: true }))).status).toBe(200);
    expect(db.profile.upsert.mock.calls[0][0].update).toEqual({ isPublic: true });
  });

  it("community shows each member as public or private, with what the viewer can do", async () => {
    const { GET } = await import("@/app/api/community/route");
    expect((await GET()).status).toBe(401);
    session.userId = "me";
    db.profile.findMany.mockResolvedValue([
      { userId: "me", username: "me", bio: null, avatarUrl: null, isPublic: false },
      { userId: "a", username: "pub", bio: null, avatarUrl: null, isPublic: true },
      { userId: "b", username: "closed", bio: null, avatarUrl: null, isPublic: false },
      { userId: "c", username: "asked", bio: null, avatarUrl: null, isPublic: false },
      { userId: "d", username: "friend", bio: null, avatarUrl: null, isPublic: false },
    ]);
    db.project.count.mockResolvedValue(0);
    db.user.findMany.mockResolvedValue([{ id: "b", name: "Bee" }]);
    db.accessRequest.findMany.mockResolvedValue([{ ownerId: "c", status: "pending" }, { ownerId: "d", status: "accepted" }]);
    const rows = await (await GET()).json();
    expect(rows.map((r: { username: string; access: string }) => `${r.username}:${r.access}`)).toEqual([
      "me:self", "pub:public", "closed:private", "asked:pending", "friend:accepted",
    ]);
    expect(rows[2].name).toBe("Bee");
  });
});
