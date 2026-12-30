import { prisma } from "@/lib/prisma";

export type AccessStatus = "pending" | "accepted" | "rejected";

/** After a rejection, the same person can ask again only after this many days. */
export const REREQUEST_DAYS = 30;

/** When a rejected requester may ask again, or null if they may ask now. */
export function retryAt(row: { status: string; decidedAt: Date | null } | null, now = new Date()): Date | null {
  if (!row || row.status !== "rejected" || !row.decidedAt) return null;
  const at = new Date(row.decidedAt.getTime() + REREQUEST_DAYS * 86_400_000);
  return at > now ? at : null;
}

/**
 * Anyone for a public profile; otherwise only the owner or someone whose access
 * request the owner accepted. Admins get no way in: Private means private.
 */
export async function canViewProfile(viewerId: string | null, ownerId: string, isPublic = false): Promise<boolean> {
  if (isPublic || (viewerId && viewerId === ownerId)) return true;
  if (!viewerId) return false;
  const row = await prisma.accessRequest.findUnique({
    where: { requesterId_ownerId: { requesterId: viewerId, ownerId } },
    select: { status: true },
  });
  return row?.status === "accepted";
}
