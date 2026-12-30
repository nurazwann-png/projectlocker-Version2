"use client";

import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { upload } from "@vercel/blob/client";
import {
  ACHIEVEMENT_FILE_ACCEPT, ACHIEVEMENT_FILE_TYPES, ACHIEVEMENT_LEVELS, AWARD_SUGGESTIONS,
  MAX_FILES, STORAGE_QUOTA_BYTES, formatBytes, isImage, maxBytesFor, type AchievementData, type AchievementFileData,
} from "@/lib/achievements";
import { useSession } from "@/lib/session";
import { shrinkImage } from "@/lib/shrinkImage";
import { LINK_LABELS, isLinkVideo, parseVideoLink } from "@/lib/videoLinks";
import { useT, type TKey } from "@/lib/i18n";
import { IArrowUpRight, IFile, IUpload, IX } from "./icons";

type Item =
  | { key: string; state: "done"; file: AchievementFileData }
  | { key: string; state: "uploading"; name: string; size: number; progress: number }
  | { key: string; state: "error"; name: string; size: number; reason: TKey };

const safeName = (name: string) => name.replace(/[^\w.\-]+/g, "_").slice(-80) || "fail";

export function FileBadge({ type }: { type: string }) {
  return <span className={`ach-ftype${isLinkVideo(type) ? " is-link" : ""}`}>{ACHIEVEMENT_FILE_TYPES[type] ?? LINK_LABELS[type] ?? "FAIL"}</span>;
}

