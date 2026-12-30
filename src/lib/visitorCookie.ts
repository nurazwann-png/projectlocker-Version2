import { randomBytes } from "crypto";

/** A random id kept in a cookie so a guest (no account) can be recognised on this browser. */
export const VISITOR_COOKIE = "pl_vid";

export const isGuestId = (v: string | undefined | null): v is string => !!v && /^[\w-]{16,64}$/.test(v);

export const newGuestId = () => randomBytes(16).toString("base64url");

export const visitorCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
};
