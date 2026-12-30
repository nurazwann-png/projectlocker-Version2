import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

// Every model method is a mock, created on first use.
const db = vi.hoisted(() => {
  const models = new Map<string, Record<string, unknown>>();
  const model = (name: string) => {
    if (!models.has(name)) {
      models.set(name, new Proxy({} as Record<string, unknown>, { get: (t, k: string) => (t[k] ??= vi.fn(async () => (k === "findMany" ? [] : null))) }));
    }
    return models.get(name)!;
  };
  return new Proxy({} as Record<string, unknown>, {
    get: (_t, k: string) => (k === "__reset" ? () => models.clear() : model(k)),
  }) as Record<string, Record<string, Mock>> & { __reset: () => void };
});
vi.mock("@/lib/prisma", () => ({ prisma: db }));

const session = vi.hoisted(() => ({ userId: null as string | null, isAdmin: false }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), auth: async () => ({ ...session }) }));
const jar = vi.hoisted(() => ({ vid: "" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (n === "pl_vid" && jar.vid ? { value: jar.vid } : undefined) }) }));

let ip = 0;
const post = (body: unknown, ua = "Mozilla/5.0 (Windows NT 10.0)") =>
  new Request("http://localhost/api/public/projects/p1/view", {
    method: "POST",
    headers: { "Content-Type": "application/json", "user-agent": ua, "x-forwarded-for": `10.0.0.${++ip}` },
    body: JSON.stringify(body),
  });
const ctx = { params: Promise.resolve({ projectId: "p1" }) };

beforeEach(() => {
  db.__reset();
  session.userId = null; session.isAdmin = false;
  jar.vid = "";
  db.project.findUnique.mockResolvedValue({ userId: "owner" });
});

describe("counting a project visit", () => {
  it("counts a guest on a public profile once, with a new visitor cookie, source and device", async () => {
    const { POST } = await import("@/app/api/public/projects/[projectId]/view/route");
    db.profile.findUnique.mockResolvedValue({ isPublic: true });
    const res = await POST(post({ source: "community" }, "Mozilla/5.0 (iPhone)"), ctx);
    expect(res.status).toBe(204);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/pl_vid=[\w-]{16,}/);
    expect(cookie).toMatch(/HttpOnly/i);
    const data = db.projectView.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ projectId: "p1", viewerId: null, viewerName: "Guest", source: "community", device: "mobile" });
    expect(data.visitorKey).toMatch(/^g:/);
  });

  it("counts the same visitor only once in 24 hours", async () => {
    const { POST } = await import("@/app/api/public/projects/[projectId]/view/route");
    db.profile.findUnique.mockResolvedValue({ isPublic: true });
    jar.vid = "abcdefghijklmnopqrstuv";
    db.projectView.findFirst.mockResolvedValue({ id: "earlier" });
    const res = await POST(post({ source: "profile" }), ctx);
    expect(res.status).toBe(204);
    expect(db.projectView.create).not.toHaveBeenCalled();
    expect(res.headers.get("set-cookie")).toBeNull();
    const where = db.projectView.findFirst.mock.calls[0][0].where;
    expect(where.visitorKey).toBe("g:abcdefghijklmnopqrstuv");
    expect(Date.now() - where.createdAt.gte.getTime()).toBeGreaterThan(23.9 * 3_600_000);
  });

  it("never counts the owner or an admin", async () => {
    const { POST } = await import("@/app/api/public/projects/[projectId]/view/route");
    session.userId = "owner";
    await POST(post({ source: "profile" }), ctx);
    session.userId = "boss"; session.isAdmin = true;
    await POST(post({ source: "profile" }), ctx);
    expect(db.projectView.create).not.toHaveBeenCalled();
  });

  it("doesn't count visits to a private profile without accepted access", async () => {
    const { POST } = await import("@/app/api/public/projects/[projectId]/view/route");
    db.profile.findUnique.mockResolvedValue({ isPublic: false });
    await POST(post({ source: "profile" }), ctx);
    session.userId = "stranger";
    await POST(post({ source: "community" }), ctx);
    expect(db.projectView.create).not.toHaveBeenCalled();

    db.accessRequest.findUnique.mockResolvedValue({ status: "accepted" });
    db.profile.findUnique.mockImplementation(async ({ where }: { where: { userId: string } }) =>
      where.userId === "owner" ? { isPublic: false } : { username: "friend" });
    await POST(post({ source: "community" }), ctx);
    expect(db.projectView.create.mock.calls[0][0].data).toMatchObject({ viewerId: "stranger", viewerName: "friend", visitorKey: "u:stranger", source: "community" });
  });

  it("counts share-link visits only while the link is open and belongs to the owner", async () => {
    const { POST } = await import("@/app/api/public/projects/[projectId]/view/route");
    db.shareLink.findUnique.mockResolvedValue({ userId: "owner", status: "closed" });
    await POST(post({ source: "link", token: "t1" }), ctx);
    db.shareLink.findUnique.mockResolvedValue({ userId: "someone-else", status: "active" });
    await POST(post({ source: "link", token: "t1" }), ctx);
    expect(db.projectView.create).not.toHaveBeenCalled();
    db.shareLink.findUnique.mockResolvedValue({ userId: "owner", status: "active" });
    await POST(post({ source: "community", token: "t1" }), ctx);
    expect(db.projectView.create.mock.calls[0][0].data.source).toBe("link");
  });
});