/** Add or edit one achievement: title, achievement, year, level and any number of files. */
export default function AchievementForm({ projectId, initial, onClose, onSaved }: {
  projectId: string;
  initial?: AchievementData | null;
  onClose: () => void;
  onSaved: (a: AchievementData) => void;
}) {
  const t = useT();
  const { user } = useSession();
  const thisYear = new Date().getFullYear();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [award, setAward] = useState(initial?.award ?? "");
  const [year, setYear] = useState(initial?.year ?? thisYear);
  const [level, setLevel] = useState(initial?.level ?? "Daerah");
  // New achievements are shown to visitors by default; older ones stay as they were
  const [isPublic, setIsPublic] = useState(initial ? !!initial.isPublic : true);
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const [items, setItems] = useState<Item[]>(() =>
    (initial?.files ?? []).map((f) => ({ key: f.url, state: "done" as const, file: f })));
  const [error, setError] = useState<TKey | null>(null);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState<TKey | null>(null);
  // Drive links whose picture wouldn't load: usually the file isn't shared with "Anyone with the link"
  const [notShared, setNotShared] = useState<Set<string>>(new Set());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Storage already used by this user, minus this achievement's own saved files (they are counted in the list below)
  useEffect(() => {
    fetch("/api/achievements/usage", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => { if (u) setUsage({ used: u.used - (initial?.files ?? []).reduce((n, f) => n + f.size, 0), quota: u.quota }); })
      .catch(() => {});
  }, [initial]);

  const listBytes = items.reduce((n, i) => n + (i.state === "done" ? i.file.size : i.state === "uploading" ? i.size : 0), 0);
  const quota = usage?.quota ?? STORAGE_QUOTA_BYTES;
  const usedNow = (usage?.used ?? 0) + listBytes;

  const patch = (key: string, next: Item) => setItems((list) => list.map((i) => (i.key === key ? next : i)));

  function addLink() {
    const v = parseVideoLink(link);
    if (!v) return setLinkError("ach.linkBad");
    if (items.some((i) => i.state === "done" && i.file.url === v.url)) return setLinkError("ach.linkDup");
    if (items.filter((i) => i.state !== "error").length >= MAX_FILES) return setLinkError("ach.tooMany");
    const file: AchievementFileData = { url: v.url, pathname: v.pathname, name: v.provider === "youtube" ? "YouTube video" : "Google Drive video", contentType: v.contentType, size: 0, thumbUrl: v.thumbUrl };
    setItems((l) => [...l, { key: v.url, state: "done", file }]);
    setLink(""); setLinkError(null);
  }

  function addFiles(list: FileList | File[]) {
    const files = Array.from(list);
    let room = MAX_FILES - items.filter((i) => i.state !== "error").length;
    for (const file of files) {
      const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const base = { key, name: file.name, size: file.size };
      if (room <= 0) { setItems((l) => [...l, { ...base, state: "error", reason: "ach.tooMany" }]); continue; }
      if (!ACHIEVEMENT_FILE_TYPES[file.type]) { setItems((l) => [...l, { ...base, state: "error", reason: "ach.badType" }]); continue; }
      if (file.size > maxBytesFor(file.type)) { setItems((l) => [...l, { ...base, state: "error", reason: "ach.tooBig" }]); continue; }
      if (usage && usage.used + listBytes + file.size > quota && !file.type.startsWith("image/")) { setItems((l) => [...l, { ...base, state: "error", reason: "ach.quota" }]); continue; }
      room -= 1;
      setItems((l) => [...l, { ...base, state: "uploading", progress: 0 }]);
      const put = (f: File, onProgress?: (p: number) => void) => upload(`${user?.id}/achievements/${safeName(f.name)}`, f, {
        access: "public",
        handleUploadUrl: "/api/upload/achievement",
        contentType: f.type,
        multipart: f.size > 8 * 1024 * 1024,
        onUploadProgress: onProgress ? ({ percentage }) => onProgress(percentage) : undefined,
        clientPayload: JSON.stringify({ size: f.size }),
      });
      // Photos are shrunk in the browser first (and get a small thumbnail); other files go as they are
      (async () => {
        const { photo, thumb } = await shrinkImage(file);
        const [blob, small] = await Promise.all([
          put(photo, (p) => patch(key, { ...base, state: "uploading", progress: p })),
          thumb ? put(thumb).catch(() => null) : Promise.resolve(null),
        ]);
        patch(key, { key, state: "done", file: { url: blob.url, pathname: blob.pathname, name: photo.name, contentType: photo.type, size: photo.size, thumbUrl: small?.url ?? null } });
      })().catch((err: unknown) => patch(key, { ...base, state: "error", reason: String((err as Error)?.message ?? "").includes("quota") ? "ach.quota" : "ach.uploadFailed" }));
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault(); setDragging(false);
    if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError("ach.errTitle");
    if (!award.trim()) return setError("ach.errAward");
    if (items.some((i) => i.state === "uploading")) return setError("ach.errWait");
    setSaving(true); setError(null);
    try {
      const files = items.flatMap((i) => (i.state === "done" ? [i.file] : []));
      const res = await fetch(initial ? `/api/achievements/${initial.id}` : `/api/projects/${projectId}/achievements`, {
        method: initial ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, award, year, level, isPublic, files }),
      });
      if (res.status === 413) { setError("ach.quota"); return; }
      if (!res.ok) throw new Error(String(res.status));
      onSaved(await res.json());
    } catch {
      setError("au.errFailed");
    } finally {
      setSaving(false);
    }
  }

  const years = Array.from({ length: thisYear - 1999 }, (_, i) => thisYear - i);

  return createPortal(
    <div className="v-overlay ach-layer" role="dialog" aria-modal="true" aria-labelledby="ach-form-title">
      <div className="v-backdrop" onClick={onClose} />
      <form className="v-drawer" onSubmit={submit} noValidate>
        <div className="v-drawer-head">
          <span className="v-eyebrow">{t("ach.eyebrow")}</span>
          <button type="button" className="v-icon-btn" onClick={onClose} aria-label={t("common.close")}><IX /></button>
        </div>

        <div className="v-drawer-body">
          <h2 id="ach-form-title" className="v-form-title">{t(initial ? "ach.formTitleEdit" : "ach.formTitleNew")} <em>{t("ach.formTitleEm")}</em></h2>
          <p style={{ color: "var(--v-muted)", marginTop: 14, fontSize: 14.5, lineHeight: 1.6 }}>{t("ach.formSub")}</p>

          <div className="v-field" style={{ marginTop: 26 }}>
            <label className="v-label" htmlFor="ach-title">{t("ach.title")}</label>
            <input id="ach-title" className={`v-input${error === "ach.errTitle" ? " is-error" : ""}`} maxLength={160} value={title} placeholder={t("ach.titlePh")} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </div>

          <div className="v-field">
            <label className="v-label" htmlFor="ach-award">{t("ach.award")}</label>
            <input id="ach-award" className={`v-input${error === "ach.errAward" ? " is-error" : ""}`} maxLength={80} list="ach-award-list" value={award} placeholder={t("ach.awardPh")} onChange={(e) => setAward(e.target.value)} />
            <datalist id="ach-award-list">{AWARD_SUGGESTIONS.map((a) => <option key={a} value={a} />)}</datalist>
          </div>

          <div className="v-field-row" style={{ marginTop: 18 }}>
            <div className="v-field">
              <label className="v-label" htmlFor="ach-year">{t("ach.year")}</label>
              <select id="ach-year" className="v-input" value={year} onChange={(e) => setYear(Number(e.target.value))}>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <div className="v-field">
              <label className="v-label" htmlFor="ach-level">{t("ach.level")}</label>
              <select id="ach-level" className="v-input" value={level} onChange={(e) => setLevel(e.target.value)}>
                {ACHIEVEMENT_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          </div>

          <div className="v-field" style={{ marginTop: 18 }}>
            <span className="v-label">{t("ach.files")}<span className="v-hint">{t("ach.filesHint")}</span></span>
            <button
              type="button"
              className={`ach-drop${dragging ? " is-over" : ""}`}
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
            >
              <IUpload /> {t("ach.drop")}
            </button>
            <div className="ach-link">
              <input
                className={`v-input${linkError ? " is-error" : ""}`}
                type="url"
                inputMode="url"
                value={link}
                placeholder={t("ach.linkPh")}
                aria-label={t("ach.linkLabel")}
                onChange={(e) => { setLink(e.target.value); setLinkError(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } }}
              />
              <button type="button" className="v-btn" onClick={addLink} disabled={!link.trim()}>{t("ach.linkAdd")}</button>
            </div>
            <p className={`ach-link-hint${linkError ? " is-error" : ""}`}>{linkError ? t(linkError) : t("ach.linkHint")}</p>
            {usage && (
              <div className={`ach-quota${usedNow > quota * 0.9 ? " is-high" : ""}`} aria-live="polite">
                <span className="ach-quota-bar"><i style={{ width: `${Math.min(100, (usedNow / quota) * 100)}%` }} /></span>
                <span>{t("ach.storage", { used: formatBytes(usedNow), quota: formatBytes(quota) })}</span>
              </div>
            )}
            <input ref={inputRef} type="file" multiple accept={ACHIEVEMENT_FILE_ACCEPT} className="hidden" onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />

            {items.length > 0 && (
              <ul className="ach-files">
                {items.map((i) => {
                  const name = i.state === "done" ? i.file.name : i.name;
                  const size = i.state === "done" ? i.file.size : i.size;
                  return (
                    <li key={i.key} className={`ach-file is-${i.state}`}>
                      {i.state === "done" && isLinkVideo(i.file.contentType)
                        ? <span className="ach-thumb ach-thumb-link">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={i.file.thumbUrl ?? ""} alt="" referrerPolicy="no-referrer"
                              onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; if (i.file.contentType === "video/x-gdrive") setNotShared((s) => new Set(s).add(i.key)); }} />
                            <span>▶</span>
                          </span>
                        : i.state === "done" && isImage(i.file.contentType)
                        ? <img src={i.file.thumbUrl || i.file.url} alt="" className="ach-thumb" />
                        : <span className="ach-thumb ach-thumb-icon"><IFile /></span>}
                      <span className="ach-file-main">
                        <span className="ach-file-name">{name}</span>
                        <span className="ach-file-sub">
                          {i.state === "done" && isLinkVideo(i.file.contentType) && (
                            <>
                              <FileBadge type={i.file.contentType} />
                              <a href={i.file.url} target="_blank" rel="noopener noreferrer" className="ach-link-open">{t("ach.linkOpen")} <IArrowUpRight /></a>
                              {notShared.has(i.key) && <span className="ach-link-warn">{t("ach.linkNotShared")}</span>}
                            </>
                          )}
                          {i.state === "done" && !isLinkVideo(i.file.contentType) && <><FileBadge type={i.file.contentType} /> {formatBytes(size)}</>}
                          {i.state === "uploading" && <>{t("ach.uploading")} {Math.round(i.progress)}%</>}
                          {i.state === "error" && <span style={{ color: "rgb(var(--v-coral-rgb))" }}>{t(i.reason)}</span>}
                        </span>
                        {i.state === "uploading" && <span className="ach-progress"><i style={{ width: `${i.progress}%` }} /></span>}
                      </span>
                      {i.state !== "uploading" && (
                        <button type="button" className="v-icon-btn" aria-label={`${t("common.remove")} ${name}`} onClick={() => setItems((l) => l.filter((x) => x.key !== i.key))}><IX /></button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <label className="ach-public">
            <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
            <span className="ach-switch" aria-hidden><i /></span>
            <span>
              <b>{t("ach.public")}</b>
              <span>{t(isPublic ? "ach.publicOn" : "ach.publicOff")}</span>
            </span>
          </label>

          {error && <div className="au-error" role="alert">{t(error)}</div>}
        </div>

        <div className="v-drawer-foot">
          <span />
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="v-btn" onClick={onClose}>{t("common.cancel")}</button>
            <button type="submit" className="v-btn v-btn-primary" disabled={saving}>{saving ? t("au.working") : t("ach.save")}</button>
          </div>
        </div>
      </form>
    </div>,
    document.body,
  );
}
