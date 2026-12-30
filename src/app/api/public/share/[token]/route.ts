import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { deviceOf } from "@/lib/shareStats";
import { prisma } from "@/lib/prisma";
import { displayNameFor, loadPublicEvidence, loadPublicProfile, loadPublicProjects } from "@/lib/portfolio";

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await prisma.shareLink.findUnique({ where: { token } });
  if (!link) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (link.status !== "active") return NextResponse.json({ error: "closed" }, { status: 403 });

  // The owner opening their own link doesn't count as a visit
  const { userId: viewer } = await auth();
  const counted = viewer !== link.userId;

  const [profile, projects, displayName, evidence] = await Promise.all([
    loadPublicProfile(link.userId),
    loadPublicProjects(link.userId),
    displayNameFor(link.userId),
    loadPublicEvidence(link.userId),
    counted && prisma.shareLink.update({ where: { id: link.id }, data: { viewCount: { increment: 1 }, lastViewedAt: new Date() } }),
    counted && prisma.shareView.create({ data: { linkId: link.id, userId: link.userId, device: deviceOf(req.headers.get("user-agent")) } }),
  ]);

  return NextResponse.json({ profile: profile ?? {}, projects, displayName, evidence, ownerId: link.userId });
}
