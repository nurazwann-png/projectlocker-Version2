"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { IX } from "./icons";

type Announcement = { id: string; message: string; tone: string };
const KEY = "locker-dismissed-announcements";

/** Messages from the admins, at the top of the locker. Each can be closed (remembered on this device). */
export default function AnnouncementBar() {
  const t = useT();
  const [rows, setRows] = useState<Announcement[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);

  useEffect(() => {
    try { setHidden(JSON.parse(localStorage.getItem(KEY) ?? "[]")); } catch {}
    fetch("/api/announcement", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => Array.isArray(d) && setRows(d))
      .catch(() => {});
  }, []);

  function close(id: string) {
    const next = [...hidden, id].slice(-50);
    setHidden(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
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
