"use client";

import { useEffect, useMemo, useState } from "react";
import { useT } from "@/lib/i18n";
import { ISearch } from "./icons";
import ProjectVisitDetail from "./ProjectVisitDetail";

type Row = { id: string; name: string; status: string; visitors: number; visits: number; prevVisitors: number; trend: number | null; lastVisit: string | null };
type Data = {
  days: number;
  popular: string | null;
  popularMin: number;
  totals: { visitors: number; visits: number; visitorsTrend: number | null; visitsTrend: number | null; projectsVisited: number; projects: number; everVisitors: number };
  series: { start: string; count: number }[];
  sources: Record<"link" | "community" | "profile", number>;
  devices: { mobile: number; desktop: number };
  weekdays: number[];
  members: { name: string; visits: number; projects: number; last: string }[];
  namedGuests: { name: string; visits: number; projects: number; last: string }[];
  /** Guests who never typed a name */
  guests: number;
  links: { id: string; label: string | null; status: string; viewCount: number; lastViewedAt: string | null; createdAt: string }[];
  projects: Row[];
};
type Sort = "visitors" | "up" | "down" | "recent" | "name";

const PERIODS = [7, 30, 90, 365] as const;
const SHOW = 10;

/** The owner's Analytics tab: how many people look at the work, from where, and which projects they open. */
export default function AnalyticsView({ onOpenProject }: { onOpenProject: (id: string) => void }) {
  const t = useT();
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setFailed(false);
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    fetch(`/api/analytics?days=${days}&tz=${encodeURIComponent(tz)}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [days]);

  const periodLabel = days === 365 ? t("an2.year") : t("pp.days", { n: days });

  return (
    <div className="an-page v-rise">
      <div className="an-top">
        <p className="v-hint" style={{ margin: 0 }}>{t("an2.intro")}</p>
        <div className="v-seg" role="group" aria-label={t("pp.period")}>
          {PERIODS.map((p) => (
            <button key={p} type="button" aria-pressed={days === p} onClick={() => setDays(p)}>
              {p === 365 ? t("an2.year") : t("pp.days", { n: p })}
            </button>
          ))}
        </div>
      </div>

      {failed && !data ? <p className="v-error">{t("an2.failed")}</p> : !data ? <p className="v-hint">{t("pp.loading")}</p> : (
        <>
          <div className="an-kpis">
            <Kpi label={t("an2.visitors")} value={data.totals.visitors} trend={data.totals.visitorsTrend} hint={t("pp.trendHint", { n: days })} />
            <Kpi label={t("an2.visits")} value={data.totals.visits} trend={data.totals.visitsTrend} hint={t("pp.trendHint", { n: days })} />
            <Kpi label={t("an2.visited")} value={data.totals.projectsVisited} suffix={` / ${data.totals.projects}`} />
            <Kpi label={t("an2.ever")} value={data.totals.everVisitors} />
          </div>

          <section className="an-card">
            <Head title={days > 90 ? t("an2.perWeek") : t("an2.perDay")} right={periodLabel} />
            <Bars series={data.series} weekly={days > 90} />
          </section>

          <div className="an-three">
            <section className="an-card">
              <Head title={t("pp.from")} />
              <Split items={[
                { label: t("pp.srcLink"), value: data.sources.link },
                { label: t("pp.srcCommunity"), value: data.sources.community },
                { label: t("pp.srcProfile"), value: data.sources.profile },
              ]} />
            </section>
            <section className="an-card">
              <Head title={t("pp.device")} />
              <Split items={[{ label: t("pp.mobile"), value: data.devices.mobile }, { label: t("pp.desktop"), value: data.devices.desktop }]} />
            </section>
            <section className="an-card">
              <Head title={t("an2.weekdays")} />
              <Weekdays counts={data.weekdays} />
            </section>
          </div>

          <ProjectsTable data={data} onOpenProject={onOpenProject} />

          <div className="an-two">
            <section className="an-card">
              <Head title={t("an2.members")} right={periodLabel} />
              {data.members.length === 0 && data.namedGuests.length === 0 && data.guests === 0 ? <p className="v-hint">{t("an2.noVisitors")}</p> : (
                <ul className="an-list">
                  {data.members.map((m) => (
                    <li key={m.name}>
                      <span className="an-list-name">@{m.name}</span>
                      <span className="an-list-sub">{t("an2.memberLine", { v: m.visits, p: m.projects })}</span>
                    </li>
                  ))}
                  {data.namedGuests.map((g, i) => (
                    <li key={`g${i}`}>
                      <span className="an-list-name">{g.name} <span className="an-guest-tag">{t("an2.guestTag")}</span></span>
                      <span className="an-list-sub">{t("an2.memberLine", { v: g.visits, p: g.projects })}</span>
                    </li>
                  ))}
                  {data.guests > 0 && <li><span className="an-list-name is-dim">{t("pp.guests", { n: data.guests })}</span><span className="an-list-sub">{t("an2.guestsNote")}</span></li>}
                </ul>
              )}
            </section>
            <section className="an-card">
              <Head title={t("an2.links")} right={t("an2.allTime")} />
              {data.links.length === 0 ? <p className="v-hint">{t("an2.noLinks")}</p> : (
                <ul className="an-list">
                  {data.links.slice(0, 8).map((l) => (
                    <li key={l.id}>
                      <span className="an-list-name">{l.label || t("an2.linkUnnamed", { d: shortDate(l.createdAt, t("heat.months")) })}</span>
                      <span className="an-list-sub">
                        <b className={`an-link-status is-${l.status}`}>{t(l.status === "active" ? "an2.linkOpen" : "an2.linkClosed")}</b>
                        {" · "}{t("an2.linkOpens", { n: l.viewCount })}
                        {l.lastViewedAt && <> · {t("an2.linkLast", { d: shortDate(l.lastViewedAt, t("heat.months")) })}</>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <p className="v-hint an-note">{t("pp.note")}</p>
        </>
      )}
    </div>
  );
}

function shortDate(iso: string, monthsCsv: string) {
  const d = new Date(iso);
  return `${d.getDate()} ${monthsCsv.split(",")[d.getMonth()]} ${d.getFullYear()}`;
}

function Head({ title, right }: { title: string; right?: string }) {
  return <div className="an-head"><span className="v-eyebrow">{title}</span>{right && <span className="v-mono an-head-right">{right}</span>}</div>;
}

function TrendText({ trend, hint }: { trend: number | null; hint?: string }) {
  const t = useT();
  if (trend === null) return <span className="an-trend" title={hint}>—</span>;
  if (trend === 0) return <span className="an-trend" title={hint}>= 0%</span>;
  const up = trend > 0;
  return <span className={`an-trend ${up ? "is-up" : "is-down"}`} title={hint} aria-label={`${up ? t("pp.up") : t("pp.down")} ${Math.abs(trend)}%`}>{up ? "▲" : "▼"} {Math.abs(trend)}%</span>;
}

function Kpi({ label, value, suffix, trend, hint }: { label: string; value: number; suffix?: string; trend?: number | null; hint?: string }) {
  return (
    <div className="an-kpi">
      <span className="an-kpi-label">{label}</span>
      <b>{value}{suffix && <small>{suffix}</small>}</b>
      {trend !== undefined && <TrendText trend={trend} hint={hint} />}
    </div>
  );
}

/** Visitors per day or week. Thin bars; hover, focus or tap shows the exact number. */
function Bars({ series, weekly }: { series: { start: string; count: number }[]; weekly: boolean }) {
  const t = useT();
  const months = t("heat.months").split(",");
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...series.map((s) => s.count));
  const fmt = (k: string) => { const [, m, d] = k.split("-").map(Number); return `${d} ${months[m - 1]}`; };
  const h = hover === null ? null : series[hover];
  const total = series.reduce((n, s) => n + s.count, 0);
  if (!total) return <p className="v-hint" style={{ margin: "8px 0" }}>{t("an2.noVisitors")}</p>;
  return (
    <div className="an-bars">
      <div className="an-bars-tip">
        {h ? <>{weekly ? t("an2.weekOf", { d: fmt(h.start) }) : fmt(h.start)}: <b>{h.count}</b> {t(h.count === 1 ? "pp.visitor" : "pp.visitors")}</> : <span className="v-hint">{t("an2.hoverHint")}</span>}
      </div>
      <div className="an-bars-plot" onMouseLeave={() => setHover(null)}>
        <span className="an-bars-max v-mono">{max}</span>
        {series.map((s, i) => (
          <button key={s.start} type="button" className={hover === i ? "is-on" : ""} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onClick={() => setHover(i)}
            aria-label={`${weekly ? t("an2.weekOf", { d: fmt(s.start) }) : fmt(s.start)}: ${s.count}`}>
            <i style={{ height: s.count ? `${Math.max(4, (s.count / max) * 100)}%` : 0 }} />
          </button>
        ))}
      </div>
      <div className="an-bars-axis v-mono"><span>{fmt(series[0].start)}{weekly ? ` ${series[0].start.slice(0, 4)}` : ""}</span><span>{t("pp.today")}</span></div>
    </div>
  );
}

/** Shares of a whole as labelled bars (count and percent in text, so colour is never the only cue). */
function Split({ items }: { items: { label: string; value: number }[] }) {
  const t = useT();
  const total = items.reduce((n, i) => n + i.value, 0);
  if (!total) return <p className="v-hint">{t("an2.noVisitors")}</p>;
  return (
    <ul className="an-split">
      {items.map((i) => {
        const pct = Math.round((i.value / total) * 100);
        return (
          <li key={i.label}>
            <div className="an-split-top"><span>{i.label}</span><span><b>{pct}%</b> <span className="v-mono">({i.value})</span></span></div>
            <span className="an-split-bar"><i style={{ width: `${pct}%` }} /></span>
          </li>
        );
      })}
    </ul>
  );
}

function Weekdays({ counts }: { counts: number[] }) {
  const t = useT();
  const names = t("heat.days").split(",");
  const max = Math.max(1, ...counts);
  const total = counts.reduce((n, c) => n + c, 0);
  if (!total) return <p className="v-hint">{t("an2.noVisitors")}</p>;
  const order = [1, 2, 3, 4, 5, 6, 0]; // Monday first
  const best = counts.indexOf(Math.max(...counts));
  return (
    <>
      <div className="an-week">
        {order.map((d) => (
          <div key={d} className={d === best ? "is-best" : ""} title={`${names[d]}: ${counts[d]}`}>
            <span className="an-week-bar"><i style={{ height: counts[d] ? `${Math.max(6, (counts[d] / max) * 100)}%` : 0 }} /></span>
            <span className="v-mono">{names[d]}</span>
          </div>
        ))}
      </div>
      <p className="an-week-best">{t("an2.busiest", { d: names[best] })}</p>
    </>
  );
}

function ProjectsTable({ data, onOpenProject }: { data: Data; onOpenProject: (id: string) => void }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("visitors");
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const max = Math.max(1, ...data.projects.map((p) => p.visitors));

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = data.projects.filter((p) => !s || p.name.toLowerCase().includes(s));
    const tr = (p: Row) => p.trend ?? (p.visitors > 0 ? 1000 : -1000); // new ones count as rising
    const by: Record<Sort, (a: Row, b: Row) => number> = {
      visitors: (a, b) => b.visitors - a.visitors || b.visits - a.visits || a.name.localeCompare(b.name),
      up: (a, b) => tr(b) - tr(a) || b.visitors - a.visitors,
      // projects with nothing to compare (never visited, or new) are not falling: they go last
      down: (a, b) => (a.trend ?? Infinity) - (b.trend ?? Infinity) || b.prevVisitors - a.prevVisitors,
      recent: (a, b) => (b.lastVisit ?? "").localeCompare(a.lastVisit ?? ""),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return [...list].sort(by[sort]);
  }, [data.projects, q, sort]);

  const shown = all || q ? rows : rows.slice(0, SHOW);
  const unvisited = data.projects.filter((p) => p.visitors === 0).length;

  return (
    <section className="an-card">
      <Head title={t("pp.title")} right={unvisited ? t("an2.unvisitedCount", { n: unvisited }) : undefined} />
      {data.projects.length > 5 && (
        <div className="an-tools">
          <label className="v-search" style={{ flex: 1, minWidth: 180 }}>
            <ISearch />
            <input className="v-input" placeholder={t("an2.search")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("an2.search")} />
          </label>
          <select className="v-input" style={{ width: "auto" }} value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t("an2.sort")}>
            <option value="visitors">{t("an2.sortVisitors")}</option>
            <option value="up">{t("an2.sortUp")}</option>
            <option value="down">{t("an2.sortDown")}</option>
            <option value="recent">{t("an2.sortRecent")}</option>
            <option value="name">{t("an2.sortName")}</option>
          </select>
        </div>
      )}
      {shown.length === 0 ? <p className="v-hint">{t("an2.noMatch")}</p> : (
        <ol className="v-pop-list">
          {shown.map((r) => {
            const rank = data.projects.indexOf(r) + 1;
            return (
              <li key={r.id} className={open === r.id ? "is-open" : ""}>
                <button type="button" className="v-pop-row" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                  <span className="v-pop-rank v-mono">{String(rank).padStart(2, "0")}</span>
                  <span className="v-pop-name">
                    {r.name}
                    {data.popular === r.id && <span className="v-pop-hot" title={t("pp.popularHint")}>🔥 {t("pp.popular")}</span>}
                  </span>
                  <span className="v-pop-bar" aria-hidden>{r.visitors > 0 && <i style={{ width: `${(r.visitors / max) * 100}%` }} />}</span>
                  <span className="v-pop-num">
                    {r.visitors ? <><b>{r.visitors}</b> {t(r.visitors === 1 ? "pp.visitor" : "pp.visitors")}</> : <span className="an-unvisited">{t("an2.unvisited")}</span>}
                  </span>
                  <span className={`v-pop-trend${r.trend === null ? (r.visitors ? " is-new" : "") : r.trend > 0 ? " is-up" : r.trend < 0 ? " is-down" : ""}`} title={t("pp.trendHint", { n: data.days })}>
                    {r.trend === null ? (r.visitors ? t("pp.new") : "—") : r.trend === 0 ? "= 0%" : `${r.trend > 0 ? "▲" : "▼"} ${Math.abs(r.trend)}%`}
                  </span>
                </button>
                {open === r.id && <ProjectVisitDetail id={r.id} onOpen={() => onOpenProject(r.id)} />}
              </li>
            );
          })}
        </ol>
      )}
      {!q && rows.length > SHOW && (
        <button type="button" className="v-btn v-btn-sm v-btn-quiet an-more" onClick={() => setAll(!all)}>
          {all ? t("an2.showLess") : t("an2.showAll", { n: rows.length })}
        </button>
      )}
    </section>
  );
}
