import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canViewProfile } from "@/lib/access";
import { clientIp, tooManyAttempts } from "@/lib/rateLimit";

export async function GET(_req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, isAdmin } = await auth();

  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { userId: true } });
  if (!project) return NextResponse.json([], { status: 200 });

  const isOwner = !!userId && userId === project.userId;

  if (isOwner || isAdmin) {
    const comments = await prisma.comment.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
      select: { id: true, parentId: true, authorId: true, authorName: true, body: true, createdAt: true, acknowledged: true, acknowledgedAt: true },
    });
    return NextResponse.json(comments);
  }

  if (userId) {
    // Authenticated commenter — return their root comments + replies to their root comments + their replies
    const myRootComments = await prisma.comment.findMany({
      where: { projectId, parentId: null, authorId: userId },
      orderBy: { createdAt: "asc" },
      select: { id: true, parentId: true, authorId: true, authorName: true, body: true, createdAt: true, acknowledged: true, acknowledgedAt: true },
    });
    const myRootIds = myRootComments.map((c) => c.id);
    const replies = myRootIds.length > 0
      ? await prisma.comment.findMany({
          where: { projectId, parentId: { in: myRootIds } },
          orderBy: { createdAt: "asc" },
          select: { id: true, parentId: true, authorId: true, authorName: true, body: true, createdAt: true, acknowledged: true, acknowledgedAt: true },
        })
      : [];
    // Also include threads they replied to (in other root comments)
    const myReplies = await prisma.comment.findMany({
      where: {
        projectId,
        authorId: userId,
        parentId: { not: null },
        NOT: myRootIds.length > 0 ? { parentId: { in: myRootIds } } : undefined,
      },
      orderBy: { createdAt: "asc" },
      select: { id: true, parentId: true, authorId: true, authorName: true, body: true, createdAt: true, acknowledged: true, acknowledgedAt: true },
    }).catch(() => []);
    const extraParentIds = [...new Set(myReplies.map((r) => r.parentId).filter(Boolean) as string[])];
    const extraParents = extraParentIds.length > 0
      ? await prisma.comment.findMany({
          where: { id: { in: extraParentIds } },
          select: { id: true, parentId: true, authorId: true, authorName: true, body: true, createdAt: true, acknowledged: true, acknowledgedAt: true },
        })
      : [];
    const all = [...myRootComments, ...replies, ...myReplies, ...extraParents];
    const deduped = Array.from(new Map(all.map((c) => [c.id, c])).values())
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    return NextResponse.json(deduped);
  }

  // Unauthenticated guests see nothing
  return NextResponse.json([]);
}

/**
 * Post a comment or reply. Only people who can see the project may comment:
 * the owner, an admin, anyone if the profile is public, members with accepted
 * access, and guests who came through an open share link (token in the body).
 * Replies stay inside a thread: only the owner/admin or the thread's author may reply.
 * Signed-in members always post under their own account name.
 */
export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, isAdmin } = await auth();
  if (tooManyAttempts(`comment:${userId ?? clientIp(req)}`, 20)) {
    return NextResponse.json({ error: "Too many comments" }, { status: 429 });
  }
  const { authorName, body, parentId, token } = await req.json().catch(() => ({}));
  if (typeof body !== "string" || !body.trim()) {
    return NextResponse.json({ error: "Name and body required" }, { status: 400 });
  }
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, userId: true } });
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  const isOwner = !!userId && userId === project.userId;

  // May this person see the project at all?
  let allowed = isOwner || isAdmin;
  if (!allowed && typeof token === "string" && token) {
    const link = await prisma.shareLink.findUnique({ where: { token }, select: { userId: true, status: true } });
    allowed = !!link && link.status === "active" && link.userId === project.userId;
  }
  if (!allowed) {
    const owner = await prisma.profile.findUnique({ where: { userId: project.userId }, select: { isPublic: true } });
    allowed = await canViewProfile(userId ?? null, project.userId, false, owner?.isPublic ?? false);
  }
  if (!allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  if (parentId) {
    const parent = await prisma.comment.findUnique({ where: { id: String(parentId) }, select: { projectId: true, parentId: true, authorId: true } });
    if (!parent || parent.parentId || parent.projectId !== projectId) {
      return NextResponse.json({ error: "Invalid parent" }, { status: 400 });
    }
    if (!isOwner && !isAdmin && (!userId || parent.authorId !== userId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  // Members post under their @username (or account name if they have no profile yet).
  // Guests type a name, which may not start with "@", so it can't pass for a member.
  let name = typeof authorName === "string" ? authorName.trim().replace(/^@+/, "").trim() : "";
  if (userId) {
    const [user, profile] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } }),
      prisma.profile.findUnique({ where: { userId }, select: { username: true } }),
    ]);
    name = profile?.username ? `@${profile.username}` : user?.name?.trim() || user?.email?.split("@")[0] || "Member";
  }
  if (!name) return NextResponse.json({ error: "Name and body required" }, { status: 400 });

  const comment = await prisma.comment.create({
    data: {
      projectId,
      parentId: parentId ? String(parentId) : null,
      authorId: userId ?? null,
      authorName: name.slice(0, 60),
      body: body.trim().slice(0, 500),
    },
    select: { id: true, parentId: true, authorId: true, authorName: true, body: true, createdAt: true, acknowledged: true, acknowledgedAt: true },
  });
  // A guest's typed name goes onto their visits to this owner's projects, so the
  // owner's Analytics can show who they are (matched by the visitor cookie).
  if (!userId) {
    const guestId = (await cookies()).get("pl_vid")?.value ?? "";
    if (/^[\w-]{16,64}$/.test(guestId)) {
      await prisma.$executeRaw`
        UPDATE "ProjectView" v SET "viewerName" = ${name.slice(0, 60)}
        FROM "Project" p
        WHERE p.id = v."projectId" AND p."userId" = ${project.userId}
          AND v."viewerId" IS NULL AND v."visitorKey" = ${"g:" + guestId}`.catch(() => 0);
    }
  }
  return NextResponse.json(comment, { status: 201 });
}
