import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Change one file's caption. An empty caption goes back to showing the project name. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  const file = await prisma.achievementFile.findUnique({ where: { id }, include: { achievement: { select: { userId: true } } } });
  if (!file || file.achievement.userId !== userId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const caption = typeof body.caption === "string" ? body.caption.trim().slice(0, 200) || null : null;
  const updated = await prisma.achievementFile.update({ where: { id }, data: { caption } });
  return NextResponse.json(updated);
}
