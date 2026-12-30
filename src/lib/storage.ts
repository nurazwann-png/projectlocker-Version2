import { prisma } from "@/lib/prisma";
import { STORAGE_QUOTA_BYTES } from "@/lib/achievements";

/** Bytes of achievement files this user has saved (optionally leaving one achievement out). */
export async function storageUsed(userId: string, exceptAchievementId?: string): Promise<number> {
  const r = await prisma.achievementFile.aggregate({
    _sum: { size: true },
    where: { achievement: { userId, ...(exceptAchievementId ? { id: { not: exceptAchievementId } } : {}) } },
  });
  return r._sum.size ?? 0;
}

/** True when adding `extra` bytes would take the user past their storage limit. */
export function overQuota(used: number, extra: number, quota = STORAGE_QUOTA_BYTES): boolean {
  return used + extra > quota;
}
