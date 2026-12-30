"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { formatBytes, isImage, isVideo, type AchievementData, type AchievementFileData } from "@/lib/achievements";
import { useT, type TKey } from "@/lib/i18n";
import { FileBadge } from "./AchievementForm";
import { IArrowUpRight, ICheck, IEdit, IFile, IX } from "./icons";

type Evidence = AchievementData & { projectTitle: string };
type Item = { file: AchievementFileData & { id: string }; ach: Evidence };
type Kind = "all" | "photo" | "video" | "doc";

const kindOf = (type: string): Exclude<Kind, "all"> => (isImage(type) ? "photo" : isVideo(type) ? "video" : "doc");

/** All achievement materials in one place: photos and videos with captions, plus documents. */
export default function EvidenceView({ projectIds, onOpenProject }: {
  projectIds: Set<string>;
  onOpenProject: (projectId: string) => void;
}) {
  const t = useT();
  const [data, setData] = useState<Evidence[] | null>(null);
  const [kind, setKind] = useState<Kind>("all");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [viewer, setViewer] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/achievements", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => setData(Array.isArray(list) ? list : []))
      .catch(() => setData([]));
  }, []);

  const items = useMemo<Item[]>(() => (data ?? [])
    .filter((a) => projectIds.has(a.projectId))
    .flatMap((a) => a.files.map((f) => ({ file: f as Item["file"], ach: a }))), [data, projectIds]);

  const counts = useMemo(() => {
    const c = { all: items.length, photo: 0, video: 0, doc: 0 };
    items.forEach((i) => { c[kindOf(i.file.contentType)] += 1; });
    return c;
  }, [items]);

  const media = items.filter((i) => kindOf(i.file.contentType) !== "doc" && (kind === "all" || kind === kindOf(i.file.contentType)));
  const docs = items.filter((i) => kindOf(i.file.contentType) === "doc" && (kind === "all" || kind === "doc"));

  const captionOf = (i: Item) => i.file.caption || i.ach.projectTitle;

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

  function startEdit(i: Item) {
    setEditing(i.file.id);
    setDraft(i.file.caption || i.ach.projectTitle);
  }

  if (data === null) {
    return <div className="ev-grid">{[0, 1, 2, 3].map((n) => <div key={n} className="ev-tile v-skel" style={{ aspectRatio: "4 / 3" }} />)}</div>;
  }

  if (items.length === 0) {
    return (
      <div className="ev-empty">
        <p className="v-display" style={{ fontSize: 30, lineHeight: 1.1 }}>{t("ev.empty")} <em className="v-grad-text" style={{ fontStyle: "normal" }}>{t("ev.emptyEm")}</em></p>
        <p style={{ color: "var(--v-muted)", marginTop: 12 }}>{t("ev.emptySub")}</p>
      </div>
    );
  }

  const KINDS: Kind[] = ["all", "photo", "video", "doc"];

  return (
    <div className="ev-wrap">
      <div className="ev-kinds" role="group" aria-label={t("ev.filter")}>
        {KINDS.map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} disabled={k !== "all" && counts[k] === 0}>
            {t(`ev.kind.${k}` as TKey)} <span className="v-mono">{counts[k]}</span>
          </button>
        ))}
      </div>

      {media.length > 0 && (
        <div className="ev-grid">
          {media.map((i, n) => (
            <figure key={i.file.id} className="ev-tile">
              {isVideo(i.file.contentType) ? (
                <div className="ev-media"><video src={i.file.url} controls preload="metadata" /></div>
              ) : (
                <button type="button" className="ev-media" onClick={() => setViewer(n)} aria-label={captionOf(i)}>
                  <img src={i.file.url} alt={captionOf(i)} loading="lazy" />
                </button>
              )}
              <figcaption>
                {editing === i.file.id ? (
                  <form className="ev-cap-edit" onSubmit={(e) => { e.preventDefault(); saveCaption(i); }}>
                    <input className="v-input" value={draft} maxLength={200} autoFocus onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setEditing(null); } }}
                      placeholder={i.ach.projectTitle} aria-label={t("ev.caption")} />
                    <button type="submit" className="v-icon-btn" aria-label={t("common.save")}><ICheck /></button>
                  </form>
                ) : (
                  <div className="ev-cap">
                    <span className="ev-cap-text">{captionOf(i)}</span>
                    <button type="button" className="v-icon-btn" onClick={() => startEdit(i)} aria-label={t("ev.editCaption")} title={t("ev.editCaption")}><IEdit /></button>
                  </div>
                )}
                <button type="button" className="ev-meta" onClick={() => onOpenProject(i.ach.projectId)} title={i.ach.projectTitle}>
                  {i.ach.title} · {i.ach.award} · {i.ach.level} {i.ach.year}
                </button>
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

      {viewer !== null && (
        <Lightbox
          items={media.filter((i) => isImage(i.file.contentType))}
          start={media[viewer]}
          captionOf={captionOf}
          onClose={() => setViewer(null)}
        />
      )}
    </div>
  );
}

function Lightbox({ items, start, captionOf, onClose }: {
  items: Item[]; start: Item; captionOf: (i: Item) => string; onClose: () => void;
}) {
  const t = useT();
  const [idx, setIdx] = useState(() => Math.max(0, items.findIndex((i) => i.file.id === start.file.id)));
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
        <img src={cur.file.url} alt={captionOf(cur)} />
        <figcaption>
          <b>{captionOf(cur)}</b>
          <span>{cur.ach.title} · {cur.ach.award} · {cur.ach.level} {cur.ach.year}</span>
          {items.length > 1 && <span className="v-mono">{idx + 1} / {items.length}</span>}
        </figcaption>
      </figure>
      {items.length > 1 && <button type="button" className="ev-lb-nav is-next" onClick={(e) => { e.stopPropagation(); go(1); }} aria-label={t("ev.next")}>›</button>}
    </div>,
    document.body,
  );
}
