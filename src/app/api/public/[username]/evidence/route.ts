import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canViewProfile } from "@/lib/access";
import { loadPublicEvidence } from "@/lib/portfolio";

// The public evidence: owner preview, admins, and members with accepted access.
export async function GET(_req: Request, { params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const { userId: viewerUserId, isAdmin } = await auth();
  const owner = await prisma.profile.findUnique({ where: { username }, select: { userId: true, isPublic: true } });
  if (!owner) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await canViewProfile(viewerUserId, owner.userId, isAdmin, owner.isPublic))) return NextResponse.json({ error: "private" }, { status: 403 });
  return NextResponse.json(await loadPublicEvidence(owner.userId));
}
