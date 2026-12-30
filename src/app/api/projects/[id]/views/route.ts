import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { dailyVisitors, VISIT_SOURCES } from "@/lib/popularity";

/** Visit details for one project. Only its owner (or an admin) may see them. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId, isAdmin } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const project = await prisma.project.findUnique({ where: { id }, select: { userId: true } });
  if (!project || (project.userId !== userId && !isAdmin)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rows = (await prisma.projectView.findMany({
    where: { projectId: id },
    orderBy: { createdAt: "desc" },
    select: { viewerName: true, viewerId: true, visitorKey: true, source: true, device: true, createdAt: true },
  })).map((r) => ({ ...r, visitorKey: r.visitorKey || (r.viewerId ? `u:${r.viewerId}` : `old:${r.viewerName}`) }));

  const sources = Object.fromEntries(VISIT_SOURCES.map((s) => [s, 0])) as Record<string, number>;
  const devices = { mobile: 0, desktop: 0 };
  for (const r of rows) {
    if (r.source in sources) sources[r.source]++;
    devices[r.device === "mobile" ? "mobile" : "desktop"]++;
  }

  // Members by name (newest visit first). Guests are only counted, never named.
  const members = new Map<string, { viewerName: string; viewerId: string; count: number; lastSeen: string }>();
  const guests = new Set<string>();
  for (const r of rows) {
    if (!r.viewerId) { guests.add(r.visitorKey); continue; }
    const m = members.get(r.viewerId);
    if (m) m.count++;
    else members.set(r.viewerId, { viewerName: r.viewerName, viewerId: r.viewerId, count: 1, lastSeen: r.createdAt.toISOString() });
  }

  return NextResponse.json({
    totalViews: rows.length,
    uniqueViewers: new Set(rows.map((r) => r.visitorKey)).size,
    guests: guests.size,
    viewers: [...members.values()].sort((a, b) => b.count - a.count),
    sources,
    devices,
    daily: dailyVisitors(rows, 30),
  });
}
