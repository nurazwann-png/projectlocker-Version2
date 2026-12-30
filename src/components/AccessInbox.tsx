"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { monogram } from "@/lib/projectMeta";
import { IBell } from "./icons";

type Person = { id: string; status: string; at: string; name: string; username: string | null; avatarUrl: string | null };
type Inbox = { pending: Person[]; accepted: Person[] };

const short = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** The owner's bell: access requests to allow or reject, and the people who have access. */
export default function AccessInbox() {
  const t = useT();
  const [inbox, setInbox] = useState<Inbox>({ pending: [], accepted: [] });
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"requests" | "access">("requests");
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
      setOpen(true);
      history.replaceState(null, "", location.pathname);
    }
    return () => { document.removeEventListener("visibilitychange", onFocus); clearInterval(timer); };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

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
  const list = tab === "requests" ? inbox.pending : inbox.accepted;

  return (
    <div className="am-wrap" ref={ref}>
      <button
        type="button"
        className="ai-bell"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={count ? `${t("ar.inbox")} (${count})` : t("ar.inbox")}
        title={t("ar.inbox")}
        onClick={() => { setOpen((o) => !o); if (!open) { setTab(count || !inbox.accepted.length ? "requests" : "access"); load(); } }}
      >
        <IBell />
        {count > 0 && <span className="ai-count">{count > 9 ? "9+" : count}</span>}
      </button>
      {open && (
        <div className="am-menu ai-panel" role="dialog" aria-label={t("ar.inbox")}>
          <div className="ai-head">
            <strong>{t("ar.inbox")}</strong>
            <div className="ai-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={tab === "requests"} onClick={() => setTab("requests")}>
                {t("ar.tabRequests")}{count > 0 && <span className="ai-pill">{count}</span>}
              </button>
              <button type="button" role="tab" aria-selected={tab === "access"} onClick={() => setTab("access")}>
                {t("ar.tabAccess")}{inbox.accepted.length > 0 && <span className="ai-pill is-quiet">{inbox.accepted.length}</span>}
              </button>
            </div>
          </div>
          {list.length === 0 ? (
            <p className="ai-empty">{tab === "requests" ? t("ar.noRequests") : t("ar.noAccess")}</p>
          ) : (
            <ul className="ai-list">
              {list.map((p) => (
                <li key={p.id} className="ai-row">
                  <span className="ai-avatar">
                    {p.avatarUrl ? <img src={p.avatarUrl} alt="" /> : monogram(p.name)}
                  </span>
                  <span className="ai-who">
                    <strong>{p.name}</strong>
                    <span>{tab === "requests" ? t("ar.wants") : t("ar.since", { d: short(p.at) })}</span>
                  </span>
                  <span className="ai-acts">
                    {tab === "requests" ? (
                      <>
                        <button type="button" className="v-btn v-btn-sm v-btn-primary" disabled={busy === p.id} onClick={() => answer(p, "accept")}>{t("ar.allow")}</button>
                        <button type="button" className="v-btn v-btn-sm" disabled={busy === p.id} onClick={() => answer(p, "reject")}>{t("ar.reject")}</button>
                      </>
                    ) : (
                      <button type="button" className="v-btn v-btn-sm v-btn-quiet" disabled={busy === p.id} onClick={() => answer(p, "remove")}>{t("ar.remove")}</button>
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
