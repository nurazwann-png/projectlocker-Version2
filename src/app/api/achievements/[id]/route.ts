import { NextResponse } from "next/server";
import { overQuota, storageUsed } from "@/lib/storage";
import { del } from "@vercel/blob";
import { isOwnBlob } from "@/lib/videoLinks";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseAchievement } from "@/lib/achievementsServer";

async function ownAchievement(id: string, userId: string) {
  const a = await prisma.achievement.findUnique({ where: { id }, include: { files: true } });
  return a && a.userId === userId ? a : null;
}

/** Replace the fields and the file list. Files taken off the list are deleted from storage. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const existing = await ownAchievement(id, userId);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const input = parseAchievement(await req.json().catch(() => ({})), userId);
  if ("error" in input) return NextResponse.json(input, { status: 400 });
  if (overQuota(await storageUsed(userId, id), input.files.reduce((n, f) => n + f.size, 0))) {
    return NextResponse.json({ error: "quota" }, { status: 413 });
  }

  const keep = new Set(input.files.map((f) => f.url));
  const removed = existing.files.filter((f) => !keep.has(f.url));
  const known = new Set(existing.files.map((f) => f.url));
  const added = input.files.filter((f) => !known.has(f.url));

  const updated = await prisma.achievement.update({
    where: { id },
    data: {
      title: input.title, award: input.award, year: input.year, level: input.level, isPublic: input.isPublic,
      files: { deleteMany: { id: { in: removed.map((f) => f.id) } }, create: added },
    },
    include: { files: { orderBy: { createdAt: "asc" } } },
  });
  if (removed.length) await del(removed.flatMap((f) => [f.url, f.thumbUrl]).filter(isOwnBlob)).catch(() => {});
  return NextResponse.json(updated);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const existing = await ownAchievement(id, userId);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.achievement.delete({ where: { id } });
  if (existing.files.length) await del(existing.files.flatMap((f) => [f.url, f.thumbUrl]).filter(isOwnBlob)).catch(() => {});
  return new NextResponse(null, { status: 204 });
}
