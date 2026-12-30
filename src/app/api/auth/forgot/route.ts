import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeEmail } from "@/lib/auth";
import { sendResetLink } from "@/lib/passwordReset";
import { clientIp, tooManyAttempts } from "@/lib/rateLimit";

/**
 * Emails a one-time reset link. The answer is the same whether or not the email
 * is registered, so this can't be used to find out who has an account.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = normalizeEmail(String(body.email ?? ""));
  if (await tooManyAttempts(`forgot:${clientIp(req)}`, 10, 60 * 60_000) || await tooManyAttempts(`forgot:${email}`, 3, 60 * 60_000)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const user = email ? await prisma.user.findUnique({ where: { email }, select: { id: true, name: true, email: true } }) : null;
  if (user) {
    try {
      await sendResetLink(user);
    } catch (e) {
      console.error("Password reset email failed:", (e as Error).message);
      return NextResponse.json({ error: "mail_failed" }, { status: 503 });
    }
  }
  return NextResponse.json({ ok: true });
}
