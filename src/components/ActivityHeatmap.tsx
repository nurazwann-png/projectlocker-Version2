"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Project } from "@/types/project";
import { useT } from "@/lib/i18n";
import { heatLevel, localDay, projectDay } from "@/lib/heatmap";

/** One hue, light to dark (empty, then 1 → 4+). */
const LEVELS = [
  "rgba(var(--v-ink-rgb),0.08)",
  "rgba(var(--v-c1-rgb),0.45)",
  "rgba(var(--v-c1-rgb),0.65)",
  "rgba(var(--v-c1-rgb),0.82)",
  "var(--v-c1)",
];

type Cell = { date: string; col: number; row: number; items: Project[] };

export default function ActivityHeatmap({ projects, onOpen }: { projects: Project[]; onOpen?: (p: Project) => void }) {
  const t = useT();
  const months = t("heat.months").split(",");
  const days = t("heat.days").split(",");
  const scroller = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLElement>(null);
  const [tip, setTip] = useState<{ cell: Cell; x: number; y: number; pinned?: boolean } | null>(null);

  const { cells, monthLabels, maxCount, total } = useMemo(() => {
    const byDay: Record<string, Project[]> = {};
    for (const p of projects) {
      const day = projectDay(p);
      if (day) (byDay[day] ??= []).push(p);
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = localDay(today);
    const start = new Date(today);
    start.setDate(today.getDate() - today.getDay() - 51 * 7); // a Sunday: 52 weeks including this one

    const cells: Cell[] = [];
    const monthLabels: { month: number; col: number }[] = [];
    const d = new Date(start);
    let col = 0;
    let total = 0;
    while (localDay(d) <= todayStr) {
      if (d.getDay() === 0) {
        const m = d.getMonth();
        const last = monthLabels[monthLabels.length - 1];
        if (!last || last.month !== m) {
          // labels at least 3 weeks apart: a squeezed first label gives way to the next month
          if (last && col - last.col < 3) monthLabels.pop();
          monthLabels.push({ month: m, col });
        }
      }
      const date = localDay(d);
      const items = byDay[date] ?? [];
      total += items.length;
      cells.push({ date, col, row: d.getDay(), items });
      if (d.getDay() === 6) col++;
      d.setDate(d.getDate() + 1);
    }
    return { cells, monthLabels, maxCount: Math.max(1, ...cells.map((c) => c.items.length)), total };
  }, [projects]);

  // On narrow screens, start at the newest weeks.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [cells.length]);

  const CELL = 12, GAP = 3, STEP = CELL + GAP, LEFT = 30, TOP = 18;
  const width = LEFT + 52 * STEP;
  const height = TOP + 7 * STEP;

  function countText(n: number) {
    return n === 0 ? t("heat.none") : t(n === 1 ? "heat.one" : "heat.many", { n });
  }
  function dayText(date: string) {
    const [y, m, dd] = date.split("-").map(Number);
    return `${days[new Date(y, m - 1, dd).getDay()]}, ${dd} ${months[m - 1]} ${y}`;
  }
  function show(cell: Cell, target: Element, pinned = false) {
    const box = wrap.current?.getBoundingClientRect();
    const r = target.getBoundingClientRect();
    if (!box) return;
    // keep the tooltip (up to 240px wide) inside the box
    const half = Math.min(125, box.width / 2 - 8);
    const x = Math.min(Math.max(r.left + r.width / 2 - box.left, half + 8), box.width - half - 8);
    setTip({ cell, x, y: r.top - box.top, pinned });
  }

  return (
    <section ref={wrap} className="v-heat v-hud v-rise" style={{ animationDelay: "500ms", position: "relative" }} aria-label={t("heat.title")} onMouseLeave={() => setTip(null)}>
      <div className="v-heat-head">
        <span className="v-eyebrow">{t("heat.title")}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <span className="v-mono" style={{ color: "var(--v-text)" }}>{String(total).padStart(2, "0")} <span style={{ color: "var(--v-faint)" }}>{t("heat.count")}</span></span>
          <span className="v-heat-legend" aria-hidden>
            <span className="v-mono" style={{ fontSize: 10, color: "var(--v-faint)", marginRight: 4 }}>{t("heat.less")}</span>
            {LEVELS.map((c) => <i key={c} style={{ background: c }} />)}
            <span className="v-mono" style={{ fontSize: 10, color: "var(--v-faint)", marginLeft: 4 }}>{t("heat.more")}</span>
          </span>
        </div>
      </div>

      <div className="v-heat-body">
      <div className="v-heat-days" aria-hidden>
        {[1, 3, 5].map((r) => (
          <span key={r} style={{ top: `${((TOP + r * STEP + CELL / 2) / height) * 100}%` }}>{days[r]}</span>
        ))}
      </div>
      <div ref={scroller} className="v-heat-scroll" onScroll={() => setTip(null)}>
        <svg viewBox={`0 0 ${width} ${height}`} width="100%" style={{ display: "block", minWidth: 640 }}>
          {monthLabels.map(({ month, col }) => (
            <text key={`${month}-${col}`} x={LEFT + col * STEP} y={10} fontSize={10} fontFamily="Geist Mono, monospace" style={{ fill: "var(--v-faint)" }} letterSpacing="0.5">{months[month]}</text>
          ))}
          <g transform={`translate(${LEFT},${TOP})`}>
            {cells.map((cell) => {
              const n = cell.items.length;
              return (
                <rect
                  key={cell.date}
                  x={cell.col * STEP}
                  y={cell.row * STEP}
                  width={CELL}
                  height={CELL}
                  rx={3}
                  className={n ? "v-heat-cell is-on" : "v-heat-cell"}
                  style={{ fill: LEVELS[heatLevel(n, maxCount)] }}
                  tabIndex={n ? 0 : undefined}
                  role={n ? "button" : undefined}
                  aria-label={n ? `${dayText(cell.date)}: ${countText(n)} (${cell.items.map((p) => p.name).join(", ")})` : undefined}
                  onMouseEnter={(e) => { if (!tip?.pinned) show(cell, e.currentTarget); }}
                  onFocus={(e) => show(cell, e.currentTarget)}
                  onClick={(e) => {
                    if (n === 1 && onOpen) { setTip(null); onOpen(cell.items[0]); }
                    else show(cell, e.currentTarget, n > 1);
                  }}
                  onKeyDown={(e) => {
                    if ((e.key === "Enter" || e.key === " ") && n && onOpen) { e.preventDefault(); onOpen(cell.items[0]); }
                  }}
                />
              );
            })}
          </g>
        </svg>
      </div>
      </div>

      {tip && (
        <div className="v-heat-tip" style={{ left: tip.x, top: tip.y }}>
          <b>{dayText(tip.cell.date)}</b>
          <span>{countText(tip.cell.items.length)}</span>
          {tip.cell.items.length > 0 && (
            <ul>
              {tip.cell.items.slice(0, 4).map((p) => (
                <li key={p.id}>{onOpen ? <button type="button" onClick={() => onOpen(p)}>{p.name}</button> : p.name}</li>
              ))}
              {tip.cell.items.length > 4 && <li>+{tip.cell.items.length - 4}</li>}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
