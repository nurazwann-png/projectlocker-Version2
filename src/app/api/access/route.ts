import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** The owner's inbox: requests waiting for an answer and people who have access. */
export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const rows = await prisma.accessRequest.findMany({
    where: { ownerId: userId, status: { in: ["pending", "accepted"] } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const ids = rows.map((r) => r.requesterId);
  const [users, profiles] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }),
    prisma.profile.findMany({ where: { userId: { in: ids } }, select: { userId: true, username: true, avatarUrl: true } }),
  ]);
  const people = rows
    .filter((r) => users.some((u) => u.id === r.requesterId)) // skip deleted accounts
    .map((r) => {
      const u = users.find((x) => x.id === r.requesterId)!;
      const p = profiles.find((x) => x.userId === r.requesterId);
      return { id: r.id, status: r.status, at: (r.decidedAt ?? r.createdAt).toISOString(), name: u.name, username: p?.username ?? null, avatarUrl: p?.avatarUrl ?? null };
    });
  return NextResponse.json(
    { pending: people.filter((p) => p.status === "pending"), accepted: people.filter((p) => p.status === "accepted") },
    { headers: { "Cache-Control": "no-store" } },
  );
}
