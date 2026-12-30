import { timingSafeEqual } from "crypto";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function pinMatches(given: string | null): boolean {
  const pin = process.env.ADMIN_PIN ?? "";
  if (!pin || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(pin);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Who is acting as admin: their email when signed in as an admin account,
 * "PIN" when using the admin PIN, or null when not an admin.
 */
export async function adminActor(req: Request): Promise<string | null> {
  const { userId, isAdmin } = await auth();
  if (isAdmin && userId) {
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    return u?.email ?? "admin";
  }
  return pinMatches(req.headers.get("x-admin-pin")) ? "PIN" : null;
}

/** Records an admin action for the audit log. Never throws. */
export async function logAdminAction(actor: string, action: string, target?: string | null, detail?: Record<string, unknown>) {
  await prisma.adminAction
    .create({ data: { actor, action, target: target ?? null, detail: (detail ?? undefined) as Prisma.InputJsonValue | undefined } })
    .catch((e) => console.error("admin log failed", e));
}
