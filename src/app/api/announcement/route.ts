import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

/** Announcements currently showing to signed-in members. */
export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json([]);
  const now = new Date();
  const rows = await prisma.announcement.findMany({
    where: { active: true, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    orderBy: { createdAt: "desc" },
    take: 3,
    select: { id: true, message: true, tone: true, createdAt: true },
  });
  return NextResponse.json(rows, { headers: { "Cache-Control": "no-store" } });
}
