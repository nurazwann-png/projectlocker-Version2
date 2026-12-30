"use client";

import { useEffect } from "react";
import Link from "next/link";
import { reportError } from "./error-reporter";

/** Shown when a page fails to render. The error is reported to the admins. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportError(error); }, [error]);
  return (
    <div className="vault" style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
      <div className="v-dialog v-hud" style={{ animation: "none", width: "min(440px, 100%)", textAlign: "center" }}>
        <h1 className="v-dialog-title">Something went wrong</h1>
        <p style={{ color: "var(--v-muted)", marginTop: 10, lineHeight: 1.6 }}>The error has been reported. Please try again. · Ralat telah dilaporkan. Sila cuba lagi.</p>
        <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 20 }}>
          <button className="v-btn v-btn-primary" onClick={reset}>Try again · Cuba lagi</button>
          <Link className="v-btn" href="/">Home</Link>
        </div>
      </div>
    </div>
  );
}
