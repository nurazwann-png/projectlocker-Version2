import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canViewProfile } from "@/lib/access";
import { displayNameFor, loadPublicProfile } from "@/lib/portfolio";

// Public profiles are open to everyone. Private ones need a share link (/s/<token>)
// or an access request the owner accepted. Owner and admin always see it.
export async function GET(_req: Request, { params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const { userId: viewerUserId, isAdmin } = await auth();
  const owner = await prisma.profile.findUnique({ where: { username }, select: { userId: true, isPublic: true } });
  if (!owner) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const viewerIsAdmin = isAdmin;
  if (!(await canViewProfile(viewerUserId, owner.userId, viewerIsAdmin, owner.isPublic))) {
    return NextResponse.json({ error: "private" }, { status: 403 });
  }

  const [profile, displayName] = await Promise.all([loadPublicProfile(owner.userId), displayNameFor(owner.userId)]);
  return NextResponse.json({ ...profile, displayName, ownerId: owner.userId, viewerIsAdmin, isPublic: owner.isPublic });
}
