/**
 * Local development only: skip sign-in and act as one existing account.
 *
 * Set DEV_AUTH_AS=<registered email> in .env.local and run `npm run dev`.
 * It is ignored whenever NODE_ENV is "production", which covers Vercel and
 * `next start`, so the live site always requires a real sign-in.
 */
export function devAuthEmail(): string | null {
  if (process.env.NODE_ENV !== "development") return null;
  const email = process.env.DEV_AUTH_AS?.trim().toLowerCase();
  return email || null;
}
