import { createHmac, timingSafeEqual } from "crypto";

/**
 * The admin password (ADMIN_PASSWORD on the server). ADMIN_PIN, its old name,
 * still works so nothing breaks before the setting is renamed.
 */
export const adminSecret = () => process.env.ADMIN_PASSWORD || process.env.ADMIN_PIN || "";

/** How long an admin password sign-in lasts. */
export const ADMIN_TOKEN_HOURS = 8;
/** Wrong passwords allowed per device every 15 minutes, and across the whole site per day. */
export const PIN_TRIES_PER_DEVICE = 5;
export const PIN_TRIES_PER_DAY = 10;

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function pinIsRight(given: unknown): boolean {
  const pin = adminSecret();
  return !!pin && typeof given === "string" && same(given, pin);
}

// Signed with AUTH_SECRET plus the password, so changing it ends every password sign-in.
function sign(data: string): string {
  return createHmac("sha256", `${process.env.AUTH_SECRET ?? ""}|${adminSecret()}`).update(data).digest("base64url");
}

/** A short-lived token for the admin page. The password itself never goes back to the browser. */
export function issueAdminToken(now = Date.now()): string {
  const exp = String(Math.floor(now / 1000) + ADMIN_TOKEN_HOURS * 3600);
  return `pin.${exp}.${sign(`pin.${exp}`)}`;
}

export function adminTokenIsValid(token: string | null | undefined, now = Date.now()): boolean {
  if (!token || !adminSecret() || (process.env.AUTH_SECRET ?? "").length < 32) return false;
  const [kind, exp, mac] = token.split(".");
  if (kind !== "pin" || !exp || !mac || !/^\d+$/.test(exp)) return false;
  if (Number(exp) * 1000 < now) return false;
  return same(mac, sign(`pin.${exp}`));
}
