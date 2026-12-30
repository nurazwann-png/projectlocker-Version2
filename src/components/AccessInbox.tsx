"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { monogram } from "@/lib/projectMeta";
import { IBell, IUserCheck } from "./icons";

type Person = { id: string; status: string; at: string; name: string; username: string | null; avatarUrl: string | null };
type Inbox = { pending: Person[]; accepted: Person[] };
type Panel = "requests" | "people";

const short = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/**
 * Two buttons in the owner's locker nav:
 * a bell for access requests (Allow / Reject) and, next to it, the people who have access (Remove).
 */
export default function AccessInbox() {
  const t = useT();
  const [inbox, setInbox] = useState<Inbox>({ pending: [], accepted: [] });
  const [open, setOpen] = useState<Panel | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    fetch("/api/access", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Inbox | null) => d && setInbox(d))
      .catch(() => {});
  }, []);

  // Load now, when the tab comes back into view, and every 2 minutes.
  useEffect(() => {
    load();
    const onFocus = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onFocus);
    const timer = setInterval(onFocus, 120_000);
    // The email's "Review request" button opens the locker with ?access=1
    if (new URLSearchParams(location.search).get("access") === "1") {
      setOpen("requests");
      history.replaceState(null, "", location.pathname);
    }
    return () => { document.removeEventListener("visibilitychange", onFocus); clearInterval(timer); };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  function toggle(panel: Panel) {
    setOpen((o) => (o === panel ? null : panel));
    if (open !== panel) load();
  }

  async function answer(p: Person, action: "accept" | "reject" | "remove") {
    if (action === "remove" && !confirm(t("ar.removeConfirm", { n: p.name }))) return;
    setBusy(p.id);
    try {
      await fetch(`/api/access/requests/${p.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
    } finally {
      setBusy(null);
      load();
    }
  }

  const count = inbox.pending.length;
  const people = inbox.accepted.length;
  const list = open === "people" ? inbox.accepted : inbox.pending;

  return (
    <div className="am-wrap ai-wrap" ref={ref}>
      <button
        type="button"
        className="ai-bell"
        aria-haspopup="dialog"
        aria-expanded={open === "requests"}
        aria-label={count ? `${t("ar.inbox")} (${count})` : t("ar.inbox")}
        title={t("ar.inbox")}
        onClick={() => toggle("requests")}
      >
        <IBell />
        {count > 0 && <span className="ai-count">{count > 9 ? "9+" : count}</span>}
      </button>
      <button
        type="button"
        className="ai-bell"
        aria-haspopup="dialog"
        aria-expanded={open === "people"}
        aria-label={people ? `${t("ar.people")} (${people})` : t("ar.people")}
        title={t("ar.people")}
        onClick={() => toggle("people")}
      >
        <IUserCheck />
        {people > 0 && <span className="ai-count is-quiet">{people > 99 ? "99+" : people}</span>}
      </button>

      {open && (
        <div className="am-menu ai-panel" role="dialog" aria-label={open === "people" ? t("ar.people") : t("ar.inbox")}>
          <div className="ai-head">
            <strong>{open === "people" ? t("ar.people") : t("ar.inbox")}</strong>
            {open === "people" && <span className="ai-sub">{t("ar.peopleSub")}</span>}
          </div>
          {list.length === 0 ? (
            <p className="ai-empty">{open === "people" ? t("ar.noAccess") : t("ar.noRequests")}</p>
          ) : (
            <ul className="ai-list">
              {list.map((p) => (
                <li key={p.id} className="ai-row">
                  <span className="ai-avatar">
                    {p.avatarUrl ? <img src={p.avatarUrl} alt="" /> : monogram(p.name)}
                  </span>
                  <span className="ai-who">
                    <strong>{p.name}</strong>
                    <span>{open === "people" ? t("ar.since", { d: short(p.at) }) : t("ar.wants")}</span>
                  </span>
                  <span className="ai-acts">
                    {open === "people" ? (
                      <button type="button" className="v-btn v-btn-sm v-btn-quiet" disabled={busy === p.id} onClick={() => answer(p, "remove")}>{t("ar.remove")}</button>
                    ) : (
                      <>
                        <button type="button" className="v-btn v-btn-sm v-btn-primary" disabled={busy === p.id} onClick={() => answer(p, "accept")}>{t("ar.allow")}</button>
                        <button type="button" className="v-btn v-btn-sm" disabled={busy === p.id} onClick={() => answer(p, "reject")}>{t("ar.reject")}</button>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
