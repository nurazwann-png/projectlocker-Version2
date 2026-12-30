"use client";

import { useEffect } from "react";
import { reportError } from "./error-reporter";

/** Last-resort screen when the whole app fails to render. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportError(error); }, [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", fontFamily: "system-ui, sans-serif", background: "#f4f6fb", color: "#0f172a" }}>
        <div style={{ textAlign: "center", padding: 24, maxWidth: 420 }}>
          <h1 style={{ fontSize: 24, margin: 0 }}>Something went wrong · Ada masalah</h1>
          <p style={{ color: "#475569", lineHeight: 1.6 }}>The error has been reported. Please try again. · Ralat telah dilaporkan. Sila cuba lagi.</p>
          <button onClick={reset} style={{ marginTop: 12, padding: "10px 18px", borderRadius: 10, border: "1px solid #cbd5e1", background: "#fff", cursor: "pointer", fontSize: 14 }}>Try again · Cuba lagi</button>
        </div>
      </body>
    </html>
  );
}
