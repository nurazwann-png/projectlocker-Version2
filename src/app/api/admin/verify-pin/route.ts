import { NextResponse } from "next/server";
import { attempts, clientIp, hit } from "@/lib/rateLimit";
import { issueAdminToken, pinIsRight, PIN_TRIES_PER_DAY, PIN_TRIES_PER_DEVICE } from "@/lib/adminPin";

const DAY = 86_400_000;

/**
 * Admin PIN sign-in. Wrong PINs are limited per device (every 15 minutes) and
 * across the whole site (per day), so the PIN can't be guessed by trying them all.
 * Returns a token that expires; the PIN itself is never sent back.
 */
export async function POST(req: Request) {
  if (!process.env.ADMIN_PIN) return NextResponse.json({ error: "PIN not configured" }, { status: 503 });
  const ip = clientIp(req);
  const [mine, all] = await Promise.all([attempts(`admin-pin:${ip}`), attempts("admin-pin:all")]);
  if (mine >= PIN_TRIES_PER_DEVICE || all >= PIN_TRIES_PER_DAY) {
    return NextResponse.json({ error: "locked" }, { status: 429 });
  }
  const { pin } = await req.json().catch(() => ({}));
  if (!pinIsRight(pin)) {
    await Promise.all([hit(`admin-pin:${ip}`), hit("admin-pin:all", DAY)]);
    return NextResponse.json({ error: "Incorrect PIN" }, { status: 401 });
  }
  return NextResponse.json({ token: issueAdminToken() });
}
