import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { popularProjectId, rankProjects } from "@/lib/popularity";

/** The signed-in owner's projects ranked by unique visitors. ?days=7|30|0 (0 = all time). */
export async function GET(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const raw = Number(new URL(req.url).searchParams.get("days") ?? 30);
  const days = [7, 30, 0].includes(raw) ? raw : 30;

  const projects = (await prisma.project.findMany({ where: { userId }, select: { id: true, title: true } })).map((p) => ({ id: p.id, name: p.title }));
  const now = new Date();
  // enough history for this period, the one before it, and the 30-day badge
  const since = days ? new Date(now.getTime() - Math.max(days * 2, 30) * 86_400_000) : undefined;
  const rows = projects.length
    ? await prisma.projectView.findMany({
        where: { projectId: { in: projects.map((p) => p.id) }, ...(since ? { createdAt: { gte: since } } : {}) },
        select: { projectId: true, visitorKey: true, viewerId: true, viewerName: true, createdAt: true },
      })
    : [];
  // rows saved before visitors had a key: fall back to the member id or name
  const keyed = rows.map((r) => ({ ...r, visitorKey: r.visitorKey || (r.viewerId ? `u:${r.viewerId}` : `old:${r.viewerName}`) }));

  const ranks = rankProjects(projects, keyed, days, now);
  const popular = popularProjectId(days === 30 ? ranks : rankProjects(projects, keyed, 30, now));
  return NextResponse.json({
    days,
    popular,
    totals: { visitors: new Set(keyed.filter((r) => !days || r.createdAt.getTime() >= now.getTime() - days * 86_400_000).map((r) => r.visitorKey)).size, visits: ranks.reduce((n, r) => n + r.visits, 0) },
    projects: ranks,
  });
}
