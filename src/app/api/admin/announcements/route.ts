import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { adminActor, logAdminAction } from "@/lib/adminAuth";

/** All announcements, newest first. */
export async function GET(req: Request) {
  if (!(await adminActor(req))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const rows = await prisma.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 50 });
  return NextResponse.json(rows, { headers: { "Cache-Control": "no-store" } });
}

/** Post a new announcement: { message, tone: "info" | "warning", days?: number }. */
export async function POST(req: Request) {
  const actor = await adminActor(req);
  if (!actor) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const message = String(body.message ?? "").trim().slice(0, 300);
  if (!message) return NextResponse.json({ error: "message" }, { status: 400 });
  const tone = body.tone === "warning" ? "warning" : "info";
  const days = Number(body.days);
  const endsAt = Number.isFinite(days) && days > 0 ? new Date(Date.now() + Math.min(days, 365) * 86_400_000) : null;
  const row = await prisma.announcement.create({ data: { message, tone, endsAt, createdBy: actor } });
  await logAdminAction(actor, "announcement.post", null, { message, tone, endsAt });
  return NextResponse.json(row);
}

/** End an announcement early: { id }. */
export async function PATCH(req: Request) {
  const actor = await adminActor(req);
  if (!actor) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const id = String((await req.json().catch(() => ({}))).id ?? "");
  const row = await prisma.announcement.findUnique({ where: { id } });
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.announcement.update({ where: { id }, data: { active: false } });
  await logAdminAction(actor, "announcement.end", null, { message: row.message });
  return NextResponse.json({ ok: true });
}
