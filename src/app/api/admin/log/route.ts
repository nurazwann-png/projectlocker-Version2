import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { adminActor } from "@/lib/adminAuth";

/** The latest admin actions, newest first. */
export async function GET(req: Request) {
  if (!(await adminActor(req))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const rows = await prisma.adminAction.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  return NextResponse.json(rows, { headers: { "Cache-Control": "no-store" } });
}
