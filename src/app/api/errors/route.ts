import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { logError } from "@/lib/errorLog";
import { clientIp, tooManyAttempts } from "@/lib/rateLimit";

/** Errors the browser ran into. Rate-limited per visitor; nothing is sent back. */
export async function POST(req: Request) {
  if (await tooManyAttempts(`errors:${clientIp(req)}`, 20)) return new NextResponse(null, { status: 204 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body.message !== "string" || !body.message.trim()) return new NextResponse(null, { status: 204 });
  const { userId } = await auth().catch(() => ({ userId: null }));
  await logError({ source: "client", message: body.message, detail: typeof body.stack === "string" ? body.stack : null, url: typeof body.url === "string" ? body.url : null, userId });
  return new NextResponse(null, { status: 204 });
}
