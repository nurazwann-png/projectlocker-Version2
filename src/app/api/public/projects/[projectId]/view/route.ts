import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canViewProfile } from "@/lib/access";
import { clientIp, tooManyAttempts } from "@/lib/rateLimit";
import { deviceOf } from "@/lib/shareStats";
import { asSource, VISIT_WINDOW_HOURS } from "@/lib/popularity";

const VISITOR_COOKIE = "pl_vid";

/**
 * Someone opened a project. Counted once per visitor per project every 24 hours,
 * never for the owner or an admin, and only if the visitor may see the project.
 * Body: { source: "link" | "community" | "profile", token?: share link token }
 */
export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const done = () => new NextResponse(null, { status: 204 });
  if (tooManyAttempts(`project-view:${clientIp(req)}`, 120)) return done();
  const { projectId } = await params;
  const body = await req.json().catch(() => ({}));
  const token = typeof body.token === "string" ? body.token : "";
  let source = asSource(body.source);

  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { userId: true } });
  if (!project) return NextResponse.json({ ok: false }, { status: 404 });
  const { userId, isAdmin } = await auth();
  if (userId === project.userId || isAdmin) return done();

  if (token) {
    const link = await prisma.shareLink.findUnique({ where: { token }, select: { userId: true, status: true } });
    if (!link || link.status !== "active" || link.userId !== project.userId) return done();
    source = "link";
  } else {
    if (source === "link") source = "profile";
    const owner = await prisma.profile.findUnique({ where: { userId: project.userId }, select: { isPublic: true } });
    if (!(await canViewProfile(userId ?? null, project.userId, false, owner?.isPublic ?? false))) return done();
  }

  // Who is visiting: the member, or a random id kept in a cookie for guests.
  const jar = await cookies();
  let guestId = jar.get(VISITOR_COOKIE)?.value ?? "";
  const newGuest = !userId && !/^[\w-]{16,64}$/.test(guestId);
  if (newGuest) guestId = randomBytes(16).toString("base64url");
  const visitorKey = userId ? `u:${userId}` : `g:${guestId}`;

  const since = new Date(Date.now() - VISIT_WINDOW_HOURS * 3_600_000);
  const seen = await prisma.projectView.findFirst({ where: { projectId, visitorKey, createdAt: { gte: since } }, select: { id: true } });
  if (!seen) {
    let viewerName = "Guest";
    if (!userId && !newGuest) {
      // A guest who commented before on this owner's projects keeps the name they typed
      const named = await prisma.$queryRaw<{ name: string }[]>`
        SELECT v."viewerName" AS name FROM "ProjectView" v JOIN "Project" p ON p.id = v."projectId"
        WHERE p."userId" = ${project.userId} AND v."visitorKey" = ${visitorKey} AND v."viewerName" <> 'Guest'
        ORDER BY v."createdAt" DESC LIMIT 1`.catch(() => []);
      if (named[0]) viewerName = named[0].name;
    }
    if (userId) {
      const p = await prisma.profile.findUnique({ where: { userId }, select: { username: true } });
      viewerName = p?.username ?? "Member";
    }
    await prisma.projectView.create({
      data: { projectId, viewerId: userId ?? null, viewerName, visitorKey, source, device: deviceOf(req.headers.get("user-agent")) },
    });
  }

  const res = done();
  if (newGuest) {
    res.cookies.set(VISITOR_COOKIE, guestId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  return res;
}
