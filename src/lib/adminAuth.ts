import { adminTokenIsValid } from "@/lib/adminPin";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Who is acting as admin: their email when signed in as an admin account,
 * "PIN" when signed in with the admin PIN (a token that expires), or null when not an admin.
 */
export async function adminActor(req: Request): Promise<string | null> {
  const { userId, isAdmin } = await auth();
  if (isAdmin && userId) {
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    return u?.email ?? "admin";
  }
  // The admin page sends the token it got from a correct PIN (never the PIN itself)
  return adminTokenIsValid(req.headers.get("x-admin-pin")) ? "PIN" : null;
}

/** Records an admin action for the audit log. Never throws. */
export async function logAdminAction(actor: string, action: string, target?: string | null, detail?: Record<string, unknown>) {
  await prisma.adminAction
    .create({ data: { actor, action, target: target ?? null, detail: (detail ?? undefined) as Prisma.InputJsonValue | undefined } })
    .catch((e) => console.error("admin log failed", e));
}
