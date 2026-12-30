import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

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
const raw = vi.hoisted(() => ({ exec: [] as unknown[][] }));
vi.mock("@/lib/prisma", () => ({
  prisma: new Proxy(db, {
    get: (t, k: string) => (k === "$executeRaw" ? (...args: unknown[]) => { raw.exec.push(args); return Promise.resolve(1); } : t[k]),
  }),
}));
const jar = vi.hoisted(() => ({ vid: "" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (n === "pl_vid" && jar.vid ? { value: jar.vid } : undefined) }) }));
const session = vi.hoisted(() => ({ userId: null as string | null, isAdmin: false }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), auth: async () => ({ ...session }) }));

let ip = 0;
const post = (body: unknown) =>
  new Request("http://localhost/api/public/comments/p1", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": `10.1.0.${++ip}` },
    body: JSON.stringify(body),
  });
const ctx = { params: Promise.resolve({ projectId: "p1" }) };

beforeEach(() => {
  db.__reset();
  raw.exec = []; jar.vid = "";
  session.userId = null; session.isAdmin = false;
  db.project.findUnique.mockResolvedValue({ id: "p1", userId: "owner" });
  db.comment.create.mockImplementation(async ({ data }: { data: unknown }) => data);
});

describe("project notes", () => {
  it("are never sent to visitors, locked or not", async () => {
    const { loadPublicProjects } = await import("@/lib/portfolio");
    db.project.findMany.mockResolvedValue([{ id: "p1", title: "A", notesLocked: false }, { id: "p2", title: "B", notesLocked: true }]);
    const list = await loadPublicProjects("owner");
    expect(list.every((p) => p.notes === null)).toBe(true);
    expect(db.project.findMany.mock.calls[0][0].select.notes).toBeUndefined();
  });
});

