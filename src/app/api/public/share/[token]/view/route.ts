import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { clientIp, tooManyAttempts } from "@/lib/rateLimit";
import { deviceOf } from "@/lib/shareStats";

/** A visitor opened one project in a shared portfolio. Counted for the owner's analytics. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (await tooManyAttempts(`share-view:${clientIp(req)}`, 120)) return new NextResponse(null, { status: 204 });
  const body = await req.json().catch(() => ({}));
  const projectId = typeof body.projectId === "string" ? body.projectId : "";
  const link = await prisma.shareLink.findUnique({ where: { token }, select: { id: true, userId: true, status: true } });
  if (!link || link.status !== "active" || !projectId) return new NextResponse(null, { status: 204 });
  const { userId } = await auth();
  if (userId === link.userId) return new NextResponse(null, { status: 204 }); // the owner checking their own link
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { userId: true } });
  if (project?.userId !== link.userId) return new NextResponse(null, { status: 204 });
  await prisma.shareView.create({ data: { linkId: link.id, userId: link.userId, projectId, device: deviceOf(req.headers.get("user-agent")) } });
  return new NextResponse(null, { status: 204 });
}
