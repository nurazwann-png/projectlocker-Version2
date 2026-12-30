"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/lib/session";
import { useT } from "@/lib/i18n";
import { ICheck, IUsers } from "./icons";

type Status = { status: "none" | "pending" | "accepted" | "rejected" | "owner"; retryAt?: string | null };

/** On a private portfolio: ask the owner for access, like a friend request. */
export default function AccessRequestBox({ username, onAccepted }: { username: string; onAccepted?: () => void }) {
  const t = useT();
  const { isLoaded, isSignedIn } = useSession();
  const [state, setState] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const url = `/api/access/user/${encodeURIComponent(username)}`;

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    fetch(url, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: Status | null) => {
        setState(s);
        if (s?.status === "accepted") onAccepted?.();
      })
      .catch(() => {});
  }, [url, isLoaded, isSignedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(method: "POST" | "DELETE") {
    setBusy(true);
    setError(false);
    try {
      const r = await fetch(url, { method, credentials: "include" });
      const body = await r.json().catch(() => null);
      if (body?.status) setState(body);
      else setError(true);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (!isLoaded) return null;
  if (!isSignedIn) {
    return (
      <Link href={`/sign-in?redirect_url=${encodeURIComponent(`/u/${username}`)}`} className="v-btn v-btn-primary">
        <IUsers /> {t("ar.signIn")}
      </Link>
    );
  }
  if (!state || state.status === "owner" || state.status === "accepted") return null;

  if (state.status === "pending") {
    return (
      <div className="ar-box">
        <p className="ar-note is-ok"><ICheck /> {t("ar.pending")}</p>
        <button type="button" className="v-btn v-btn-sm v-btn-quiet" disabled={busy} onClick={() => send("DELETE")}>{t("ar.cancel")}</button>
      </div>
    );
  }

  const waitUntil = state.status === "rejected" && state.retryAt ? new Date(state.retryAt) : null;
  return (
    <div className="ar-box">
      {state.status === "rejected" && (
        <p className="ar-note">
          {t("ar.rejected")}
          {waitUntil && <> {t("ar.retry", { d: waitUntil.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) })}</>}
        </p>
      )}
      {!waitUntil && (
        <button type="button" className="v-btn v-btn-primary" disabled={busy} onClick={() => send("POST")}>
          <IUsers /> {busy ? t("ar.sending") : t("ar.request")}
        </button>
      )}
      {error && <p className="ar-note is-bad">{t("ar.error")}</p>}
    </div>
  );
}
