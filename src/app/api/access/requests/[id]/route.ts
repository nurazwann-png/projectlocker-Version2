import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { appUrl, noticeEmail, sendMail } from "@/lib/mailer";

/** The owner answers a request: accept, reject, or remove access given earlier. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const action = (await req.json().catch(() => ({}))).action;
  if (!["accept", "reject", "remove"].includes(action)) return NextResponse.json({ error: "action" }, { status: 400 });

  const row = await prisma.accessRequest.findUnique({ where: { id } });
  if (!row || row.ownerId !== userId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (action === "remove") {
    // Like unfriending: access ends, and they may ask again later.
    await prisma.accessRequest.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  }
  if (row.status !== "pending") return NextResponse.json({ error: "answered" }, { status: 409 });

  const status = action === "accept" ? "accepted" : "rejected";
  await prisma.accessRequest.update({ where: { id }, data: { status, decidedAt: new Date() } });

  if (status === "accepted") {
    const [requester, owner, ownerProfile] = await Promise.all([
      prisma.user.findUnique({ where: { id: row.requesterId }, select: { email: true, name: true } }),
      prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
      prisma.profile.findUnique({ where: { userId }, select: { username: true } }),
    ]);
    if (requester && owner && ownerProfile?.username) {
      await sendMail({
        to: requester.email,
        ...noticeEmail({
          subject: `${owner.name} accepted your request`,
          title: "Request accepted",
          body: `Hi ${requester.name}, ${owner.name} accepted your request. You can now see their portfolio.`,
          button: "Open portfolio",
          link: `${appUrl()}/u/${ownerProfile.username}`,
          bodyMs: `${owner.name} telah menerima permintaan anda. Anda kini boleh melihat portfolio mereka.`,
        }),
      }).catch((e) => console.error("access accepted email failed", e));
    }
  }
  // A rejection is not emailed, the same way Facebook doesn't announce a declined request.
  return NextResponse.json({ ok: true, status });
}
