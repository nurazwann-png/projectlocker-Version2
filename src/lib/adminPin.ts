import { createHmac, timingSafeEqual } from "crypto";

/** How long an admin PIN sign-in lasts. */
export const ADMIN_TOKEN_HOURS = 8;
/** Wrong PINs allowed per device every 15 minutes, and across the whole site per day. */
export const PIN_TRIES_PER_DEVICE = 5;
export const PIN_TRIES_PER_DAY = 10;

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function pinIsRight(given: unknown): boolean {
  const pin = process.env.ADMIN_PIN ?? "";
  return !!pin && typeof given === "string" && same(given, pin);
}

// Signed with AUTH_SECRET plus the PIN, so changing the PIN ends every PIN sign-in.
function sign(data: string): string {
  return createHmac("sha256", `${process.env.AUTH_SECRET ?? ""}|${process.env.ADMIN_PIN ?? ""}`).update(data).digest("base64url");
}

/** A short-lived token for the admin page. The PIN itself never goes back to the browser. */
export function issueAdminToken(now = Date.now()): string {
  const exp = String(Math.floor(now / 1000) + ADMIN_TOKEN_HOURS * 3600);
  return `pin.${exp}.${sign(`pin.${exp}`)}`;
}

export function adminTokenIsValid(token: string | null | undefined, now = Date.now()): boolean {
  if (!token || !process.env.ADMIN_PIN || (process.env.AUTH_SECRET ?? "").length < 32) return false;
  const [kind, exp, mac] = token.split(".");
  if (kind !== "pin" || !exp || !mac || !/^\d+$/.test(exp)) return false;
  if (Number(exp) * 1000 < now) return false;
  return same(mac, sign(`pin.${exp}`));
}
