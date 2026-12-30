"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";

type Rank = { id: string; name: string; visitors: number; visits: number; prevVisitors: number; trend: number | null };
type Data = { days: number; popular: string | null; totals: { visitors: number; visits: number }; projects: Rank[] };
type Detail = {
  totalViews: number; uniqueViewers: number; guests: number;
  viewers: { viewerName: string; viewerId: string; count: number; lastSeen: string }[];
  sources: Record<string, number>; devices: { mobile: number; desktop: number };
  daily: { date: string; count: number }[];
};

const PERIODS = [7, 30, 0] as const;

/** The owner's projects ranked by how many different people opened them. Only the owner sees this. */
export default function PopularProjects({ onOpen, onPopular, refreshKey }: { onOpen: (projectId: string) => void; onPopular?: (projectId: string | null) => void; refreshKey?: number }) {
  const t = useT();
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setFailed(false);
    fetch(`/api/projects/popular?days=${days}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { if (!live) return; setData(d); onPopular?.(d.popular ?? null); })
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [days, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed && !data) return null;
  const rows = data?.projects ?? [];
  const max = Math.max(1, ...rows.map((r) => r.visitors));
  const anyone = rows.some((r) => r.visitors > 0);

  return (
    <section className="v-heat v-hud v-pop" aria-label={t("pp.title")}>
      <div className="v-heat-head">
        <span className="v-eyebrow">{t("pp.title")}</span>
        <div className="v-pop-tools">
          {data && <span className="v-mono" style={{ color: "var(--v-text)" }}>{String(data.totals.visitors).padStart(2, "0")} <span style={{ color: "var(--v-faint)" }}>{t("pp.visitorsTotal")}</span></span>}
          <div className="v-seg" role="group" aria-label={t("pp.period")}>
            {PERIODS.map((p) => (
              <button key={p} type="button" aria-pressed={days === p} onClick={() => { setDays(p); setOpen(null); }}>
                {p === 0 ? t("pp.all") : t("pp.days", { n: p })}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!data ? <p className="v-hint">{t("pp.loading")}</p> : !anyone ? (
        <p className="v-hint" style={{ margin: "4px 0 2px" }}>{days === 0 ? t("pp.emptyAll") : t("pp.empty", { n: days })}</p>
      ) : (
        <ol className="v-pop-list">
          {rows.filter((r) => r.visitors > 0).slice(0, 8).map((r, i) => (
            <li key={r.id} className={open === r.id ? "is-open" : ""}>
              <button type="button" className="v-pop-row" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                <span className="v-pop-rank v-mono">{String(i + 1).padStart(2, "0")}</span>
                <span className="v-pop-name">
                  {r.name}
                  {data.popular === r.id && <span className="v-pop-hot">🔥 {t("pp.popular")}</span>}
                </span>
                <span className="v-pop-bar" aria-hidden><i style={{ width: `${(r.visitors / max) * 100}%` }} /></span>
                <span className="v-pop-num"><b>{r.visitors}</b> {t(r.visitors === 1 ? "pp.visitor" : "pp.visitors")}</span>
                <Trend r={r} days={days} />
              </button>
              {open === r.id && <ProjectDetail id={r.id} onOpen={() => onOpen(r.id)} />}
            </li>
          ))}
        </ol>
      )}
      <p className="v-hint v-pop-note">{t("pp.note")}</p>
    </section>
  );
}

function Trend({ r, days }: { r: Rank; days: number }) {
  const t = useT();
  if (!days) return <span className="v-pop-trend" />;
  if (r.trend === null) return <span className="v-pop-trend is-new" title={t("pp.trendNewHint", { n: days })}>{r.visitors ? t("pp.new") : "—"}</span>;
  if (r.trend === 0) return <span className="v-pop-trend" title={t("pp.trendHint", { n: days })}>= 0%</span>;
  const up = r.trend > 0;
  return (
    <span className={`v-pop-trend ${up ? "is-up" : "is-down"}`} title={t("pp.trendHint", { n: days })} aria-label={`${up ? t("pp.up") : t("pp.down")} ${Math.abs(r.trend)}%`}>
      {up ? "▲" : "▼"} {Math.abs(r.trend)}%
    </span>
  );
}

function ProjectDetail({ id, onOpen }: { id: string; onOpen: () => void }) {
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
