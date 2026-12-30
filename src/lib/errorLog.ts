import { prisma } from "@/lib/prisma";
import { appUrl, mailConfigured, sendMail } from "@/lib/mailer";

const ALERT_EVERY_MS = 60 * 60_000; // at most one alert email an hour
const cut = (s: unknown, n: number) => (typeof s === "string" ? s.slice(0, n) : null);

export const adminEmails = () => (process.env.ADMIN_EMAIL ?? "").split(",").map((e) => e.trim()).filter(Boolean);

/** Save an error and, at most once an hour, email the admins about it. Never throws. */
export async function logError(e: { source: "client" | "server" | "cron"; message: string; detail?: string | null; url?: string | null; userId?: string | null }): Promise<void> {
  try {
    const row = await prisma.errorLog.create({
      data: { source: e.source, message: cut(e.message, 500) || "Unknown error", detail: cut(e.detail, 4000), url: cut(e.url, 500), userId: e.userId ?? null },
    });
    const recent = await prisma.errorLog.findFirst({ where: { alerted: true, createdAt: { gte: new Date(Date.now() - ALERT_EVERY_MS) } }, select: { id: true } });
    if (recent || !mailConfigured() || adminEmails().length === 0) return;
    await prisma.errorLog.update({ where: { id: row.id }, data: { alerted: true } });
    const since = await prisma.errorLog.count({ where: { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60_000) } } });
    await alertAdmins(
      `Project Locker: ${e.source} error`,
      [`A new error was recorded (${since} in the last 24 hours).`, "", `Where: ${e.source}${e.url ? ` · ${e.url}` : ""}`, `Message: ${row.message}`, "", `See all errors: ${appUrl()}/admin`].join("\n"),
    );
  } catch (err) {
    console.error("[errorLog] could not record error", err);
  }
}

/** Plain-text email to everyone in ADMIN_EMAIL. Never throws. */
export async function alertAdmins(subject: string, text: string): Promise<void> {
  const to = adminEmails();
  if (!to.length || !mailConfigured()) return;
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  try {
    await sendMail({ to: to.join(","), subject, text, html: `<pre style="font:14px/1.5 system-ui,sans-serif;white-space:pre-wrap">${esc}</pre>` });
  } catch (err) {
    console.error("[errorLog] alert email failed", err);
  }
}
