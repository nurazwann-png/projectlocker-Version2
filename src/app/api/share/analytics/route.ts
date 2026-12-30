import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { summarize } from "@/lib/shareStats";

const DAYS = 30;

/** Visits to the signed-in user's share links over the last 30 days. */
export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const since = new Date(Date.now() - DAYS * 86_400_000);
  const [rows, projects] = await Promise.all([
    prisma.shareView.findMany({ where: { userId, createdAt: { gte: since } }, select: { linkId: true, projectId: true, device: true, createdAt: true } }),
    prisma.project.findMany({ where: { userId }, select: { id: true, title: true } }),
  ]);
  return NextResponse.json(summarize(rows, Object.fromEntries(projects.map((p) => [p.id, p.title])), new Date(), DAYS));
}
