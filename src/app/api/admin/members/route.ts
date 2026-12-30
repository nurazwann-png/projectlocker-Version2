import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { adminActor } from "@/lib/adminAuth";
import { isAdminEmail } from "@/lib/auth";
import { STORAGE_QUOTA_BYTES } from "@/lib/achievements";

/** Every account, with what the admin needs to look after it. */
export async function GET(req: Request) {
  if (!(await adminActor(req))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const [users, profiles, projects, achievements, links, storage] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, email: true, createdAt: true, lastLoginAt: true, lockedUntil: true, failedLogins: true },
    }),
    prisma.profile.findMany({ select: { userId: true, username: true, avatarUrl: true, isPublic: true } }),
    prisma.project.groupBy({ by: ["userId"], _count: { id: true } }),
    prisma.achievement.groupBy({ by: ["userId"], _count: { id: true } }),
    prisma.shareLink.groupBy({ by: ["userId"], where: { status: "active" }, _count: { id: true } }),
    prisma.$queryRaw<{ userId: string; bytes: bigint | number | null }[]>`
      SELECT a."userId" AS "userId", COALESCE(SUM(f."size"), 0) AS bytes
      FROM "AchievementFile" f JOIN "Achievement" a ON a."id" = f."achievementId"
      GROUP BY a."userId"`,
  ]);

  const now = Date.now();
  const count = (rows: { userId: string; _count: { id: number } }[], id: string) => rows.find((r) => r.userId === id)?._count.id ?? 0;

  return NextResponse.json({
    quota: STORAGE_QUOTA_BYTES,
    members: users.map((u) => {
      const p = profiles.find((x) => x.userId === u.id);
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        username: p?.username ?? null,
        avatarUrl: p?.avatarUrl ?? null,
        isPublic: p?.isPublic ?? false,
        isAdmin: isAdminEmail(u.email),
        createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt,
        locked: !!u.lockedUntil && u.lockedUntil.getTime() > now,
        lockedUntil: u.lockedUntil,
        failedLogins: u.failedLogins,
        projects: count(projects, u.id),
        achievements: count(achievements, u.id),
        activeLinks: count(links, u.id),
        storageBytes: Number(storage.find((s) => s.userId === u.id)?.bytes ?? 0),
      };
    }),
  }, { headers: { "Cache-Control": "no-store" } });
}
