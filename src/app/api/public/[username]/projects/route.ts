import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canViewProfile } from "@/lib/access";
import { loadPublicProjects } from "@/lib/portfolio";

// Owner, and members whose access request was accepted (anyone if the profile is public).
export async function GET(_req: Request, { params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const { userId: viewerUserId } = await auth();
  const owner = await prisma.profile.findUnique({ where: { username }, select: { userId: true, isPublic: true } });
  if (!owner) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (!(await canViewProfile(viewerUserId, owner.userId, owner.isPublic))) {
    return NextResponse.json({ error: "private" }, { status: 403 });
  }

  return NextResponse.json(await loadPublicProjects(owner.userId));
}
