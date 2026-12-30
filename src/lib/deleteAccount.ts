import { del } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { isOwnBlob } from "@/lib/videoLinks";

export type DeleteSummary = { projects: number; achievements: number; files: number; links: number; blobs: number; blobErrors: number };

/**
 * Removes a member completely: sign-in account, profile, projects, achievements,
 * uploaded files, share links and visits, access requests and reset links.
 * Comments they wrote on other people's projects stay, without the link to the account.
 */
export async function deleteAccount(userId: string): Promise<DeleteSummary> {
  const [profile, projects, achievements, links] = await Promise.all([
    prisma.profile.findUnique({ where: { userId }, select: { avatarUrl: true, coverUrl: true } }),
    prisma.project.findMany({ where: { userId }, select: { id: true, coverImage: true } }),
    prisma.achievement.findMany({ where: { userId }, select: { id: true, files: { select: { url: true, thumbUrl: true } } } }),
    prisma.shareLink.findMany({ where: { userId }, select: { id: true } }),
  ]);
  const projectIds = projects.map((p) => p.id);
  const files = achievements.flatMap((a) => a.files);

  const blobs = [
    profile?.avatarUrl, profile?.coverUrl,
    ...projects.map((p) => p.coverImage),
    ...files.flatMap((f) => [f.url, f.thumbUrl]),
  ].filter(isOwnBlob);

  // Database first, so a storage hiccup never leaves a half-deleted account behind.
  await prisma.$transaction([
    prisma.projectView.deleteMany({ where: { projectId: { in: projectIds } } }),
    prisma.comment.deleteMany({ where: { projectId: { in: projectIds } } }),
    prisma.comment.updateMany({ where: { authorId: userId }, data: { authorId: null } }),
    prisma.project.deleteMany({ where: { userId } }),
    prisma.achievement.deleteMany({ where: { userId } }), // files cascade
    prisma.shareView.deleteMany({ where: { userId } }),
    prisma.shareLink.deleteMany({ where: { userId } }),
    prisma.accessRequest.deleteMany({ where: { OR: [{ ownerId: userId }, { requesterId: userId }] } }),
    prisma.passwordResetToken.deleteMany({ where: { userId } }),
    prisma.profile.deleteMany({ where: { userId } }),
    prisma.user.deleteMany({ where: { id: userId } }),
  ]);

  let blobErrors = 0;
  for (let i = 0; i < blobs.length; i += 100) {
    await del(blobs.slice(i, i + 100)).catch(() => { blobErrors += 1; }); // leftovers are caught by the weekly clean-up
  }

  return { projects: projects.length, achievements: achievements.length, files: files.length, links: links.length, blobs: blobs.length, blobErrors };
}
