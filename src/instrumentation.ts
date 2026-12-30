/** Server errors (pages and API routes) are recorded for the admin page and email alerts. */
export async function register() {}

export async function onRequestError(err: unknown, request: { path: string; method: string }) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError } = await import("@/lib/errorLog");
  const e = err instanceof Error ? err : new Error(String(err));
  await logError({ source: "server", message: e.message, detail: e.stack ?? null, url: `${request.method} ${request.path}` });
}
