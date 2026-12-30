import { NextResponse } from "next/server";
import { attempts, clientIp, hit } from "@/lib/rateLimit";
import { adminSecret, issueAdminToken, pinIsRight, PIN_TRIES_PER_DAY, PIN_TRIES_PER_DEVICE } from "@/lib/adminPin";

const DAY = 86_400_000;

/**
 * Admin password sign-in (ADMIN_PASSWORD; the old ADMIN_PIN also works). Wrong
 * passwords are limited per device (every 15 minutes) and across the whole site
 * (per day). Returns a token that expires; the password is never sent back.
 */
export async function POST(req: Request) {
  if (!adminSecret()) return NextResponse.json({ error: "Admin password not configured" }, { status: 503 });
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
