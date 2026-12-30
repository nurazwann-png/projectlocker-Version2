"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";

/** Public / Private switch for the signed-in member's portfolio. Saves straight away. */
export default function ProfileVisibility() {
  const t = useT();
  const [isPublic, setIsPublic] = useState<boolean | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch("/api/profile", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => setIsPublic(p?.isPublic === true))
      .catch(() => setIsPublic(false));
  }, []);

  async function change(next: boolean) {
    const before = isPublic;
    setIsPublic(next);
    setError(false);
    try {
      const r = await fetch("/api/profile", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: next }),
      });
      if (!r.ok) throw new Error();
    } catch {
      setIsPublic(before);
      setError(true);
    }
  }

  return (
    <div className="v-field">
      <span className="v-label">{t("pv.label")}</span>
      <label className="ach-public" style={{ marginTop: 0, opacity: isPublic === null ? 0.6 : 1 }}>
        <input type="checkbox" checked={!!isPublic} disabled={isPublic === null} onChange={(e) => change(e.target.checked)} />
        <span className="ach-switch" aria-hidden><i /></span>
        <span>
          <b>{t("pv.public")}</b>
          <span>{t(isPublic ? "pv.publicOn" : "pv.publicOff")}</span>
        </span>
      </label>
      {error && <span className="v-error">{t("pv.saveError")}</span>}
    </div>
  );
}
