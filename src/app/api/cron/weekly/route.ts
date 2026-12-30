import { NextResponse } from "next/server";
import { del, list } from "@vercel/blob";
import { adminActor, logAdminAction } from "@/lib/adminAuth";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { alertAdmins, logError } from "@/lib/errorLog";
import { appUrl } from "@/lib/mailer";
import { clearExpiredLimits } from "@/lib/rateLimit";
import { countDrops, findOrphans, type BlobInfo, type Counts } from "@/lib/maintenance";

export const maxDuration = 60;

const MAX_DELETE = 500;
const KEEP_ERRORS_DAYS = 90;
const KEEP_VISITS_DAYS = 400;
const day = 86_400_000;

/**
 * Weekly upkeep: removes achievement uploads that were never saved, trims old logs,
 * and checks the database is reachable and hasn't lost rows since last week.
 * Vercel Cron calls GET with the CRON_SECRET; an admin can run it from the admin page (POST).
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return run(new URL(req.url).searchParams.get("dry") === "1");
}

export async function POST(req: Request) {
  const { isAdmin } = await auth();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const dry = new URL(req.url).searchParams.get("dry") === "1";
  if (!dry) await logAdminAction((await adminActor(req)) ?? "admin", "maintenance.run");
  return run(dry);
}

async function run(dry: boolean) {
  const started = Date.now();
  const summary: Record<string, unknown> = { dry };
  const problems: string[] = [];

  // 1. Database reachable + row counts compared with last week
  try {
    const t0 = Date.now();
    const [users, projects, achievements, files, shareLinks] = await Promise.all([
      prisma.user.count(), prisma.project.count(), prisma.achievement.count(), prisma.achievementFile.count(), prisma.shareLink.count(),
    ]);
    const counts: Counts = { users, projects, achievements, files, shareLinks };
    const last = await prisma.maintenanceRun.findFirst({ where: { task: "weekly" }, orderBy: { createdAt: "desc" } });
    const drops = countDrops((last?.summary as { counts?: Counts } | null)?.counts, counts);
    summary.db = { ok: true, ms: Date.now() - t0 };
    summary.counts = counts;
    if (drops.length) {
      summary.drops = drops;
      problems.push(`Row counts dropped sharply since the last check: ${drops.join(", ")}. If this wasn't expected, restore from Neon's history (Console → Branches → Restore).`);
    }
  } catch (err) {
    summary.db = { ok: false };
    problems.push(`Database check failed: ${(err as Error).message}`);
  }

  // 2. Achievement uploads that were never saved
  try {
    const blobs: BlobInfo[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ cursor, limit: 1000 });
      blobs.push(...page.blobs.map((b) => ({ url: b.url, pathname: b.pathname, size: b.size, uploadedAt: b.uploadedAt })));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    const saved = await prisma.achievementFile.findMany({ select: { url: true, thumbUrl: true } });
    const referenced = new Set(saved.flatMap((f) => (f.thumbUrl ? [f.url, f.thumbUrl] : [f.url])));
    const orphans = findOrphans(blobs, referenced).slice(0, MAX_DELETE);
    if (!dry && orphans.length) await del(orphans.map((o) => o.url));
    summary.orphans = { scanned: blobs.length, removed: dry ? 0 : orphans.length, found: orphans.length, bytes: orphans.reduce((n, o) => n + o.size, 0) };
  } catch (err) {
    problems.push(`Clearing unused uploads failed: ${(err as Error).message}`);
  }

  // 3. Trim old logs
  if (!dry) {
    try {
      const [errors, visits, limits] = await Promise.all([
        prisma.errorLog.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_ERRORS_DAYS * day) } } }),
        prisma.shareView.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_VISITS_DAYS * day) } } }),
        clearExpiredLimits(),
      ]);
      summary.trimmed = { errors: errors.count, visits: visits.count, limits };
    } catch (err) {
      problems.push(`Trimming logs failed: ${(err as Error).message}`);
    }
  }

  summary.problems = problems;
  summary.ms = Date.now() - started;
  if (!dry) {
    await prisma.maintenanceRun.create({ data: { task: "weekly", summary: summary as object } }).catch(() => {});
    if (problems.length) {
      await logError({ source: "cron", message: problems[0], detail: problems.join("\n") });
      await alertAdmins("Project Locker: weekly check found problems", [...problems, "", `Details: ${appUrl()}/admin`].join("\n"));
    }
  }
  return NextResponse.json(summary);
}
