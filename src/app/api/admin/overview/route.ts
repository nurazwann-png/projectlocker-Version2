import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { adminActor } from "@/lib/adminAuth";
import { STORAGE_QUOTA_BYTES } from "@/lib/achievements";
import { weeklyCounts } from "@/lib/adminStats";

const countOf = <T extends { _count: { id: number } }>(rows: T[], match: (r: T) => boolean) =>
  rows.filter(match).reduce((n, r) => n + r._count.id, 0);

/** Storage, sharing and access, and growth over the last 12 weeks. */
export async function GET(req: Request) {
  if (!(await adminActor(req))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const now = new Date();
  const monthAgo = new Date(now.getTime() - 30 * 86_400_000);
  const since = new Date(now.getTime() - 12 * 7 * 86_400_000);

  const [perUser, files, links, opens, requests, profiles, users, projects] = await Promise.all([
    prisma.$queryRaw<{ userId: string; bytes: bigint | number | null }[]>`
      SELECT a."userId" AS "userId", COALESCE(SUM(f."size"), 0) AS bytes
      FROM "AchievementFile" f JOIN "Achievement" a ON a."id" = f."achievementId"
      GROUP BY a."userId"`,
    prisma.achievementFile.count({ where: { size: { gt: 0 } } }),
    prisma.shareLink.groupBy({ by: ["status"], _count: { id: true } }),
    prisma.shareView.count({ where: { createdAt: { gte: monthAgo } } }),
    prisma.accessRequest.groupBy({ by: ["status"], _count: { id: true } }),
    prisma.profile.groupBy({ by: ["isPublic"], _count: { id: true } }),
    prisma.user.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
    prisma.project.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
  ]);

  const bytes = perUser.map((r) => Number(r.bytes ?? 0));
  return NextResponse.json({
    storage: {
      totalBytes: bytes.reduce((a, b) => a + b, 0),
      files,
      quota: STORAGE_QUOTA_BYTES,
      nearQuota: bytes.filter((b) => b >= STORAGE_QUOTA_BYTES * 0.8).length,
    },
    sharing: {
      activeLinks: countOf(links, (r) => r.status === "active"),
      closedLinks: countOf(links, (r) => r.status !== "active"),
      opens30d: opens,
      requests: {
        pending: countOf(requests, (r) => r.status === "pending"),
        accepted: countOf(requests, (r) => r.status === "accepted"),
        rejected: countOf(requests, (r) => r.status === "rejected"),
      },
      publicProfiles: countOf(profiles, (r) => r.isPublic),
      privateProfiles: countOf(profiles, (r) => !r.isPublic),
    },
    growth: {
      members: weeklyCounts(users.map((u) => u.createdAt), now),
      projects: weeklyCounts(projects.map((p) => p.createdAt), now),
    },
  }, { headers: { "Cache-Control": "no-store" } });
}
