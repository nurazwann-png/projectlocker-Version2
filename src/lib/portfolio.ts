import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";

/** Profile fields that are safe to show visitors (never the notes PIN). */
const PUBLIC_PROFILE_FIELDS = {
  username: true, bio: true, coverUrl: true, coverPosition: true,
  avatarUrl: true, links: true, skills: true, preferredView: true,
} as const;

export function newShareToken(): string {
  return randomBytes(18).toString("base64url");
}

export async function displayNameFor(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } }).catch(() => null);
  return user?.name || null;
}

export async function loadPublicProfile(userId: string) {
  return prisma.profile.findUnique({ where: { userId }, select: PUBLIC_PROFILE_FIELDS });
}

/** Achievements the owner marked public, with their files and project name, for visitors. */
export async function loadPublicEvidence(userId: string) {
  const list = await prisma.achievement.findMany({
    where: { userId, isPublic: true },
    orderBy: [{ year: "desc" }, { createdAt: "desc" }],
    select: {
      id: true, projectId: true, title: true, award: true, year: true, level: true, createdAt: true,
      files: { orderBy: { createdAt: "asc" }, select: { id: true, url: true, pathname: true, name: true, contentType: true, size: true, caption: true, thumbUrl: true } },
    },
  });
  const projects = await prisma.project.findMany({
    where: { userId, id: { in: [...new Set(list.map((a) => a.projectId))] } },
    select: { id: true, title: true },
  });
  const titles = new Map(projects.map((p) => [p.id, p.title]));
  // Only achievements whose project still exists
  return list.filter((a) => titles.has(a.projectId)).map((a) => ({ ...a, isPublic: true, projectTitle: titles.get(a.projectId)! }));
}

/** Projects as visitors see them: no repo links, locked notes stripped. */
export async function loadPublicProjects(userId: string) {
  const projects = await prisma.project.findMany({
    where: { userId },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    select: {
      id: true, title: true, description: true, status: true,
      liveUrl: true, techStack: true, tags: true,
      deploymentDate: true, coverImage: true, pinned: true, securityMeasures: true, techDetails: true, impact: true,
      notesLocked: true, notes: true,
      createdAt: true, updatedAt: true,
    },
  });
  return projects.map(({ notes, notesLocked, ...rest }) => ({ ...rest, notesLocked, notes: notesLocked ? null : notes }));
}
