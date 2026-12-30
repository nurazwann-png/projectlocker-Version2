import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Every member with a portfolio address, for signed-in members.
 * Each card says whether it's public, and what the viewer can do:
 * open it (own / public / accepted), or ask for access (private).
 */
export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Sign in to view the community" }, { status: 401 });

  const profiles = await prisma.profile.findMany({
    where: { username: { not: null } },
    orderBy: { createdAt: "desc" },
    select: { userId: true, username: true, bio: true, avatarUrl: true, isPublic: true },
  });
  const ids = profiles.map((p) => p.userId);

  const [counts, users, mine] = await Promise.all([
    Promise.all(profiles.map((p) => prisma.project.count({ where: { userId: p.userId } }))),
    prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }),
    prisma.accessRequest.findMany({ where: { requesterId: userId, ownerId: { in: ids } }, select: { ownerId: true, status: true } }),
  ]);

  return NextResponse.json(
    profiles.map((p, i) => {
      const request = mine.find((r) => r.ownerId === p.userId)?.status;
      const access =
        p.userId === userId ? "self"
        : p.isPublic ? "public"
        : request === "accepted" ? "accepted"
        : request === "pending" ? "pending"
        : "private";
      return {
        username: p.username,
        name: users.find((u) => u.id === p.userId)?.name ?? null,
        bio: p.bio,
        avatarUrl: p.avatarUrl,
        projectCount: counts[i],
        isPublic: p.isPublic,
        access,
      };
    }),
  );
}
