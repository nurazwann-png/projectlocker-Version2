"use client";

import { useEffect, useMemo, useState } from "react";
import type { Project } from "@/types/project";
import { useT } from "@/lib/i18n";

const MAX = 4;
const TURN_MS = 4500;

const hostOf = (url: string) => {
  try { return new URL(url).host.replace(/^www\./, ""); } catch { return ""; }
};

/**
 * A fanned stack of the owner's projects as floating browser windows, filling the hero's right
 * side. The front window changes every few seconds; clicking it opens that project.
 */
export default function HeroShowcase({ projects, onOpen }: { projects: Project[]; onOpen: (p: Project) => void }) {
  const t = useT();
  const picks = useMemo(() => [...projects]
    .sort((a, b) =>
      Number(!!b.pinned) - Number(!!a.pinned)
      || Number(!!b.thumbnail) - Number(!!a.thumbnail)
      || Number(b.status === "Live") - Number(a.status === "Live")
      || b.createdAt.localeCompare(a.createdAt))
    .slice(0, MAX), [projects]);

  const [front, setFront] = useState(0);
  const [hover, setHover] = useState(false);
  const n = picks.length;

  useEffect(() => {
    if (n < 2 || hover || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setTimeout(() => setFront((f) => (f + 1) % n), TURN_MS);
    return () => clearTimeout(id);
  }, [front, hover, n]);

  useEffect(() => { if (front >= n) setFront(0); }, [front, n]);

  if (n === 0) return null;

  return (
    <div className="hs" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} aria-label={t("hs.label")}>
      <div className="hs-glow" aria-hidden />
      {picks.map((p, i) => {
        const depth = (i - front + n) % n; // 0 = front
        const host = hostOf(p.liveUrl);
        return (
          <button
            key={p.id}
            type="button"
            className={`hs-card is-d${depth}`}
            style={{ zIndex: 10 - depth }}
            tabIndex={depth === 0 ? 0 : -1}
            aria-hidden={depth !== 0}
            onClick={() => (depth === 0 ? onOpen(p) : setFront(i))}
            title={p.name}
          >
            <span className="hs-bar" aria-hidden>
              <i /><i /><i />
              <span className="hs-url">{host || p.name.toLowerCase().replace(/\s+/g, "-")}</span>
            </span>
            <span className="hs-shot">
              {p.thumbnail
                ? <img src={p.thumbnail} alt="" loading="lazy" draggable={false} />
                : <span className="hs-blank"><span>{p.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span></span>}
            </span>
            <span className="hs-foot">
              <span className={`v-led${p.status === "Live" ? " is-live" : ""}`} style={p.status === "Live" ? undefined : { background: p.status === "Maintenance" ? "#f59e0b" : "var(--v-faint)" }} />
              <span className="hs-name">{p.name}</span>
              {p.techStack[0] && <span className="hs-tech v-mono">{p.techStack.slice(0, 2).join(" / ")}</span>}
            </span>
          </button>
        );
      })}
      {n > 1 && (
        <div className="hs-dots" role="group" aria-label={t("hs.label")}>
          {picks.map((p, i) => (
            <button key={p.id} type="button" aria-current={i === front} aria-label={p.name} onClick={() => setFront(i)} />
          ))}
        </div>
      )}
    </div>
  );
}
