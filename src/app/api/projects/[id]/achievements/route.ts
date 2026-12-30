import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseAchievement } from "@/lib/achievementsServer";
import { overQuota, storageUsed } from "@/lib/storage";

const FILES = { orderBy: { createdAt: "asc" as const } };

async function ownProject(projectId: string, userId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { userId: true } });
  return !!project && project.userId === userId;
}

/** This project's achievements, newest year first. Owner only. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownProject(id, userId))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const list = await prisma.achievement.findMany({
    where: { projectId: id, userId },
    orderBy: [{ year: "desc" }, { createdAt: "desc" }],
    include: { files: FILES },
  });
  return NextResponse.json(list);
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownProject(id, userId))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const input = parseAchievement(await req.json().catch(() => ({})), userId);
  if ("error" in input) return NextResponse.json(input, { status: 400 });
  if (overQuota(await storageUsed(userId), input.files.reduce((n, f) => n + f.size, 0))) {
    return NextResponse.json({ error: "quota" }, { status: 413 });
  }

  const created = await prisma.achievement.create({
    data: {
      userId, projectId: id,
      title: input.title, award: input.award, year: input.year, level: input.level, isPublic: input.isPublic,
      files: { create: input.files },
    },
    include: { files: FILES },
  });
  return NextResponse.json(created, { status: 201 });
}
