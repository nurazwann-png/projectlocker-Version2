"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatBytes, isImage, isVideo, type AchievementData, type AchievementFileData } from "@/lib/achievements";
import { isLinkVideo } from "@/lib/videoLinks";
import VideoMedia from "./LinkedVideo";
import { useT, type TKey } from "@/lib/i18n";
import { FileBadge } from "./AchievementForm";
import CurvedCarousel from "./CurvedCarousel";
import FilterSelect from "./FilterSelect";
import { IArrowUpRight, ICheck, IEdit, IFile, IFolder, ITrophy, IX } from "./icons";

export type Evidence = AchievementData & { projectTitle: string };
type Item = { file: AchievementFileData & { id: string }; ach: Evidence };
type Kind = "all" | "photo" | "video" | "doc";
type Layout = "carousel" | "grid";

const kindOf = (type: string): Exclude<Kind, "all"> => (isImage(type) ? "photo" : isVideo(type) ? "video" : "doc");
const LAYOUT_KEY = "locker-evidence-layout";
const MIN_CAROUSEL = 1;

/** All achievement materials in one place: photos and videos (on a curved carousel or a grid) plus documents. */
export default function EvidenceView({ projectIds, onOpenProject, initial, readOnly }: {
  projectIds: Set<string>;
  onOpenProject: (projectId: string) => void;
  /** Evidence already loaded (the public portfolio); otherwise the owner's own is fetched. */
  initial?: Evidence[];
  /** Visitors: no caption editing. */
  readOnly?: boolean;
}) {
  const t = useT();
  const [data, setData] = useState<Evidence[] | null>(initial ?? null);
  const [kind, setKind] = useState<Kind>("all");
  const [project, setProject] = useState<string>("");
  const [award, setAward] = useState<string>(""); // achievement id
  const [showing, setShowing] = useState(false);
  const [layout, setLayoutState] = useState<Layout>("carousel");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [viewer, setViewer] = useState<{ list: Item[]; start: number } | null>(null);
  const [photoFocus, setPhotoFocus] = useState(0);
  const [videoFocus, setVideoFocus] = useState(0);

  useEffect(() => {
    try { if (localStorage.getItem(LAYOUT_KEY) === "grid") setLayoutState("grid"); } catch { /* private mode */ }
    if (initial) return;
    fetch("/api/achievements", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => setData(Array.isArray(list) ? list : []))
      .catch(() => setData([]));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function setLayout(next: Layout) {
    setLayoutState(next);
    try { localStorage.setItem(LAYOUT_KEY, next); } catch { /* private mode */ }
  }

  const all = useMemo<Item[]>(() => (data ?? [])
    .filter((a) => projectIds.has(a.projectId))
    .flatMap((a) => a.files.map((f) => ({ file: f as Item["file"], ach: a }))), [data, projectIds]);

  // Projects that have evidence, for the project picker
  const projects = useMemo(() => {
    const m = new Map<string, { id: string; title: string; count: number }>();
    all.forEach((i) => {
      const p = m.get(i.ach.projectId) ?? { id: i.ach.projectId, title: i.ach.projectTitle, count: 0 };
      p.count += 1;
      m.set(p.id, p);
    });
    return [...m.values()];
  }, [all]);

  const inProject = useMemo(() => all.filter((i) => !project || i.ach.projectId === project), [all, project]);

  // Achievements that have evidence (within the chosen project), for the achievement chips
  const awards = useMemo(() => {
    const m = new Map<string, { id: string; title: string; award: string; level: string; year: number; projectTitle: string; count: number }>();
    inProject.forEach((i) => {
      const a = m.get(i.ach.id) ?? { id: i.ach.id, title: i.ach.title, award: i.ach.award, level: i.ach.level, year: i.ach.year, projectTitle: i.ach.projectTitle, count: 0 };
      a.count += 1;
      m.set(a.id, a);
    });
    return [...m.values()].sort((a, b) => a.projectTitle.localeCompare(b.projectTitle) || b.year - a.year);
  }, [inProject]);

  const items = useMemo(() => inProject.filter((i) => !award || i.ach.id === award), [inProject, award]);
  useEffect(() => { setAward(""); }, [project]);

  const counts = useMemo(() => {
    const c = { all: items.length, photo: 0, video: 0, doc: 0 };
    items.forEach((i) => { c[kindOf(i.file.contentType)] += 1; });
    return c;
  }, [items]);

  const media = useMemo(() => items.filter((i) => kindOf(i.file.contentType) !== "doc" && (kind === "all" || kind === kindOf(i.file.contentType))), [items, kind]);
  const docs = items.filter((i) => kindOf(i.file.contentType) === "doc" && (kind === "all" || kind === "doc"));
  const photos = useMemo(() => media.filter((i) => kindOf(i.file.contentType) === "photo"), [media]);
  const videos = useMemo(() => media.filter((i) => kindOf(i.file.contentType) === "video"), [media]);
  const useCarousel = layout === "carousel" && media.length >= MIN_CAROUSEL;

  // Start each carousel from the first item when the list changes
  useEffect(() => { setPhotoFocus(0); setVideoFocus(0); }, [project, kind, award]);

  const captionOf = useCallback((i: Item) => i.file.caption || i.ach.projectTitle, []);

  async function saveCaption(i: Item) {
    const caption = draft.trim();
    setEditing(null);
    const res = await fetch(`/api/achievements/files/${i.file.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caption }),
    }).catch(() => null);
    if (!res?.ok) return;
    const saved = (await res.json()) as { caption: string | null };
    setData((list) => list?.map((a) => a.id !== i.ach.id ? a : {
      ...a, files: a.files.map((f) => ((f as Item["file"]).id === i.file.id ? { ...f, caption: saved.caption } : f)),
    }) ?? null);
  }

  // A plain render function (not a component), so the caption input keeps focus while typing.
  function caption(i: Item, big?: boolean) {
    return editing === i.file.id ? (
      <form className="ev-cap-edit" onSubmit={(e) => { e.preventDefault(); saveCaption(i); }}>
        <input className="v-input" value={draft} maxLength={200} autoFocus onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setEditing(null); } }}
          placeholder={i.ach.projectTitle} aria-label={t("ev.caption")} />
        <button type="submit" className="v-icon-btn" aria-label={t("common.save")}><ICheck /></button>
      </form>
    ) : (
      <div className={`ev-cap${big ? " is-big" : ""}`}>
        <span className="ev-cap-text">{captionOf(i)}</span>
        {!readOnly && <button type="button" className="v-icon-btn" onClick={() => { setEditing(i.file.id); setDraft(captionOf(i)); }} aria-label={t("ev.editCaption")} title={t("ev.editCaption")}><IEdit /></button>}
      </div>
    );
  }

  const meta = (i: Item) => `${i.ach.title} · ${i.ach.award} · ${i.ach.level} ${i.ach.year}`;

  if (data === null) {
    return <div className="ev-grid">{[0, 1, 2, 3].map((n) => <div key={n} className="ev-tile v-skel" style={{ aspectRatio: "4 / 3" }} />)}</div>;
  }

  if (all.length === 0) {
    return (
      <div className="ev-empty">
        <p className="v-display" style={{ fontSize: 30, lineHeight: 1.1 }}>{t("ev.empty")} <em className="v-grad-text" style={{ fontStyle: "normal" }}>{t("ev.emptyEm")}</em></p>
        <p style={{ color: "var(--v-muted)", marginTop: 12 }}>{t(readOnly ? "ev.emptySubPublic" : "ev.emptySub")}</p>
      </div>
    );
  }

  const KINDS: Kind[] = ["all", "photo", "video", "doc"];

  // One curved carousel (photos or videos) with the caption of the middle item underneath
  function carousel(which: "photo" | "video", list: Item[], focusAt: number, setFocusAt: (n: number) => void) {
    const at = Math.min(focusAt, list.length - 1);
    const cur = list[at];
    return (
      <section className={`ev-carousel is-${which}`} aria-label={t(`ev.kind.${which}` as TKey)}>
        {cur && <Ambient item={cur} />}
        {kind === "all" && photos.length > 0 && videos.length > 0 && (
          <div className="ev-carousel-head">
            <span className="v-eyebrow">{t(`ev.kind.${which}` as TKey)}</span>
            <span className="v-mono">{String(list.length).padStart(2, "0")}</span>
          </div>
        )}
        <CurvedCarousel
          key={`${which}|${project}|${kind}|${award}`}
          items={list.map((i) => ({ key: i.file.id, src: i.file.url, thumb: i.file.thumbUrl ?? undefined, label: captionOf(i), video: which === "video", type: i.file.contentType }))}
          focus={at}
          onFocus={setFocusAt}
          onOpen={(n) => setViewer({ list, start: n })}
          playFocused={which === "video"}
          wide={which === "video"}
          labels={{ prev: t("ev.prev"), next: t("ev.next"), pause: t("ev.pause"), play: t("ev.play"), goTo: t("ev.goTo"), hint: t(which === "video" ? "ev.videoHint" : "ev.carouselHint") }}
        />
        {cur && (
          <div className="ev-focus" aria-live="polite" key={cur.file.id}>
            <span className="v-mono ev-focus-no"><span className="ev-roll" key={at}>{String(at + 1).padStart(2, "0")}</span> / {String(list.length).padStart(2, "0")}</span>
            {caption(cur, true)}
            <button type="button" className="ev-meta" onClick={() => onOpenProject(cur.ach.projectId)}>{cur.ach.projectTitle} · {meta(cur)}</button>
            <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
              <button type="button" className="v-btn v-btn-sm v-btn-primary" onClick={() => setViewer({ list, start: at })}>{t(which === "video" ? "ev.watch" : "ev.viewFull")}</button>
              <button type="button" className="v-btn v-btn-sm" onClick={() => onOpenProject(cur.ach.projectId)}>{t("ev.openProject")} <IArrowUpRight /></button>
            </div>
            <p className="v-hint" style={{ marginTop: 16 }}>{t(which === "video" ? "ev.videoHint" : "ev.carouselHint")}</p>
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="ev-wrap">
      <div className="ev-toolbar">
        <div className="ev-filters">
          {projects.length > 1 && (
            <FilterSelect
              icon={<IFolder />}
              allLabel={t("ev.allProjects")}
              value={project}
              onChange={setProject}
              options={projects.map((p) => ({ value: p.id, label: p.title, count: p.count }))}
              searchLabel={t("ev.searchProject")}
              emptyLabel={t("ev.noMatch")}
              clearLabel={t("ev.clearFilter")}
            />
          )}
          {awards.length > 1 && (
            <FilterSelect
              icon={<ITrophy />}
              allLabel={t("ev.allAwards")}
              value={award}
              onChange={setAward}
              options={awards.map((a) => ({
                value: a.id,
                label: a.title,
                sub: `${a.award} · ${a.level} ${a.year}`,
                count: a.count,
                group: project ? undefined : a.projectTitle,
                mark: <span className={`ev-medal is-${a.level.toLowerCase()}`} />,
              }))}
              searchLabel={t("ev.searchAward")}
              emptyLabel={t("ev.noMatch")}
              clearLabel={t("ev.clearFilter")}
            />
          )}
        <div className="ev-kinds" role="group" aria-label={t("ev.filter")}>
          {KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} disabled={k !== "all" && counts[k] === 0}>
              {t(`ev.kind.${k}` as TKey)} <span className="v-mono">{counts[k]}</span>
            </button>
          ))}
        </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        {media.length > 0 && (
          <button type="button" className="v-btn v-btn-sm v-btn-primary ev-show-btn" onClick={() => setShowing(true)}>▶ {t("ev.show")}</button>
        )}
        <div className="v-seg ev-layout" role="group" aria-label={t("ev.layout")}>
          {(["carousel", "grid"] as Layout[]).map((l) => (
            <button key={l} type="button" aria-pressed={layout === l} onClick={() => setLayout(l)} style={{ width: "auto", padding: "0 12px", fontSize: 13 }}>
              {t(`ev.layout.${l}` as TKey)}
            </button>
          ))}
        </div>
        </div>
      </div>

      {useCarousel && photos.length > 0 && carousel("photo", photos, photoFocus, setPhotoFocus)}
      {useCarousel && videos.length > 0 && carousel("video", videos, videoFocus, setVideoFocus)}

      {media.length > 0 && !useCarousel && (
        <div className="ev-grid">
          {media.map((i, n) => (
            <figure key={i.file.id} className="ev-tile">
              {isVideo(i.file.contentType) ? (
                isLinkVideo(i.file.contentType)
                  ? <button type="button" className="ev-media is-link" onClick={() => setViewer({ list: media, start: n })} aria-label={captionOf(i)}><VideoMedia src={i.file.url} type={i.file.contentType} thumb={i.file.thumbUrl} mode="still" /><span className="cc-play">▶</span></button>
                  : <div className="ev-media"><video src={i.file.url} controls preload="metadata" /></div>
              ) : (
                <button type="button" className="ev-media" onClick={() => setViewer({ list: media, start: n })} aria-label={captionOf(i)}>
                  <img src={i.file.thumbUrl || i.file.url} alt={captionOf(i)} loading="lazy" />
                </button>
              )}
              <figcaption>
                {caption(i)}
                <button type="button" className="ev-meta" onClick={() => onOpenProject(i.ach.projectId)} title={i.ach.projectTitle}>{meta(i)}</button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      {docs.length > 0 && (
        <div className="ev-docs">
          <div className="v-eyebrow" style={{ marginBottom: 10 }}>{t("ev.kind.doc")}</div>
          <ul className="ach-files">
            {docs.map((i) => (
              <li key={i.file.id} className="ach-file is-done">
                <span className="ach-thumb ach-thumb-icon"><IFile /></span>
                <span className="ach-file-main">
                  <span className="ach-file-name">{i.file.name}</span>
                  <span className="ach-file-sub"><FileBadge type={i.file.contentType} /> {formatBytes(i.file.size)} · {i.ach.projectTitle} · {i.ach.title} {i.ach.year}</span>
                </span>
                <a className="v-btn v-btn-sm" href={i.file.url} target="_blank" rel="noopener noreferrer">{t("ach.open")} <IArrowUpRight /></a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {showing && media.length > 0 && (
        <ShowMode items={media} captionOf={captionOf} meta={meta} onClose={() => setShowing(false)} />
      )}

      {viewer && viewer.list[viewer.start] && (
        <Lightbox items={viewer.list} start={viewer.start} captionOf={captionOf} meta={meta} onClose={() => setViewer(null)} />
      )}
    </div>
  );
}

function Lightbox({ items, start, captionOf, meta, onClose }: {
  items: Item[]; start: number; captionOf: (i: Item) => string; meta: (i: Item) => string; onClose: () => void;
}) {
  const t = useT();
  const [idx, setIdx] = useState(start);
  const go = useCallback((d: number) => setIdx((i) => (i + d + items.length) % items.length), [items.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [go, onClose]);

  const cur = items[idx];
  if (!cur) return null;
  return createPortal(
    <div className="ev-lightbox" role="dialog" aria-modal="true" aria-label={captionOf(cur)} onClick={onClose}>
      <button type="button" className="ev-lb-close" onClick={onClose} aria-label={t("common.close")}><IX /></button>
      {items.length > 1 && <button type="button" className="ev-lb-nav is-prev" onClick={(e) => { e.stopPropagation(); go(-1); }} aria-label={t("ev.prev")}>‹</button>}
      <figure onClick={(e) => e.stopPropagation()}>
        {isVideo(cur.file.contentType)
          ? <VideoMedia key={cur.file.id} src={cur.file.url} type={cur.file.contentType} thumb={cur.file.thumbUrl} mode="full" />
          : <img src={cur.file.url} alt={captionOf(cur)} />}
        <figcaption>
          <b>{captionOf(cur)}</b>
          <span>{meta(cur)}</span>
          {items.length > 1 && <span className="v-mono">{idx + 1} / {items.length}</span>}
        </figcaption>
      </figure>
      {items.length > 1 && <button type="button" className="ev-lb-nav is-next" onClick={(e) => { e.stopPropagation(); go(1); }} aria-label={t("ev.next")}>›</button>}
    </div>,
    document.body,
  );
}

/** A soft, blurred copy of the middle item behind its carousel, fading as it changes. */
function Ambient({ item }: { item: Item }) {
  return (
    <div className="ev-ambient" aria-hidden>
      {isVideo(item.file.contentType)
        ? (isLinkVideo(item.file.contentType)
            ? <img key={item.file.id} src={item.file.thumbUrl ?? ""} alt="" referrerPolicy="no-referrer" />
            : <video key={item.file.id} src={`${item.file.url}#t=0.5`} muted preload="metadata" playsInline />)
        : <img key={item.file.id} src={item.file.thumbUrl || item.file.url} alt="" />}
    </div>
  );
}

/** Full-screen slideshow of photos and videos, for exhibitions, meetings and award ceremonies. */
function ShowMode({ items, captionOf, meta, onClose }: {
  items: Item[]; captionOf: (i: Item) => string; meta: (i: Item) => string; onClose: () => void;
}) {
  const t = useT();
  const [at, setAt] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const cur = items[at];

  useEffect(() => {
    const el = rootRef.current;
    el?.requestFullscreen?.().catch(() => { /* not allowed: the overlay still covers the window */ });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if ((e.target as HTMLElement | null)?.closest?.(".cc")) return; // the carousel handles its own arrows
      if (e.key === "ArrowRight") setAt((i) => (i + 1) % items.length);
      if (e.key === "ArrowLeft") setAt((i) => (i - 1 + items.length) % items.length);
    };
    // Leaving browser full screen (Esc) closes the show too
    const onFs = () => { if (!document.fullscreenElement) onClose(); };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
      document.body.style.overflow = prev;
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, [items.length, onClose]);

  return createPortal(
    <div ref={rootRef} className="ev-show" role="dialog" aria-modal="true" aria-label={t("ev.show")}>
      {cur && <Ambient item={cur} />}
      <button type="button" className="ev-show-close" onClick={onClose}>{t("ev.exitShow")} <IX /></button>
      <div className="ev-show-stage">
        <CurvedCarousel
          items={items.map((i) => ({ key: i.file.id, src: i.file.url, thumb: i.file.thumbUrl ?? undefined, label: captionOf(i), video: isVideo(i.file.contentType), type: i.file.contentType }))}
          focus={at}
          onFocus={setAt}
          onOpen={() => {}}
          playFocused
          wide
          big
          dark
          autoPlay
          keepTurning
          labels={{ prev: t("ev.prev"), next: t("ev.next"), pause: t("ev.pause"), play: t("ev.play"), goTo: t("ev.goTo"), hint: t("ev.show") }}
        />
        {cur && (
          <div className="ev-show-cap" key={cur.file.id}>
            <b>{captionOf(cur)}</b>
            <span>{cur.ach.projectTitle} · {meta(cur)}</span>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
