import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";

// Attempt limits shared by every server instance, kept in the database so an
// attacker can't get around them by landing on a different server. Keys are
// hashed, so no IP address or account id is stored in plain text. If the
// database can't be reached, a per-instance memory count is used instead.

const memory = new Map<string, { count: number; resetAt: number }>();

const hashKey = (key: string) => createHash("sha256").update(key).digest("base64url");

function memoryHit(key: string, windowMs: number): number {
  const now = Date.now();
  const entry = memory.get(key);
  if (!entry || entry.resetAt < now) {
    memory.set(key, { count: 1, resetAt: now + windowMs });
    if (memory.size > 5000) for (const [k, v] of memory) if (v.resetAt < now) memory.delete(k);
    return 1;
  }
  entry.count += 1;
  return entry.count;
}

/** Count one attempt and return the total in the current window. */
export async function hit(key: string, windowMs = 15 * 60_000): Promise<number> {
  const k = hashKey(key);
  const resetAt = new Date(Date.now() + windowMs);
  try {
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "RateLimit" ("key", "count", "resetAt") VALUES (${k}, 1, ${resetAt})
      ON CONFLICT ("key") DO UPDATE SET
        "count"   = CASE WHEN "RateLimit"."resetAt" < NOW() THEN 1 ELSE "RateLimit"."count" + 1 END,
        "resetAt" = CASE WHEN "RateLimit"."resetAt" < NOW() THEN ${resetAt} ELSE "RateLimit"."resetAt" END
      RETURNING "count"`;
    return Number(rows[0]?.count ?? 1);
  } catch {
    return memoryHit(k, windowMs);
  }
}

/** How many attempts are already counted in the current window (does not count one). */
export async function attempts(key: string): Promise<number> {
  const k = hashKey(key);
  try {
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      SELECT "count" FROM "RateLimit" WHERE "key" = ${k} AND "resetAt" >= NOW()`;
    return Number(rows[0]?.count ?? 0);
  } catch {
    const e = memory.get(k);
    return e && e.resetAt >= Date.now() ? e.count : 0;
  }
}

/** Count one attempt; true once the limit for this window is passed. */
export async function tooManyAttempts(key: string, limit = 10, windowMs = 15 * 60_000): Promise<boolean> {
  return (await hit(key, windowMs)) > limit;
}

/** Remove counters whose window has ended (run by the weekly job). */
export async function clearExpiredLimits(): Promise<number> {
  return prisma.rateLimit.deleteMany({ where: { resetAt: { lt: new Date() } } }).then((r) => r.count).catch(() => 0);
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}
