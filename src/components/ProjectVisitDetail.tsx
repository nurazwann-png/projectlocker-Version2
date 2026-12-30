"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";

type Detail = {
  totalViews: number; uniqueViewers: number; guests: number;
  viewers: { viewerName: string; viewerId: string; count: number; lastSeen: string }[];
  sources: Record<string, number>; devices: { mobile: number; desktop: number };
  daily: { date: string; count: number }[];
};

/** All-time visit details for one project, shown when a row is opened on the Analytics page. */
export default function ProjectDetail({ id, onOpen }: { id: string; onOpen: () => void }) {
  const t = useT();
  const [d, setD] = useState<Detail | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    fetch(`/api/projects/${id}/views`, { credentials: "include" }).then((r) => (r.ok ? r.json() : null)).then(setD).catch(() => {});
  }, [id]);
  if (!d) return <div className="v-pop-detail"><p className="v-hint">{t("pp.loading")}</p></div>;

  const total = Math.max(1, d.totalViews);
  const pct = (n: number) => `${Math.round((n / total) * 100)}%`;
  const max = Math.max(1, ...d.daily.map((x) => x.count));
  const months = t("heat.months").split(",");
  const fmt = (iso: string) => { const [, m, dd] = iso.split("-").map(Number); return `${dd} ${months[m - 1]}`; };
  const h = hover === null ? null : d.daily[hover];

  return (
    <div className="v-pop-detail">
      <div className="v-pop-daily">
        <div className="v-pop-daily-head">
          <span className="v-mono">{t("pp.daily")}</span>
          {h && <span className="v-pop-daily-tip">{fmt(h.date)}: <b>{h.count}</b> {t(h.count === 1 ? "pp.visitor" : "pp.visitors")}</span>}
        </div>
        <div className="v-pop-daily-plot" onMouseLeave={() => setHover(null)}>
          {d.daily.map((x, i) => (
            <button key={x.date} type="button" className={hover === i ? "is-on" : ""} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onClick={() => setHover(i)} aria-label={`${fmt(x.date)}: ${x.count}`}>
              <i style={{ height: x.count ? `${Math.max(8, (x.count / max) * 100)}%` : 0 }} />
            </button>
          ))}
        </div>
        <div className="v-pop-daily-axis v-mono"><span>{fmt(d.daily[0].date)}</span><span>{t("pp.today")}</span></div>
      </div>

      <span className="v-pop-alltime v-mono">{t("pp.allTime", { n: d.uniqueViewers, v: d.totalViews })}</span>
      <div className="v-pop-facts">
        <div>
          <span className="v-mono">{t("pp.from")}</span>
          <p>{t("pp.srcLink")} <b>{pct(d.sources.link ?? 0)}</b> · {t("pp.srcCommunity")} <b>{pct(d.sources.community ?? 0)}</b> · {t("pp.srcProfile")} <b>{pct(d.sources.profile ?? 0)}</b></p>
        </div>
        <div>
          <span className="v-mono">{t("pp.device")}</span>
          <p>{t("pp.mobile")} <b>{pct(d.devices.mobile)}</b> · {t("pp.desktop")} <b>{pct(d.devices.desktop)}</b></p>
        </div>
        <div>
          <span className="v-mono">{t("pp.who")}</span>
          <p>
            {[
              d.viewers.slice(0, 6).map((v) => `@${v.viewerName}`).join(", ") + (d.viewers.length > 6 ? ` +${d.viewers.length - 6}` : ""),
              d.guests > 0 ? t("pp.guests", { n: d.guests }) : "",
            ].filter(Boolean).join(" · ") || "—"}
          </p>
        </div>
      </div>
      <button type="button" className="v-btn v-btn-sm" onClick={onOpen}>{t("pp.openProject")}</button>
    </div>
  );
}
