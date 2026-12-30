"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { formatBytes, isImage, isVideo, type AchievementData } from "@/lib/achievements";
import { isLinkVideo } from "@/lib/videoLinks";
import VideoMedia from "./LinkedVideo";
import { useT } from "@/lib/i18n";
import { FileBadge } from "./AchievementForm";
import { IArrowUpRight, IEdit, IFile, IPlus, ITrash, ITrophy, IX } from "./icons";

const LEVEL_TONE: Record<string, string> = {
  Antarabangsa: "intl", Kebangsaan: "national", Negeri: "state", Daerah: "district", Zon: "zone", Sekolah: "school",
};

/** All achievements of one project, with their materials. */
export default function AchievementList({ projectName, items, onClose, onAdd, onEdit, onDelete }: {
  projectName: string;
  items: AchievementData[];
  onClose: () => void;
  onAdd: () => void;
  onEdit: (a: AchievementData) => void;
  onDelete: (a: AchievementData) => void;
}) {
  const t = useT();

  useEffect(() => {
    // Escape closes the form first when it's open on top of this list.
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.getElementById("ach-form-title")) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="v-overlay ach-layer" role="dialog" aria-modal="true" aria-labelledby="ach-list-title">
      <div className="v-backdrop" onClick={onClose} />
      <div className="v-drawer" style={{ width: "min(760px, 100%)" }}>
        <div className="v-drawer-head">
          <span className="v-eyebrow">{t("ach.eyebrow")} · {projectName}</span>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button className="v-btn v-btn-sm" onClick={onAdd}><IPlus /> {t("ach.add")}</button>
            <button className="v-icon-btn" onClick={onClose} aria-label={t("common.close")}><IX /></button>
          </div>
        </div>

        <div className="v-drawer-body">
          <h2 id="ach-list-title" className="v-form-title">{t("ach.listTitle")} <em>{t("ach.listTitleEm")}</em></h2>

          {items.length === 0 ? (
            <p className="v-hint" style={{ marginTop: 24 }}>{t("ach.empty")}</p>
          ) : (
            <div className="ach-list">
              {items.map((a) => {
                const images = a.files.filter((f) => isImage(f.contentType) || isVideo(f.contentType));
                const docs = a.files.filter((f) => !isImage(f.contentType) && !isVideo(f.contentType));
                return (
                  <article key={a.id} className="ach-card">
                    <div className="ach-card-head">
                      <span className={`ach-medal tone-${LEVEL_TONE[a.level] ?? "school"}`}><ITrophy /></span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <h3 className="ach-card-title">{a.title}</h3>
                        <div className="ach-tags">
                          <span className="ach-tag is-award">{a.award}</span>
                          <span className={`ach-tag tone-${LEVEL_TONE[a.level] ?? "school"}`}>{a.level}</span>
                          <span className="ach-tag">{a.year}</span>
                          <span className={`ach-tag ${a.isPublic ? "is-public" : "is-private"}`} title={t(a.isPublic ? "ach.publicOn" : "ach.publicOff")}>{t(a.isPublic ? "ach.tagPublic" : "ach.tagPrivate")}</span>
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button className="v-icon-btn" onClick={() => onEdit(a)} aria-label={t("card.edit")} title={t("card.edit")}><IEdit /></button>
                        <button className="v-icon-btn" onClick={() => onDelete(a)} aria-label={t("card.delete")} title={t("card.delete")}><ITrash /></button>
                      </div>
                    </div>

                    {a.files.length === 0 && <p className="v-hint" style={{ marginTop: 12 }}>{t("ach.noFiles")}</p>}

                    {images.length > 0 && (
                      <div className="ach-gallery">
                        {images.map((f) => isVideo(f.contentType) ? (
                          isLinkVideo(f.contentType)
                            ? <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer" className="ach-gallery-video is-link" title={f.caption || f.name}><VideoMedia src={f.url} type={f.contentType} thumb={f.thumbUrl} mode="still" /><span className="cc-play">▶</span></a>
                            : <div key={f.url} className="ach-gallery-video"><video src={f.url} controls preload="metadata" /></div>
                        ) : (
                          <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer" title={f.name}>
                            <img src={f.thumbUrl || f.url} alt={f.caption || f.name} loading="lazy" />
                          </a>
                        ))}
                      </div>
                    )}

                    {docs.length > 0 && (
                      <ul className="ach-files" style={{ marginTop: 12 }}>
                        {docs.map((f) => (
                          <li key={f.url} className="ach-file is-done">
                            <span className="ach-thumb ach-thumb-icon"><IFile /></span>
                            <span className="ach-file-main">
                              <span className="ach-file-name">{f.name}</span>
                              <span className="ach-file-sub"><FileBadge type={f.contentType} /> {formatBytes(f.size)}</span>
                            </span>
                            <a className="v-btn v-btn-sm" href={f.url} target="_blank" rel="noopener noreferrer">{t("ach.open")} <IArrowUpRight /></a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
