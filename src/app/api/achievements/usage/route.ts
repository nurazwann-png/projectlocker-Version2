import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { STORAGE_QUOTA_BYTES } from "@/lib/achievements";
import { storageUsed } from "@/lib/storage";

/** How much of their storage the signed-in user has used. */
export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ used: await storageUsed(userId), quota: STORAGE_QUOTA_BYTES });
}
