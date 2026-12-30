import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { adminActor, logAdminAction } from "@/lib/adminAuth";
import { isAdminEmail } from "@/lib/auth";
import { deleteAccount } from "@/lib/deleteAccount";
import { sendResetLink } from "@/lib/passwordReset";

type Params = { params: Promise<{ userId: string }> };

async function target(userId: string) {
  return prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true } });
}

/** Account actions: unlock, sign out of every device, or email a password reset link. */
export async function POST(req: Request, { params }: Params) {
  const actor = await adminActor(req);
  if (!actor) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const user = await target((await params).userId);
  if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const action = (await req.json().catch(() => ({}))).action;

  if (action === "unlock") {
    await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  } else if (action === "signout") {
    await prisma.user.update({ where: { id: user.id }, data: { sessionVersion: { increment: 1 } } });
  } else if (action === "reset") {
    try {
      await sendResetLink(user);
    } catch (e) {
      console.error("admin reset email failed", e);
      return NextResponse.json({ error: "mail_failed" }, { status: 503 });
    }
  } else {
    return NextResponse.json({ error: "action" }, { status: 400 });
  }
  await logAdminAction(actor, `member.${action}`, user.email);
  return NextResponse.json({ ok: true });
}

/** Deletes the member and everything they stored. Admin accounts can't be deleted here. */
export async function DELETE(req: Request, { params }: Params) {
  const actor = await adminActor(req);
  if (!actor) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const user = await target((await params).userId);
  if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (isAdminEmail(user.email) || user.email === actor) return NextResponse.json({ error: "admin" }, { status: 400 });

  const summary = await deleteAccount(user.id);
  await logAdminAction(actor, "member.delete", user.email, { name: user.name, ...summary });
  return NextResponse.json({ ok: true, summary });
}
