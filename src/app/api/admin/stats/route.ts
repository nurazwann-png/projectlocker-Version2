import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const { isAdmin } = await auth();
  const pinToken = req.headers.get("x-admin-pin");
  const adminPin = process.env.ADMIN_PIN ?? "";
  const pinOk = adminPin && pinToken === adminPin;
  if (!isAdmin && !pinOk) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Totals only. No comment text, and nothing about who visited whose project:
  // admins manage the site, they don't read members' private activity.
  const since30 = new Date(Date.now() - 30 * 86_400_000);
  const [
    totalProfiles,
    totalProjects,
    totalComments,
    acknowledgedComments,
    commentsByProject,
    projectsByStatus,
    visits30,
    visitorRows,
    sourceRows,
  ] = await Promise.all([
    prisma.profile.count(),
    prisma.project.count(),
    prisma.comment.count(),
    prisma.comment.count({ where: { acknowledged: true } }),
    prisma.comment.groupBy({
      by: ["projectId"],
      _count: { id: true },
      orderBy: { _count: { id: "desc" } },
      take: 5,
    }),
    prisma.project.groupBy({
      by: ["status"],
      _count: { id: true },
    }),
    prisma.projectView.count({ where: { createdAt: { gte: since30 } } }),
    prisma.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(DISTINCT COALESCE(NULLIF("visitorKey", ''), 'u:' || "viewerId", 'old:' || "viewerName")) AS n
      FROM "ProjectView" WHERE "createdAt" >= ${since30}`,
    prisma.projectView.groupBy({ by: ["source"], _count: { id: true }, where: { createdAt: { gte: since30 } } }),
  ]);

  // Titles for the most-commented projects (counts only)
  const topProjectIds = commentsByProject.map((c) => c.projectId);
  const topProjects = await prisma.project.findMany({
    where: { id: { in: topProjectIds } },
    select: { id: true, title: true },
  });
  const projectMap = new Map(topProjects.map((p) => [p.id, p]));

  const topCommentedProjects = commentsByProject
    .filter((c) => projectMap.has(c.projectId))
    .map((c) => ({
      projectId: c.projectId,
      title: projectMap.get(c.projectId)?.title ?? "Unknown",
      count: c._count.id,
    }));

  return NextResponse.json({
    totalProfiles,
    totalProjects,
    totalComments,
    acknowledgedComments,
    acknowledgedRate: totalComments > 0 ? Math.round((acknowledgedComments / totalComments) * 100) : 0,
    topCommentedProjects,
    projectsByStatus,
    siteVisits: {
      visits: visits30,
      visitors: Number(visitorRows[0]?.n ?? 0),
      sources: Object.fromEntries(sourceRows.map((r) => [r.source, r._count.id])),
    },
  });
}