describe("comments", () => {
  it("are refused on a private profile without access", async () => {
    const { POST } = await import("@/app/api/public/comments/[projectId]/route");
    db.profile.findUnique.mockResolvedValue({ isPublic: false });
    expect((await POST(post({ authorName: "Guest", body: "hi" }), ctx)).status).toBe(403);
    session.userId = "stranger";
    expect((await POST(post({ authorName: "x", body: "hi" }), ctx)).status).toBe(403);
    db.shareLink.findUnique.mockResolvedValue({ userId: "owner", status: "closed" });
    session.userId = null;
    expect((await POST(post({ authorName: "Guest", body: "hi", token: "t" }), ctx)).status).toBe(403);
    db.shareLink.findUnique.mockResolvedValue({ userId: "someone-else", status: "active" });
    expect((await POST(post({ authorName: "Guest", body: "hi", token: "t" }), ctx)).status).toBe(403);
    expect(db.comment.create).not.toHaveBeenCalled();
  });

  it("are accepted from a guest with an open share link, and from accepted members", async () => {
    const { POST } = await import("@/app/api/public/comments/[projectId]/route");
    db.profile.findUnique.mockResolvedValue({ isPublic: false });
    db.shareLink.findUnique.mockResolvedValue({ userId: "owner", status: "active" });
    expect((await POST(post({ authorName: "Cikgu Aina", body: "Bagus!", token: "t" }), ctx)).status).toBe(201);
    expect(db.comment.create.mock.calls[0][0].data).toMatchObject({ authorId: null, authorName: "Cikgu Aina" });
    expect(raw.exec).toHaveLength(0); // no visitor cookie: nothing to name

    // with the visitor cookie, the typed name goes onto that guest's visits to this owner
    jar.vid = "abcdefghijklmnopqrstuv";
    await POST(post({ authorName: "Cikgu Aina", body: "Lagi!", token: "t" }), ctx);
    expect(raw.exec).toHaveLength(1);
    expect(raw.exec[0].slice(1)).toEqual(["Cikgu Aina", "owner", "g:abcdefghijklmnopqrstuv"]);
    jar.vid = "";
    db.comment.create.mockClear();

    session.userId = "friend";
    db.accessRequest.findUnique.mockResolvedValue({ status: "accepted" });
    db.user.findUnique.mockResolvedValue({ name: "Real Name", email: "f@x.my" });
    db.profile.findUnique.mockImplementation(async ({ where }: { where: { userId: string } }) =>
      where.userId === "friend" ? { username: "cikgu_aina" } : { isPublic: false });
    expect((await POST(post({ authorName: "Pretend Boss", body: "hello" }), ctx)).status).toBe(201);
    // members always post under their own @username, whatever the browser sends
    expect(db.comment.create.mock.calls[0][0].data).toMatchObject({ authorId: "friend", authorName: "@cikgu_aina" });

    // without a profile yet: their account name
    db.profile.findUnique.mockImplementation(async ({ where }: { where: { userId: string } }) =>
      where.userId === "friend" ? null : { isPublic: false });
    await POST(post({ body: "again" }), ctx);
    expect(db.comment.create.mock.calls[1][0].data.authorName).toBe("Real Name");

    // a guest can't dress up as a member
    session.userId = null;
    await POST(post({ authorName: "@azwannismail", body: "hi", token: "t" }), ctx);
    expect(db.comment.create.mock.calls[2][0].data.authorName).toBe("azwannismail");
  });

  it("keep replies inside the thread they belong to", async () => {
    const { POST } = await import("@/app/api/public/comments/[projectId]/route");
    db.profile.findUnique.mockResolvedValue({ isPublic: true });
    session.userId = "intruder";
    db.user.findUnique.mockResolvedValue({ name: "Intruder", email: "i@x.my" });
    db.comment.findUnique.mockResolvedValue({ projectId: "p1", parentId: null, authorId: "someone" });
    expect((await POST(post({ body: "butting in", parentId: "c1" }), ctx)).status).toBe(403);
    db.comment.findUnique.mockResolvedValue({ projectId: "other-project", parentId: null, authorId: "intruder" });
    expect((await POST(post({ body: "wrong project", parentId: "c1" }), ctx)).status).toBe(400);
    db.comment.findUnique.mockResolvedValue({ projectId: "p1", parentId: null, authorId: "intruder" });
    expect((await POST(post({ body: "my own thread", parentId: "c1" }), ctx)).status).toBe(201);
    session.userId = "owner";
    db.comment.findUnique.mockResolvedValue({ projectId: "p1", parentId: null, authorId: "someone" });
    expect((await POST(post({ body: "owner reply", parentId: "c1" }), ctx)).status).toBe(201);
  });

  it("guests may reply only in their own thread on this browser", async () => {
    const { POST } = await import("@/app/api/public/comments/[projectId]/route");
    db.profile.findUnique.mockResolvedValue({ isPublic: true });
    jar.vid = "abcdefghijklmnopqrstuv";
    db.comment.findUnique.mockResolvedValue({ projectId: "p1", parentId: null, authorId: null, guestKey: "someone-elses-cookie-id" });
    expect((await POST(post({ authorName: "Guest", body: "x", parentId: "c1" }), ctx)).status).toBe(403);
    db.comment.findUnique.mockResolvedValue({ projectId: "p1", parentId: null, authorId: null, guestKey: null });
    expect((await POST(post({ authorName: "Guest", body: "x", parentId: "c1" }), ctx)).status).toBe(403);
    db.comment.findUnique.mockResolvedValue({ projectId: "p1", parentId: null, authorId: null, guestKey: "abcdefghijklmnopqrstuv" });
    expect((await POST(post({ authorName: "Guest", body: "thanks!", parentId: "c1" }), ctx)).status).toBe(201);
    expect(db.comment.create.mock.calls[0][0].data).toMatchObject({ guestKey: "abcdefghijklmnopqrstuv", authorId: null });
  });

  it("a guest's first comment gets a visitor cookie and is remembered by it", async () => {
    const { POST } = await import("@/app/api/public/comments/[projectId]/route");
    db.profile.findUnique.mockResolvedValue({ isPublic: true });
    const res = await POST(post({ authorName: "Cikgu", body: "hi" }), ctx);
    const vid = res.cookies.get("pl_vid")?.value;
    expect(vid).toMatch(/^[\w-]{16,64}$/);
    expect(db.comment.create.mock.calls[0][0].data.guestKey).toBe(vid);
    // members never get a guestKey
    session.userId = "friend";
    db.user.findUnique.mockResolvedValue({ name: "F", email: "f@x.my" });
    const res2 = await POST(post({ body: "hi" }), ctx);
    expect(res2.cookies.get("pl_vid")).toBeUndefined();
    expect(db.comment.create.mock.calls[1][0].data.guestKey).toBeNull();
  });

  it("guests read back only their own comments and the replies to them", async () => {
    const { GET } = await import("@/app/api/public/comments/[projectId]/route");
    const get = () => GET(new Request("http://localhost/api/public/comments/p1"), ctx);
    expect(await (await get()).json()).toEqual([]); // no cookie: nothing
    expect(db.comment.findMany).not.toHaveBeenCalled();

    jar.vid = "abcdefghijklmnopqrstuv";
    db.comment.findMany
      .mockResolvedValueOnce([{ id: "c1", parentId: null, body: "mine" }])
      .mockResolvedValueOnce([{ id: "r1", parentId: "c1", body: "owner reply" }]);
    const list = await (await get()).json();
    expect(list.map((c: { id: string }) => c.id)).toEqual(["c1", "r1"]);
    expect(db.comment.findMany.mock.calls[0][0].where).toMatchObject({ projectId: "p1", parentId: null, authorId: null, guestKey: "abcdefghijklmnopqrstuv" });
    expect(db.comment.findMany.mock.calls[1][0].where).toMatchObject({ projectId: "p1", parentId: { in: ["c1"] } });
    expect(db.comment.findMany.mock.calls[0][0].select.guestKey).toBeUndefined(); // never sent back
  });
});

describe("admins get no access to members' private things", () => {
  beforeEach(() => { session.userId = "admin"; session.isAdmin = true; });

  it("can't open a private profile", async () => {
    const { canViewProfile } = await import("@/lib/access");
    expect(await canViewProfile("admin", "owner", false)).toBe(false);
    const { GET } = await import("@/app/api/public/[username]/projects/route");
    db.profile.findUnique.mockResolvedValue({ userId: "owner", isPublic: false });
    const res = await GET(new Request("http://localhost/api/public/x/projects"), { params: Promise.resolve({ username: "x" }) });
    expect(res.status).toBe(403);
  });

  it("can't read or answer comments on someone else's project", async () => {
    const { GET, POST } = await import("@/app/api/public/comments/[projectId]/route");
    // the database holds one comment, written by a member; the admin only gets their own
    const all = [{ id: "c1", parentId: null, authorId: "member", body: "private chat" }];
    db.comment.findMany.mockImplementation(async ({ where }: { where: { authorId?: string } }) =>
      all.filter((c) => where.authorId === undefined || c.authorId === where.authorId));
    const list = await (await GET(new Request("http://localhost/api/public/comments/p1"), ctx)).json();
    expect(list.some((c: { body: string }) => c.body === "private chat")).toBe(false);
    db.profile.findUnique.mockResolvedValue({ isPublic: false });
    expect((await POST(post({ body: "hi" }), ctx)).status).toBe(403);
  });

  it("can't see who visited someone else's project", async () => {
    const { GET } = await import("@/app/api/projects/[id]/views/route");
    const res = await GET(new Request("http://localhost/api/projects/p1/views"), { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(403);
  });
});
