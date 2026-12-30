/** Server errors (pages and API routes) are recorded for the admin page and email alerts. */
export async function register() {}

export async function onRequestError(err: unknown, request: { path: string; method: string }) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError } = await import("@/lib/errorLog");
  // Some failures (e.g. a dropped database socket) arrive as an event, not an Error
  const ev = err as { error?: unknown; message?: unknown; type?: unknown } | null;
  const e = err instanceof Error ? err
    : ev?.error instanceof Error ? ev.error
    : new Error(typeof ev?.message === "string" && ev.message ? ev.message
      : typeof ev?.type === "string" ? `${ev.type} event (database connection?)` : String(err));
  await logError({ source: "server", message: e.message, detail: e.stack ?? null, url: `${request.method} ${request.path}` });
}
