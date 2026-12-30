"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export interface CarouselItem {
  key: string;
  src: string;
  label: string;
  video?: boolean;
}

const STEP = 24; // degrees between panels around the (inside of the) cylinder

/**
 * Photos on the inside of a curved strip: the middle one in full colour, the ones either side
 * turned towards you, larger, faded and grey. Arrows, swipe, keys or a click on a side photo
 * bring it to the middle; clicking the middle one opens it. Turns on its own until touched.
 */
export default function CurvedCarousel({ items, focus, onFocus, onOpen, labels, playFocused }: {
  items: CarouselItem[];
  focus: number;
  onFocus: (index: number) => void;
  onOpen: (index: number) => void;
  labels: { prev: string; next: string; pause: string; play: string; hint: string };
  /** Videos: the middle one plays silently on a loop as a preview. */
  playFocused?: boolean;
}) {
  const n = items.length;
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  const [playing, setPlaying] = useState(!playFocused); // videos stay put so the preview can play
  const [hover, setHover] = useState(false);
  const dragRef = useRef<{ x: number; dx: number } | null>(null);
  const [dragDx, setDragDx] = useState(0);
  const justDragged = useRef(false);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, []);

  // Turn on its own every few seconds while nobody is touching it
  useEffect(() => {
    if (!playing || hover || n < 2) return;
    const t = setInterval(() => onFocus((focus + 1) % n), 3800);
    return () => clearInterval(t);
  }, [playing, hover, focus, n, onFocus]);

  const go = (d: number) => { setPlaying(false); onFocus((focus + d + n) % n); };

  // Geometry
  // Photos: tall cards. Videos: wide 16:9 cards.
  const W = playFocused ? Math.round(Math.min(420, Math.max(200, width * 0.36))) : Math.round(Math.min(300, Math.max(150, width * 0.27)));
  const H = Math.round(playFocused ? W * 0.5625 : W * 1.22);
  const R = (W + 18) / ((STEP * Math.PI) / 180);
  const pxPerStep = W + 18;
  const live = dragDx / pxPerStep; // how far a drag has moved the strip, in panels

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    dragRef.current = { x: e.clientX, dx: 0 };
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d) return;
    d.dx = e.clientX - d.x;
    if (Math.abs(d.dx) > 6) {
      (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
      setDragDx(d.dx);
    }
  }
  function onPointerUp() {
    const d = dragRef.current;
    dragRef.current = null;
    setDragDx(0);
    if (!d || Math.abs(d.dx) <= 6) return;
    justDragged.current = true;
    setTimeout(() => { justDragged.current = false; }, 0);
    const moved = Math.round(-d.dx / pxPerStep) || (Math.abs(d.dx) > 40 ? -Math.sign(d.dx) : 0);
    if (moved) go(moved);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
    if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
    if (e.key === "Enter") { e.preventDefault(); onOpen(focus); }
  }

  return (
    <div className="cc-wrap">
      <div
        ref={boxRef}
        className={`cc${dragDx ? " is-dragging" : ""}`}
        style={{ height: H * (playFocused ? 1.7 : 1.42) }}
        tabIndex={0}
        role="listbox"
        aria-label={labels.hint}
        aria-activedescendant={`cc-${items[focus]?.key}`}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
      >
        <div className="cc-stage">
          {items.map((it, i) => {
            // shortest way round, so the strip loops
            let d = i - focus;
            if (d > n / 2) d -= n;
            if (d < -n / 2) d += n;
            const p = d + live;
            const a = (p * STEP * Math.PI) / 180;
            const ad = Math.abs(p);
            const hidden = ad > 2.6;
            const x = R * Math.sin(a);
            const z = R * (1 - Math.cos(a));
            const isFocus = d === 0;
            return (
              <button
                key={it.key}
                id={`cc-${it.key}`}
                type="button"
                role="option"
                aria-selected={isFocus}
                aria-label={it.label}
                tabIndex={-1}
                className={`cc-card${isFocus ? " is-focus" : ""}`}
                style={{
                  width: W,
                  height: H,
                  marginLeft: -W / 2,
                  marginTop: -H / 2,
                  transform: `translate3d(${x}px, 0, ${z}px) rotateY(${-p * STEP}deg)`,
                  filter: `grayscale(${Math.min(1, ad)}) brightness(${1 + Math.min(1, ad) * 0.12})`,
                  opacity: hidden ? 0 : 1 - Math.min(0.55, ad * 0.22),
                  zIndex: 10 - Math.round(ad),
                  pointerEvents: hidden ? "none" : undefined,
                }}
                onClick={() => {
                  if (justDragged.current) return;
                  if (isFocus) onOpen(i);
                  else { setPlaying(false); onFocus(i); }
                }}
              >
                {it.video ? (
                  isFocus && playFocused
                    ? <><video key="live" src={it.src} muted autoPlay loop playsInline preload="auto" /><span className="cc-play is-corner">▶</span></>
                    : <><video key="still" src={`${it.src}#t=0.5`} muted preload="metadata" playsInline /><span className="cc-play">▶</span></>
                ) : (
                  <img src={it.src} alt="" loading="lazy" draggable={false} />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {n > 1 && <div className="cc-controls">
        <button type="button" className="cc-arrow" onClick={() => go(-1)} aria-label={labels.prev}>
          <svg viewBox="0 0 64 16" aria-hidden><path d="M62 8H4M10 2 3 8l7 6" /></svg>
        </button>
        <button type="button" className="cc-dot" onClick={() => setPlaying((p) => !p)} aria-label={playing ? labels.pause : labels.play} title={playing ? labels.pause : labels.play}>
          {playing ? "❚❚" : "▶"}
        </button>
        <button type="button" className="cc-arrow" onClick={() => go(1)} aria-label={labels.next}>
          <svg viewBox="0 0 64 16" aria-hidden><path d="M2 8h58M54 2l7 6-7 6" /></svg>
        </button>
      </div>}
    </div>
  );
}
