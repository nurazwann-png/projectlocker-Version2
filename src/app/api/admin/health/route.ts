import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Errors, the weekly job's results and a live database check, for the admin page. */
export async function GET() {
  const { isAdmin } = await auth();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const t0 = Date.now();
  const [errors, last24h, last7d, runs] = await Promise.all([
    prisma.errorLog.findMany({ orderBy: { createdAt: "desc" }, take: 30, select: { id: true, source: true, message: true, url: true, createdAt: true } }),
    prisma.errorLog.count({ where: { createdAt: { gte: new Date(Date.now() - 86_400_000) } } }),
    prisma.errorLog.count({ where: { createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } }),
    prisma.maintenanceRun.findMany({ where: { task: "weekly" }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  return NextResponse.json({
    db: { ok: true, ms: Date.now() - t0 },
    errors, last24h, last7d, runs,
    alertsTo: (process.env.ADMIN_EMAIL ?? "").split(",").filter((e) => e.trim()).length,
    cronReady: !!process.env.CRON_SECRET,
  });
}
