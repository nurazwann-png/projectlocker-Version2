import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Every achievement of the signed-in user, with its files and project name, for the Evidence page. */
export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const list = await prisma.achievement.findMany({
    where: { userId },
    orderBy: [{ year: "desc" }, { createdAt: "desc" }],
    include: { files: { orderBy: { createdAt: "asc" } } },
  });
  const projects = await prisma.project.findMany({
    where: { userId, id: { in: [...new Set(list.map((a) => a.projectId))] } },
    select: { id: true, title: true },
  });
  const titles = new Map(projects.map((p) => [p.id, p.title]));
  return NextResponse.json(list.map((a) => ({ ...a, projectTitle: titles.get(a.projectId) ?? "" })));
}
