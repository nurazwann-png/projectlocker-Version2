import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { asPeriod, asTimeZone, fillSeries, trendPct } from "@/lib/analytics";
import { popularProjectId, POPULAR_MIN } from "@/lib/popularity";

const DAY = 86_400_000;
const n = (v: unknown) => Number(v ?? 0);
// Visits saved before visitors had a key fall back to the member id or name.
const KEY = Prisma.sql`COALESCE(NULLIF(v."visitorKey", ''), 'u:' || v."viewerId", 'old:' || v."viewerName")`;

/**
 * Everything on the owner's Analytics page, counted in the database so it stays
 * fast with many projects and visits. ?days=7|30|90|365&tz=<IANA zone>
 */
export async function GET(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const days = asPeriod(url.searchParams.get("days"));
  const tz = asTimeZone(url.searchParams.get("tz"));

  const now = new Date();
  const since = new Date(now.getTime() - days * DAY);
  const prevSince = new Date(since.getTime() - days * DAY);
  const since30 = new Date(now.getTime() - 30 * DAY);
  const mine = Prisma.sql`FROM "ProjectView" v JOIN "Project" p ON p.id = v."projectId" WHERE p."userId" = ${userId}`;
  const local = Prisma.sql`(v."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}`;

  const [projects, perProject, totals, daily, sources, devices, weekdays, members, links] = await Promise.all([
    prisma.project.findMany({ where: { userId }, select: { id: true, title: true, status: true } }),
    prisma.$queryRaw<{ projectId: string; cur: bigint; visits: bigint; prev: bigint; last30: bigint; lastVisit: Date | null }[]>`
      SELECT v."projectId",
        COUNT(DISTINCT ${KEY}) FILTER (WHERE v."createdAt" >= ${since}) AS cur,
        COUNT(*) FILTER (WHERE v."createdAt" >= ${since}) AS visits,
        COUNT(DISTINCT ${KEY}) FILTER (WHERE v."createdAt" >= ${prevSince} AND v."createdAt" < ${since}) AS prev,
        COUNT(DISTINCT ${KEY}) FILTER (WHERE v."createdAt" >= ${since30}) AS last30,
        MAX(v."createdAt") AS "lastVisit"
      ${mine} GROUP BY v."projectId"`,
    prisma.$queryRaw<{ cur: bigint; visits: bigint; prev: bigint; prevVisits: bigint; ever: bigint }[]>`
      SELECT
        COUNT(DISTINCT ${KEY}) FILTER (WHERE v."createdAt" >= ${since}) AS cur,
        COUNT(*) FILTER (WHERE v."createdAt" >= ${since}) AS visits,
        COUNT(DISTINCT ${KEY}) FILTER (WHERE v."createdAt" >= ${prevSince} AND v."createdAt" < ${since}) AS prev,
        COUNT(*) FILTER (WHERE v."createdAt" >= ${prevSince} AND v."createdAt" < ${since}) AS "prevVisits",
        COUNT(DISTINCT ${KEY}) AS ever
      ${mine}`,
    prisma.$queryRaw<{ day: string; count: bigint }[]>`
      SELECT to_char(${local}, 'YYYY-MM-DD') AS day, COUNT(DISTINCT ${KEY}) AS count
      ${mine} AND v."createdAt" >= ${new Date(since.getTime() - 7 * DAY)} GROUP BY 1`,
    prisma.$queryRaw<{ key: string; count: bigint }[]>`
      SELECT v.source AS key, COUNT(*) AS count ${mine} AND v."createdAt" >= ${since} GROUP BY 1`,
    prisma.$queryRaw<{ key: string; count: bigint }[]>`
      SELECT v.device AS key, COUNT(*) AS count ${mine} AND v."createdAt" >= ${since} GROUP BY 1`,
    prisma.$queryRaw<{ dow: number; count: bigint }[]>`
      SELECT EXTRACT(DOW FROM ${local})::int AS dow, COUNT(*) AS count ${mine} AND v."createdAt" >= ${since} GROUP BY 1`,
    prisma.$queryRaw<{ name: string; visits: bigint; projects: bigint; last: Date }[]>`
      SELECT MAX(v."viewerName") AS name, COUNT(*) AS visits, COUNT(DISTINCT v."projectId") AS projects, MAX(v."createdAt") AS last
      ${mine} AND v."createdAt" >= ${since} AND v."viewerId" IS NOT NULL
      GROUP BY v."viewerId" ORDER BY visits DESC, last DESC LIMIT 10`,
    prisma.shareLink.findMany({
      where: { userId },
      orderBy: [{ status: "asc" }, { viewCount: "desc" }],
      select: { id: true, label: true, status: true, viewCount: true, lastViewedAt: true, createdAt: true },
    }),
  ]);

  const stats = new Map(perProject.map((r) => [r.projectId, r]));
  const rows = projects.map((p) => {
    const s = stats.get(p.id);
    const visitors = n(s?.cur);
    const prev = n(s?.prev);
    return { id: p.id, name: p.title, status: p.status, visitors, visits: n(s?.visits), prevVisitors: prev, trend: trendPct(visitors, prev), last30: n(s?.last30), lastVisit: s?.lastVisit ?? null };
  }).sort((a, b) => b.visitors - a.visitors || b.visits - a.visits || a.name.localeCompare(b.name));

  const t = totals[0];
  const guestsRow = await prisma.$queryRaw<{ guests: bigint }[]>`
    SELECT COUNT(DISTINCT ${KEY}) AS guests ${mine} AND v."createdAt" >= ${since} AND v."viewerId" IS NULL`;
  // Guests who typed a name when they commented
  const namedGuests = await prisma.$queryRaw<{ name: string; visits: bigint; projects: bigint; last: Date }[]>`
    SELECT (ARRAY_AGG(v."viewerName" ORDER BY v."createdAt" DESC))[1] AS name, COUNT(*) AS visits,
      COUNT(DISTINCT v."projectId") AS projects, MAX(v."createdAt") AS last
    ${mine} AND v."createdAt" >= ${since} AND v."viewerId" IS NULL
      AND v."visitorKey" LIKE 'g:%' AND v."viewerName" <> 'Guest'
    GROUP BY v."visitorKey" ORDER BY visits DESC, last DESC LIMIT 20`;

  const byLast30 = [...rows].sort((a, b) => b.last30 - a.last30).map((r) => ({ ...r, visitors: r.last30 }));
  const weekdayCounts = Array.from({ length: 7 }, (_, d) => n(weekdays.find((w) => n(w.dow) === d)?.count));

  return NextResponse.json({
    days,
    tz,
    popular: popularProjectId(byLast30),
    popularMin: POPULAR_MIN,
    totals: {
      visitors: n(t?.cur), visits: n(t?.visits),
      visitorsTrend: trendPct(n(t?.cur), n(t?.prev)), visitsTrend: trendPct(n(t?.visits), n(t?.prevVisits)),
      projectsVisited: rows.filter((r) => r.visitors > 0).length, projects: rows.length,
      everVisitors: n(t?.ever),
    },
    series: fillSeries(daily.map((d) => ({ day: d.day, count: n(d.count) })), days, tz, now),
    sources: Object.fromEntries(["link", "community", "profile"].map((k) => [k, n(sources.find((s) => s.key === k)?.count)])),
    devices: { mobile: n(devices.find((d) => d.key === "mobile")?.count), desktop: devices.filter((d) => d.key !== "mobile").reduce((sum, d) => sum + n(d.count), 0) },
    weekdays: weekdayCounts,
    members: members.map((m) => ({ name: m.name, visits: n(m.visits), projects: n(m.projects), last: m.last })),
    namedGuests: namedGuests.map((g) => ({ name: g.name, visits: n(g.visits), projects: n(g.projects), last: g.last })),
    guests: Math.max(0, n(guestsRow[0]?.guests) - namedGuests.length),
    links: links.map((l) => ({ ...l })),
    projects: rows,
  });
}
