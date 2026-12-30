"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export interface WheelItem {
  key: string;
  src: string;
  label: string;
  video?: boolean;
}

/** Keeps a target angle on the same turn as the current one, so the wheel takes the short way round. */
const near = (target: number, current: number) => target + 360 * Math.round((current - target) / 360);

/**
 * Photos hung like cabins on a ferris wheel. The wheel turns slowly on its own; the cabin at the
 * bottom (the boarding spot) is the one in focus. Drag the wheel, use the arrows or click a cabin
 * to bring it down; click the cabin in focus to open it.
 */
export default function FerrisWheel({ items, focus, onFocus, onOpen, labels }: {
  items: WheelItem[];
  focus: number;
  onFocus: (index: number) => void;
  onOpen: (index: number) => void;
  labels: { prev: string; next: string; pause: string; play: string; hint: string };
}) {
  const n = items.length;
  const step = 360 / n;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  const [rot, setRot] = useState(180); // item i sits at i*step + rot degrees, clockwise from the top; 180 = bottom
  const rotRef = useRef(180);
  const targetRef = useRef<number | null>(null);
  const [playing, setPlaying] = useState(true);
  const hoverRef = useRef(false);
  const dragRef = useRef<{ start: number; rot: number; moved: boolean } | null>(null);
  const justDraggedRef = useRef(false);
  const focusRef = useRef(focus);

  // Size to the available width
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.min(640, Math.max(280, e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Respect "reduce motion"
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, []);

  const focusedAt = useCallback((r: number) => {
    let best = 0, bestD = 999;
    for (let i = 0; i < n; i++) {
      const a = (((i * step + r) % 360) + 360) % 360;
      const d = Math.abs(a - 180);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }, [n, step]);

  // Animation: ease towards a target, otherwise drift slowly while playing
  useEffect(() => {
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let r = rotRef.current;
      if (targetRef.current !== null) {
        const diff = targetRef.current - r;
        r += diff * Math.min(1, dt * 7);
        if (Math.abs(diff) < 0.05) { r = targetRef.current; targetRef.current = null; }
      } else if (playing && !hoverRef.current && !dragRef.current) {
        r -= dt * 6;
      }
      if (r !== rotRef.current) {
        rotRef.current = r;
        setRot(r);
        const f = focusedAt(r);
        if (f !== focusRef.current) { focusRef.current = f; onFocus(f); }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, focusedAt, onFocus]);

  const bringDown = useCallback((i: number) => {
    targetRef.current = near(180 - i * step, rotRef.current);
  }, [step]);

  const move = (d: number) => { setPlaying(false); bringDown((focusRef.current + d + n) % n); };

  // Geometry
  const cabin = Math.round(Math.min(138, Math.max(70, width * 0.2)));
  const cabinH = Math.round(cabin * 0.75);
  const cx = width / 2;
  const R = width / 2 - cabin * 0.62 - 6;
  const cy = R + cabin * 0.62 + 4;
  const height = cy + R + cabinH * 1.45 + 20; // room for the enlarged cabin at the bottom
  const legY = height - 6;

  const angleAt = (clientX: number, clientY: number) => {
    const box = wrapRef.current!.getBoundingClientRect();
    return (Math.atan2(clientX - box.left - cx, -(clientY - box.top - cy)) * 180) / Math.PI;
  };

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    dragRef.current = { start: angleAt(e.clientX, e.clientY), rot: rotRef.current, moved: false };
    targetRef.current = null;
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d) return;
    let delta = angleAt(e.clientX, e.clientY) - d.start;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    if (!d.moved && Math.abs(delta) > 3) {
      d.moved = true;
      setPlaying(false);
      (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    }
    if (d.moved) {
      const r = d.rot + delta;
      rotRef.current = r;
      setRot(r);
      const f = focusedAt(r);
      if (f !== focusRef.current) { focusRef.current = f; onFocus(f); }
    }
  }
  function onPointerUp() {
    const d = dragRef.current;
    dragRef.current = null;
    if (d?.moved) {
      bringDown(focusRef.current);
      justDraggedRef.current = true;
      setTimeout(() => { justDraggedRef.current = false; }, 0);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); }
    if (e.key === "ArrowRight") { e.preventDefault(); move(1); }
    if (e.key === "Enter") { e.preventDefault(); onOpen(focusRef.current); }
  }

  return (
    <div className="fw-wrap">
      <div
        ref={wrapRef}
        className="fw"
        style={{ height }}
        tabIndex={0}
        role="listbox"
        aria-label={labels.hint}
        aria-activedescendant={`fw-${items[focus]?.key}`}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onMouseEnter={() => { hoverRef.current = true; }}
        onMouseLeave={() => { hoverRef.current = false; }}
      >
        <svg className="fw-frame" width={width} height={height} aria-hidden>
          <defs>
            <linearGradient id="fw-rim" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="var(--v-c1)" />
              <stop offset="0.5" stopColor="var(--v-c2)" />
              <stop offset="1" stopColor="var(--v-c3)" />
            </linearGradient>
          </defs>
          {/* stand */}
          <path d={`M${cx} ${cy} L${cx - R * 0.62} ${legY} M${cx} ${cy} L${cx + R * 0.62} ${legY}`} className="fw-leg" />
          <path d={`M${cx - R * 0.8} ${legY} L${cx + R * 0.8} ${legY}`} className="fw-base" />
          {/* turning part */}
          <g transform={`rotate(${rot} ${cx} ${cy})`}>
            <circle cx={cx} cy={cy} r={R} className="fw-rim" />
            <circle cx={cx} cy={cy} r={R * 0.93} className="fw-rim-inner" />
            <circle cx={cx} cy={cy} r={R * 0.42} className="fw-rim-inner" />
            {items.map((_, i) => {
              const a = (i * step * Math.PI) / 180;
              return <line key={i} x1={cx} y1={cy} x2={cx + R * Math.sin(a)} y2={cy - R * Math.cos(a)} className="fw-spoke" />;
            })}
          </g>
          <circle cx={cx} cy={cy} r={Math.max(8, R * 0.07)} className="fw-hub" />
        </svg>

        {items.map((it, i) => {
          const a = ((i * step + rot) * Math.PI) / 180;
          const x = cx + R * Math.sin(a);
          const y = cy - R * Math.cos(a);
          const isFocus = i === focus;
          return (
            <button
              key={it.key}
              id={`fw-${it.key}`}
              type="button"
              role="option"
              aria-selected={isFocus}
              aria-label={it.label}
              className={`fw-cabin${isFocus ? " is-focus" : ""}`}
              style={{ left: x, top: y, width: cabin, height: cabinH, zIndex: isFocus ? 3 : 2 }}
              onClick={() => {
                if (justDraggedRef.current) return;
                if (isFocus) onOpen(i);
                else { setPlaying(false); bringDown(i); }
              }}
            >
              <span className="fw-hook" />
              <span className="fw-photo">
                {it.video ? (
                  <><video src={`${it.src}#t=0.5`} muted preload="metadata" playsInline /><span className="fw-play">▶</span></>
                ) : (
                  <img src={it.src} alt="" loading="lazy" draggable={false} />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="fw-controls">
        <button type="button" className="v-icon-btn" onClick={() => move(-1)} aria-label={labels.prev}>‹</button>
        <button type="button" className="v-btn v-btn-sm" onClick={() => setPlaying((p) => !p)}>{playing ? `❚❚ ${labels.pause}` : `▶ ${labels.play}`}</button>
        <button type="button" className="v-icon-btn" onClick={() => move(1)} aria-label={labels.next}>›</button>
      </div>
    </div>
  );
}
