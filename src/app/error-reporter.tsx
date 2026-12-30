"use client";

import { useEffect } from "react";

const MAX_PER_PAGE = 5;

/** Sends uncaught browser errors to /api/errors (a few per page load at most). */
export function reportError(err: unknown) {
  try {
    const e = err instanceof Error ? err : new Error(typeof err === "string" ? err : JSON.stringify(err));
    if (!e.message || /ResizeObserver loop|Load failed|NetworkError|Failed to fetch|AbortError/i.test(e.message)) return;
    const w = window as unknown as { __errSent?: number };
    w.__errSent = (w.__errSent ?? 0) + 1;
    if (w.__errSent > MAX_PER_PAGE) return;
    const body = JSON.stringify({ message: e.message, stack: e.stack, url: location.pathname });
    fetch("/api/errors", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch { /* never let reporting break the page */ }
}

export default function ErrorReporter() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => reportError(e.error ?? e.message);
    const onRejection = (e: PromiseRejectionEvent) => reportError(e.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => { window.removeEventListener("error", onError); window.removeEventListener("unhandledrejection", onRejection); };
  }, []);
  return null;
}