describe("who can see the numbers", () => {
  it("only the owner sees rankings and details", async () => {
    const popular = await import("@/app/api/projects/popular/route");
    expect((await popular.GET(new Request("http://localhost/api/projects/popular"))).status).toBe(401);
    const views = await import("@/app/api/projects/[id]/views/route");
    session.userId = "stranger";
    expect((await views.GET(new Request("http://localhost/x"), { params: Promise.resolve({ id: "p1" }) })).status).toBe(403);
  });

  it("ranks the owner's projects and names members, never guests", async () => {
    session.userId = "owner";
    const now = Date.now();
    db.project.findMany.mockResolvedValue([{ id: "p1", title: "Alpha" }, { id: "p2", title: "Beta" }]);
    db.projectView.findMany.mockResolvedValue([
      { projectId: "p2", visitorKey: "g:a", viewerId: null, viewerName: "Guest", createdAt: new Date(now - 1000) },
      { projectId: "p2", visitorKey: "g:b", viewerId: null, viewerName: "Guest", createdAt: new Date(now - 2000) },
      { projectId: "p2", visitorKey: "u:m", viewerId: "m", viewerName: "mem", createdAt: new Date(now - 3000) },
      { projectId: "p1", visitorKey: "g:a", viewerId: null, viewerName: "Guest", createdAt: new Date(now - 4000) },
    ]);
    const popular = await import("@/app/api/projects/popular/route");
    const body = await (await popular.GET(new Request("http://localhost/api/projects/popular?days=7"))).json();
    expect(body.projects.map((p: { name: string; visitors: number }) => [p.name, p.visitors])).toEqual([["Beta", 3], ["Alpha", 1]]);
    expect(body.totals.visitors).toBe(3);

    const views = await import("@/app/api/projects/[id]/views/route");
    db.project.findUnique.mockResolvedValue({ userId: "owner" });
    db.projectView.findMany.mockResolvedValue([
      { viewerName: "Guest", viewerId: null, visitorKey: "g:a", source: "link", device: "mobile", createdAt: new Date() },
      { viewerName: "mem", viewerId: "m", visitorKey: "u:m", source: "community", device: "desktop", createdAt: new Date() },
    ]);
    const d = await (await views.GET(new Request("http://localhost/x"), { params: Promise.resolve({ id: "p1" }) })).json();
    expect(d).toMatchObject({ totalViews: 2, uniqueViewers: 2, guests: 1, sources: { link: 1, community: 1, profile: 0 }, devices: { mobile: 1, desktop: 1 } });
    expect(d.viewers.map((v: { viewerName: string }) => v.viewerName)).toEqual(["mem"]);
    expect(d.daily).toHaveLength(30);
  });
});

describe("analytics page data", () => {
  it("is only for signed-in owners", async () => {
    const { GET } = await import("@/app/api/analytics/route");
    expect((await GET(new Request("http://localhost/api/analytics?days=30"))).status).toBe(401);
  });
});
