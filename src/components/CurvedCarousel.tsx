"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import VideoMedia from "./LinkedVideo";

export interface CarouselItem {
  key: string;
  src: string;
  label: string;
  video?: boolean;
  /** The file's type: tells stored videos from YouTube / Google Drive links. */
  type?: string;
  /** Small copy for the thumbnail strip and the blurred fill. */
  thumb?: string;
}

const STEP = 24; // degrees between panels around the (inside of the) cylinder
const PHOTO_MS = 3800;
const VIDEO_MS = 8000;

/**
 * Photos on the inside of a curved strip: the middle one in full colour, the ones either side
 * turned towards you, larger, faded and grey, all standing on a glossy floor. The middle card
 * tilts towards the mouse with a moving glare. Arrows, swipe, keys, thumbnails or a click on a
 * side photo bring it to the middle; clicking the middle one opens it.
 */
export default function CurvedCarousel({ items, focus, onFocus, onOpen, labels, playFocused, wide, autoPlay, dark, big, keepTurning }: {
  items: CarouselItem[];
  focus: number;
  onFocus: (index: number) => void;
  onOpen: (index: number) => void;
  labels: { prev: string; next: string; pause: string; play: string; hint: string; goTo: string };
  /** The middle video plays silently on a loop as a preview. */
  playFocused?: boolean;
  /** 16:9 cards instead of tall ones. */
  wide?: boolean;
  /** Turn on its own from the start (default: on unless it previews videos). */
  autoPlay?: boolean;
  /** Light controls for a dark background. */
  dark?: boolean;
  /** Bigger cards, for full screen. */
  big?: boolean;
  /** Keep turning while the mouse is over it (a slideshow). */
  keepTurning?: boolean;
}) {
  const n = items.length;
  const boxRef = useRef<HTMLDivElement>(null);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  const [playing, setPlaying] = useState(autoPlay ?? !playFocused);
  const [hoverRaw, setHover] = useState(false);
  const hover = hoverRaw && !keepTurning;
  const dragRef = useRef<{ x: number; dx: number } | null>(null);
  const [dragDx, setDragDx] = useState(0);
  const justDragged = useRef(false);
  const [tilt, setTilt] = useState<{ rx: number; ry: number; gx: number; gy: number } | null>(null);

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

  const ms = items[focus]?.video ? VIDEO_MS : PHOTO_MS;

  // Turn on its own while nobody is touching it
  useEffect(() => {
    if (!playing || hover || n < 2) return;
    const t = setTimeout(() => onFocus((focus + 1) % n), ms);
    return () => clearTimeout(t);
  }, [playing, hover, focus, n, onFocus, ms]);

  useEffect(() => { setTilt(null); }, [focus]);

  // On phones the thumbnail strip scrolls sideways: keep the current one in view (without moving the page)
  useEffect(() => {
    const strip = thumbsRef.current;
    const btn = strip?.children[focus] as HTMLElement | undefined;
    if (!strip || !btn || strip.scrollWidth <= strip.clientWidth) return;
    strip.scrollTo({ left: btn.offsetLeft - strip.clientWidth / 2 + btn.clientWidth / 2, behavior: "smooth" });
  }, [focus]);

  const go = (d: number) => { setPlaying(false); onFocus((focus + d + n) % n); };
  const pick = (i: number) => { setPlaying(false); onFocus(i); };

  // Geometry
  const scale = big ? 1.45 : 1;
  const W = Math.round(wide
    ? Math.min(420 * scale, Math.max(200, width * (big ? 0.42 : 0.36)))
    : Math.min(300 * scale, Math.max(150, width * 0.27)));
  const H = Math.round(wide ? W * 0.5625 : W * 1.22);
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
      setTilt(null);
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

  // Middle card leans towards the mouse, with a glare that follows it
  function onTilt(e: MouseEvent<HTMLButtonElement>) {
    if (dragRef.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const b = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - b.left) / b.width;
    const py = (e.clientY - b.top) / b.height;
    setTilt({ rx: (0.5 - py) * 12, ry: (px - 0.5) * 14, gx: px * 100, gy: py * 100 });
  }

  const useDots = n > 14;

  return (
    <div className={`cc-wrap${dark ? " is-dark" : ""}`}>
      <div
        ref={boxRef}
        className={`cc${dragDx ? " is-dragging" : ""}`}
        style={{ height: H * (wide ? 1.95 : 1.62) }}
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
            const t = isFocus && tilt ? ` rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(1.02)` : "";
            return (
              <button
                key={it.key}
                id={`cc-${it.key}`}
                type="button"
                role="option"
                aria-selected={isFocus}
                aria-label={it.label}
                tabIndex={-1}
                className={`cc-card${isFocus ? " is-focus" : ""}${isFocus && tilt ? " is-tilting" : ""}`}
                style={{
                  width: W,
                  height: H,
                  marginLeft: -W / 2,
                  marginTop: -H / 2,
                  transform: `translate3d(${x}px, 0, ${z}px) rotateY(${-p * STEP}deg)${t}`,
                  filter: `grayscale(${Math.min(1, ad)}) brightness(${1 + Math.min(1, ad) * (dark ? -0.35 : 0.12)})`,
                  opacity: hidden ? 0 : 1 - Math.min(0.55, ad * 0.22),
                  zIndex: 10 - Math.round(ad),
                  pointerEvents: hidden ? "none" : undefined,
                  ...(isFocus && tilt ? { "--gx": `${tilt.gx}%`, "--gy": `${tilt.gy}%` } as CSSProperties : {}),
                }}
                onMouseMove={isFocus ? onTilt : undefined}
                onMouseLeave={isFocus ? () => setTilt(null) : undefined}
                onClick={() => {
                  if (justDragged.current) return;
                  if (isFocus) onOpen(i);
                  else pick(i);
                }}
              >
                {it.video ? (
                  isFocus && playFocused
                    ? <><VideoMedia src={it.src} type={it.type ?? "video/mp4"} thumb={it.thumb} mode="preview" /><span className={`cc-play ${it.type === "video/x-gdrive" ? "" : "is-corner"}`}>▶</span></>
                    : <><VideoMedia src={it.src} type={it.type ?? "video/mp4"} thumb={it.thumb} mode="still" /><span className="cc-play">▶</span></>
                ) : (
                  // The whole photo, never cropped; a blurred copy fills the rest of the card
                  <>
                    <img className="cc-fill" src={it.thumb || it.src} alt="" aria-hidden loading="lazy" draggable={false} />
                    <img className="cc-photo" src={it.src} alt="" loading="lazy" draggable={false} />
                  </>
                )}
                {isFocus && <span className="cc-glare" aria-hidden />}
                {isFocus && playing && n > 1 && (
                  <span key={`${focus}-${ms}`} className={`cc-progress${hover ? " is-paused" : ""}`} style={{ animationDuration: `${ms}ms` }} aria-hidden />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {n > 1 && (
        <div className="cc-controls">
          <button type="button" className="cc-arrow" onClick={() => go(-1)} aria-label={labels.prev}>
            <svg viewBox="0 0 64 16" aria-hidden><path d="M62 8H4M10 2 3 8l7 6" /></svg>
          </button>
          <button type="button" className="cc-dot" onClick={() => setPlaying((p) => !p)} aria-label={playing ? labels.pause : labels.play} title={playing ? labels.pause : labels.play}>
            {playing ? "❚❚" : "▶"}
          </button>
          <button type="button" className="cc-arrow" onClick={() => go(1)} aria-label={labels.next}>
            <svg viewBox="0 0 64 16" aria-hidden><path d="M2 8h58M54 2l7 6-7 6" /></svg>
          </button>
        </div>
      )}

      {n > 1 && (
        <div ref={thumbsRef} className={`cc-thumbs${useDots ? " is-dots" : ""}`} role="group" aria-label={labels.goTo}>
          {items.map((it, i) => (
            <button key={it.key} type="button" aria-current={i === focus} aria-label={`${labels.goTo} ${i + 1}: ${it.label}`} title={it.label} onClick={() => pick(i)}>
              {!useDots && (it.video
                ? <><VideoMedia src={it.src} type={it.type ?? "video/mp4"} thumb={it.thumb} mode="still" /><span className="cc-thumb-play">▶</span></>
                : <img src={it.thumb || it.src} alt="" loading="lazy" draggable={false} />)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
