"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { IX } from "./icons";

type Announcement = { id: string; message: string; tone: string };
// Closing hides an announcement for this visit only (sessionStorage: kept while
// the app/tab stays open, cleared when it's closed). It comes back on the next
// visit until it ends or an admin removes it.
const KEY = "locker-closed-announcements";
const OLD_KEY = "locker-dismissed-announcements"; // used to hide them for good

/** Messages from the admins, at the top of the locker. Closing one hides it until the next visit. */
export default function AnnouncementBar() {
  const t = useT();
  const [rows, setRows] = useState<Announcement[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);

  useEffect(() => {
    try {
      localStorage.removeItem(OLD_KEY);
      setHidden(JSON.parse(sessionStorage.getItem(KEY) ?? "[]"));
    } catch {}
    fetch("/api/announcement", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => Array.isArray(d) && setRows(d))
      .catch(() => {});
  }, []);

  function close(id: string) {
    const next = [...hidden, id].slice(-50);
    setHidden(next);
    try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  }

  const show = rows.filter((a) => !hidden.includes(a.id));
  if (!show.length) return null;
  return (
    <div className="v-wrap an-wrap">
      {show.map((a) => (
        <div key={a.id} className={`an-bar is-${a.tone}`} role="status">
          <span className="an-tag">{t(a.tone === "warning" ? "an.important" : "an.notice")}</span>
          <p>{a.message}</p>
          <button type="button" className="an-x" onClick={() => close(a.id)} aria-label={t("common.close")}><IX /></button>
        </div>
      ))}
    </div>
  );
}
