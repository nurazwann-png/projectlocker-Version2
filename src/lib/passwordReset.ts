import { createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { appUrl, resetEmail, sendMail } from "@/lib/mailer";

export const RESET_MINUTES = 30;

/** Creates a one-time reset link (only the newest works) and emails it. Throws if the email can't be sent. */
export async function sendResetLink(user: { id: string; name: string; email: string }) {
  const token = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({ where: { userId: user.id } }),
    prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000),
      },
    }),
  ]);
  await sendMail({ to: user.email, ...resetEmail(user.name, `${appUrl()}/reset-password?token=${token}`, RESET_MINUTES) });
}
