"use client";

import { useEffect, useMemo, useState } from "react";
import type { Project } from "@/types/project";
import { useT } from "@/lib/i18n";
import { STALE_MONTHS, lastTouched, monthsSince, staleProjects } from "@/lib/projectMeta";
import { IEdit, IX } from "./icons";

const SNOOZE_KEY = "locker-stale-snooze";
const SNOOZE_DAYS = 30;
const SHOW = 3;

/** A gentle nudge to update projects that haven't been touched for six months. */
export default function StaleReminder({ projects, onEdit }: { projects: Project[]; onEdit: (p: Project) => void }) {
  const t = useT();
  const stale = useMemo(() => staleProjects(projects), [projects]);
  const [snoozed, setSnoozed] = useState(true); // hidden until we know

  useEffect(() => {
    try { setSnoozed(Number(localStorage.getItem(SNOOZE_KEY) ?? 0) > Date.now()); } catch { setSnoozed(false); }
  }, []);

  if (snoozed || stale.length === 0) return null;

  function snooze() {
    try { localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 86_400_000)); } catch { /* private mode */ }
    setSnoozed(true);
  }

  return (
    <section className="v-stale" aria-label={t("stale.title", { n: stale.length })}>
      <div className="v-stale-head">
        <span className="v-stale-icon" aria-hidden>⏳</span>
        <div>
          <b>{t("stale.title", { n: stale.length })}</b>
          <p>{t("stale.sub", { m: STALE_MONTHS })}</p>
        </div>
        <button type="button" className="v-icon-btn" onClick={snooze} aria-label={t("stale.snooze")} title={t("stale.snooze")}><IX /></button>
      </div>
      <ul className="v-stale-list">
        {stale.slice(0, SHOW).map((p) => (
          <li key={p.id}>
            <span className="v-stale-name">{p.name}</span>
            <span className="v-mono v-stale-age">{t("stale.age", { m: monthsSince(lastTouched(p)) })}</span>
            <button type="button" className="v-btn v-btn-sm" onClick={() => onEdit(p)}><IEdit /> {t("stale.update")}</button>
          </li>
        ))}
      </ul>
      <div className="v-stale-foot">
        {stale.length > SHOW && <span className="v-hint">{t("stale.more", { n: stale.length - SHOW })}</span>}
        <button type="button" className="v-btn v-btn-sm v-btn-quiet" onClick={snooze}>{t("stale.snooze")}</button>
      </div>
    </section>
  );
}
