import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { retryAt } from "@/lib/access";
import { appUrl, noticeEmail, sendMail } from "@/lib/mailer";
import { tooManyAttempts } from "@/lib/rateLimit";

type Params = { params: Promise<{ username: string }> };

async function lookup(username: string) {
  const { userId } = await auth();
  if (!userId) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const owner = await prisma.profile.findUnique({ where: { username }, select: { userId: true } });
  if (!owner) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (owner.userId === userId) return { error: NextResponse.json({ status: "owner" }) };
  const row = await prisma.accessRequest.findUnique({ where: { requesterId_ownerId: { requesterId: userId, ownerId: owner.userId } } });
  return { userId, ownerId: owner.userId, row };
}

function view(row: { status: string; decidedAt: Date | null } | null) {
  if (!row) return { status: "none" as const };
  return { status: row.status, retryAt: retryAt(row)?.toISOString() ?? null };
}

/** The signed-in visitor's request to see this member's portfolio. */
export async function GET(_req: Request, { params }: Params) {
  const r = await lookup((await params).username);
  if ("error" in r) return r.error;
  return NextResponse.json(view(r.row), { headers: { "Cache-Control": "no-store" } });
}

/** Ask the owner for access. The owner is notified by email. */
export async function POST(_req: Request, { params }: Params) {
  const r = await lookup((await params).username);
  if ("error" in r) return r.error;
  const { row, userId, ownerId } = r;
  if (row?.status === "pending" || row?.status === "accepted") return NextResponse.json(view(row));
  if (retryAt(row)) return NextResponse.json({ ...view(row), error: "wait" }, { status: 409 });
  if (tooManyAttempts(`access:${userId}`, 20, 60 * 60_000)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

  const saved = await prisma.accessRequest.upsert({
    where: { requesterId_ownerId: { requesterId: userId, ownerId } },
    create: { requesterId: userId, ownerId },
    update: { status: "pending", createdAt: new Date(), decidedAt: null },
  });

  const [owner, requester] = await Promise.all([
    prisma.user.findUnique({ where: { id: ownerId }, select: { email: true, name: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
  ]);
  if (owner && requester) {
    const link = `${appUrl()}/?access=1`;
    await sendMail({
      to: owner.email,
      ...noticeEmail({
        subject: `${requester.name} wants to see your Project Locker`,
        title: "New access request",
        body: `Hi ${owner.name}, ${requester.name} asked to see your portfolio. Open your locker to allow or reject the request.`,
        button: "Review request",
        link,
        bodyMs: `${requester.name} meminta untuk melihat portfolio anda. Buka loker anda untuk benarkan atau tolak permintaan ini.`,
      }),
    }).catch((e) => console.error("access request email failed", e));
  }
  return NextResponse.json(view(saved));
}

/** Cancel a pending request, or give up access you were given. */
export async function DELETE(_req: Request, { params }: Params) {
  const r = await lookup((await params).username);
  if ("error" in r) return r.error;
  if (r.row && r.row.status !== "rejected") await prisma.accessRequest.delete({ where: { id: r.row.id } });
  return NextResponse.json({ status: r.row?.status === "rejected" ? "rejected" : "none" });
}
