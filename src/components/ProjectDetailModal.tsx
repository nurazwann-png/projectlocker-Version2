"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import type { Project } from "@/types/project";
import StatusBadge from "./StatusBadge";
import CommentSection from "./CommentSection";
import Cover from "./Cover";
import { formatDate, healthBreakdown, healthColor, pad } from "@/lib/projectMeta";
import { IActivity, IArrowUpRight, ICheck, IEdit, IEye, IGithub, ILock, IPlus, IServer, IShield, ITrophy, IUnlock, IX } from "./icons";
import type { TKey } from "@/lib/i18n";
import { hasCare, hasHosting, type TechDetails } from "@/lib/techDetails";
import { hasImpact } from "@/lib/impact";
import AchievementForm from "./AchievementForm";
import AchievementList from "./AchievementList";
import type { AchievementData } from "@/lib/achievements";
import { useT } from "@/lib/i18n";

interface Viewer {
  viewerName: string;
  viewerId: string | null;
  count: number;
  lastSeen: string;
}

interface ProjectDetailModalProps {
  project: Project | null;
  number?: number;
  onClose: () => void;
  onEdit: (project: Project) => void;
  onNotesChange: (id: string, notes: string) => void;
  onNotesLockChange?: (id: string, locked: boolean) => void;
  onNotesPinChange?: (pin: string) => void;
  notesPin?: string | null;
  readOnly?: boolean;
  isOwner?: boolean;
  isAdmin?: boolean;
  showViewers?: boolean;
  onView?: (projectId: string) => void;
  onOpen?: (projectId: string) => void;
}

function relativeTime(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

/** Label/value rows for the hosting and care answers. */
function TechRows({ rows }: { rows: [string, string | undefined][] }) {
  const shown = rows.filter(([, v]) => v);
  return (
    <dl className="v-tech-rows">
      {shown.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}

function techSections(d: TechDetails, t: (k: TKey) => string) {
  const label = (group: string, ids?: string[]) => (ids?.length ? ids.map((id) => t(`td.${group}.${id}` as TKey)).join(" · ") : undefined);
  const host = d.host === "other" ? d.hostOther || t("td.host.other") : label("host", d.host ? [d.host] : []);
  const db = d.database === "other" ? d.databaseOther || t("td.database.other") : label("database", d.database ? [d.database] : []);
  return {
    hosting: [
      [t("td.hostQ"), host],
      [t("td.appTypesQ"), label("appTypes", d.appTypes)],
      [t("td.domainQ"), label("domain", d.domain ? [d.domain] : [])],
      [t("td.databaseQ"), db],
      [t("td.deployQ"), label("deploy", d.deploy ? [d.deploy] : [])],
    ] as [string, string | undefined][],
    care: [
      [t("td.monitoringQ"), label("monitoring", d.monitoring)],
      [t("td.backupQ"), label("backup", d.backup ? [d.backup] : [])],
      [t("td.updatesQ"), label("updates", d.updates ? [d.updates] : [])],
      [t("td.usersQ"), label("users", d.users ? [d.users] : [])],
    ] as [string, string | undefined][],
  };
}

function NotesContent({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer" style={{ color: "var(--v-signal)", textDecoration: "underline", wordBreak: "break-all" }}>{part}</a>
        ) : <span key={i}>{part}</span>
      )}
    </>
  );
}

export default function ProjectDetailModal({
  project, number, onClose, onEdit, onNotesChange,
  onNotesLockChange, onNotesPinChange,
  notesPin, readOnly = false, isOwner = false, showViewers = false, onView, onOpen,
}: ProjectDetailModalProps) {
  const t = useT();
  const [notes, setNotes] = useState("");
  const [notesSaved, setNotesSaved] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [notesUnlocked, setNotesUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState(false);

  const [settingPin, setSettingPin] = useState(false);
  const [lockAfterPin, setLockAfterPin] = useState(false);
  const [pinDraft, setPinDraft] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [pinConfirmError, setPinConfirmError] = useState(false);
  const [pinSaving, setPinSaving] = useState(false);

  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [totalViews, setTotalViews] = useState(0);
  const [uniqueViews, setUniqueViews] = useState(0);
  const [guestViews, setGuestViews] = useState(0);
  const [viewersExpanded, setViewersExpanded] = useState(false);

  // Achievements (owner, in their own locker only)
  const canManageAchievements = isOwner && !readOnly;
  const [achievements, setAchievements] = useState<AchievementData[]>([]);
  const [achForm, setAchForm] = useState<{ editing: AchievementData | null } | null>(null);
  const [achListOpen, setAchListOpen] = useState(false);
  const [healthOpen, setHealthOpen] = useState(false);

  useEffect(() => {
    if (!project) return;
    setNotes(project.notes ?? "");
    setNotesUnlocked(false);
    setPinInput(""); setPinError(false);
    setSettingPin(false); setLockAfterPin(false);
    setPinDraft(""); setPinConfirm(""); setPinConfirmError(false);
    setViewers([]); setTotalViews(0); setViewersExpanded(false);
    setAchievements([]); setAchForm(null); setAchListOpen(false); setHealthOpen(false);
    onOpen?.(project.id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id]);

  useEffect(() => {
    if (!project || (!isOwner && !showViewers)) return;
    fetch(`/api/projects/${project.id}/views`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (data) { setViewers(data.viewers); setTotalViews(data.totalViews); setUniqueViews(data.uniqueViewers ?? data.viewers.length); setGuestViews(data.guests ?? 0); } })
      .catch(() => {});
  }, [project?.id, isOwner, showViewers]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!project || !canManageAchievements) return;
    fetch(`/api/projects/${project.id}/achievements`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => { if (Array.isArray(list)) setAchievements(list); })
      .catch(() => {});
  }, [project?.id, canManageAchievements]); // eslint-disable-line react-hooks/exhaustive-deps

  const closeAchForm = useCallback(() => setAchForm(null), []);
  const closeAchList = useCallback(() => setAchListOpen(false), []);

  function achievementSaved(saved: AchievementData) {
    setAchievements((list) => {
      const next = list.some((a) => a.id === saved.id) ? list.map((a) => (a.id === saved.id ? saved : a)) : [saved, ...list];
      return next.sort((a, b) => b.year - a.year || b.createdAt.localeCompare(a.createdAt));
    });
    setAchForm(null);
    setAchListOpen(true);
  }

  async function deleteAchievement(a: AchievementData) {
    if (!window.confirm(t("ach.deleteConfirm"))) return;
    const res = await fetch(`/api/achievements/${a.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) setAchievements((list) => list.filter((x) => x.id !== a.id));
  }

  const handleNotesChange = useCallback((val: string) => {
    setNotes(val);
    setNotesSaved(false);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (!project) return;
    saveTimer.current = setTimeout(() => {
      onNotesChange(project.id, val);
      setNotesSaved(true);
      setTimeout(() => setNotesSaved(false), 2000);
    }, 800);
  }, [project, onNotesChange]);

  useEffect(() => {
    if (!project) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".ach-layer")) onClose(); };
    window.addEventListener("keydown", handler);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", handler); document.body.style.overflow = prevOverflow; };
  }, [project, onClose]);

  if (!project) return null;

  const liveUrl = project.liveUrl?.startsWith("http") ? project.liveUrl : project.liveUrl ? `https://${project.liveUrl}` : null;
  const repoUrl = project.repoUrl?.startsWith("http") ? project.repoUrl : project.repoUrl ? `https://${project.repoUrl}` : null;
  const isLocked = project.notesLocked ?? false;
  const health = healthBreakdown(project);
  const score = health.total;
  const features = (project.features ?? []).filter(Boolean);

  function tryUnlock() {
    if (!notesPin) { setNotesUnlocked(true); return; }
    if (pinInput === notesPin) { setNotesUnlocked(true); setPinError(false); setPinInput(""); }
    else { setPinError(true); setPinInput(""); }
  }

  function handleLockClick() {
    if (!notesPin) { setLockAfterPin(true); setSettingPin(true); }
    else { onNotesLockChange?.(project!.id, true); setNotesUnlocked(false); }
  }

  async function handleSavePin() {
    if (pinDraft.length !== 4) return;
    if (pinDraft !== pinConfirm) { setPinConfirmError(true); return; }
    setPinSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notesPin: pinDraft }),
      });
      if (!res.ok) return;
      onNotesPinChange?.(pinDraft);
      if (lockAfterPin) { onNotesLockChange?.(project!.id, true); setNotesUnlocked(false); }
    } catch {
      // network failure — keep dialog state reset below
    } finally {
      setPinSaving(false);
      setSettingPin(false);
      setLockAfterPin(false);
      setPinDraft(""); setPinConfirm(""); setPinConfirmError(false);
    }
  }

  return (
    <div className="v-overlay" role="dialog" aria-modal="true" aria-labelledby="pd-title">
      <div className="v-backdrop" onClick={onClose} />
      <div className="v-drawer" style={{ width: "min(780px, 100%)" }}>
        <div className="v-drawer-head">
          <span className="v-eyebrow">{t("detail.entry", { n: pad(number ?? 0, 3) })}</span>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {!readOnly && (
              <button onClick={() => { onClose(); onEdit(project); }} className="v-btn v-btn-sm"><IEdit /> {t("card.edit")}</button>
            )}
            <button onClick={onClose} className="v-icon-btn" aria-label={t("common.close")}><IX /></button>
          </div>
        </div>

        <div className="v-drawer-body">
          <div className="v-dossier-media">
            <Cover name={project.name} src={project.thumbnail} liveUrl={project.liveUrl} />
          </div>

          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
            <h2 id="pd-title" className="v-dossier-title">{project.name}</h2>
          </div>
          <p className="v-dossier-desc">{project.description}</p>

          {hasImpact(project.impact) && (
            <div className="v-impact">
              <span className="v-eyebrow">{t("detail.impact")}</span>
              {project.impact.statement && <p className="v-impact-text">{project.impact.statement}</p>}
              {(project.impact.who?.length ?? 0) > 0 && (
                <div className="v-impact-who">
                  {project.impact.who!.map((w) => <span key={w} className="ach-tag">{t(`imp.who.${w}` as TKey)}</span>)}
                </div>
              )}
            </div>
          )}

          {(liveUrl || (!readOnly && repoUrl) || canManageAchievements) && (
            <div style={{ display: "flex", gap: 8, marginTop: 22, flexWrap: "wrap" }}>
              {liveUrl && (
                <a href={liveUrl} target="_blank" rel="noopener noreferrer" onClick={() => onView?.(project.id)} className="v-btn v-btn-primary">
                  {t("detail.openLive")} <IArrowUpRight />
                </a>
              )}
              {!readOnly && repoUrl && (
                <a href={repoUrl} target="_blank" rel="noopener noreferrer" onClick={() => onView?.(project.id)} className="v-btn">
                  <IGithub /> {t("detail.repo")}
                </a>
              )}
              {canManageAchievements && achievements.length > 0 && (
                <button type="button" className="v-btn" onClick={() => setAchListOpen(true)}>
                  <ITrophy /> {t("ach.view")} <span className="ach-count">{achievements.length}</span>
                </button>
              )}
              {canManageAchievements && (
                <button type="button" className="v-btn" onClick={() => setAchForm({ editing: null })}>
                  <IPlus /> {t("ach.add")}
                </button>
              )}
            </div>
          )}

          <div className="v-meta">
            <div><div className="v-mono" style={{ fontSize: 10, color: "var(--v-faint)" }}>{t("detail.status")}</div><div className="v-meta-val"><StatusBadge status={project.status} /></div></div>
            <div><div className="v-mono" style={{ fontSize: 10, color: "var(--v-faint)" }}>{t("detail.shipped")}</div><div className="v-meta-val">{formatDate(project.deploymentDate)}</div></div>
            <div>
              <div className="v-mono" style={{ fontSize: 10, color: "var(--v-faint)" }}>{t("detail.health")}</div>
              <button type="button" className="v-meta-val v-health-btn" aria-expanded={healthOpen} onClick={() => setHealthOpen((v) => !v)} title={t("health.explain")}>
                <span className="v-health-bar" style={{ width: 56 }}><i style={{ width: `${score}%`, background: healthColor(score) }} /></span>
                <span style={{ fontFamily: "var(--v-mono)", fontSize: 13 }}>{score}</span>
                <span aria-hidden style={{ fontSize: 10, color: "var(--v-faint)" }}>{healthOpen ? "▴" : "▾"}</span>
              </button>
            </div>
            <div><div className="v-mono" style={{ fontSize: 10, color: "var(--v-faint)" }}>{t("detail.added")}</div><div className="v-meta-val">{formatDate(project.createdAt)}</div></div>
          </div>

          {healthOpen && (
            <div className="v-health-panel">
              <div className="v-health-sum">
                <div><span>{t("health.condition")}</span><b>{health.condition}<small>/70</small></b></div>
                <div><span>{t("health.bonus")}</span><b>{health.bonus}<small>/30</small></b></div>
              </div>
              <p className="v-hint" style={{ margin: "10px 0" }}>{t("health.conditionHint")}</p>
              <ul className="v-health-list">
                {health.checklist.map((c) => (
                  <li key={c.key} className={c.done ? "is-done" : ""}>
                    <span className="v-sec-box">{c.done && <ICheck />}</span>
                    <span style={{ flex: 1 }}>{t(`health.item.${c.key}` as TKey)}</span>
                    <span className="v-mono">+{c.points}</span>
                  </li>
                ))}
              </ul>
              {!readOnly && health.bonus < 30 && (
                <button type="button" className="v-btn v-btn-sm" style={{ marginTop: 12 }} onClick={() => { onClose(); onEdit(project); }}>
                  <IEdit /> {t("health.fill")}
                </button>
              )}
            </div>
          )}

          {project.techStack.length > 0 && (
            <div className="v-block">
              <div className="v-block-head"><span className="v-eyebrow">{t("detail.stack")}</span></div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {project.techStack.map((tag) => <span key={tag} className="v-chip" style={{ paddingRight: 10 }}>{tag}</span>)}
              </div>
            </div>
          )}

          {(hasHosting(project.techDetails) || hasCare(project.techDetails)) && (() => {
            const sec = techSections(project.techDetails, t);
            return (
              <div className="v-block v-tech-grid">
                {hasHosting(project.techDetails) && (
                  <div>
                    <div className="v-block-head"><span className="v-eyebrow"><IServer style={{ width: 13, height: 13, verticalAlign: -2, marginRight: 6 }} />{t("detail.hosting")}</span></div>
                    <TechRows rows={sec.hosting} />
                  </div>
                )}
                {hasCare(project.techDetails) && (
                  <div>
                    <div className="v-block-head"><span className="v-eyebrow"><IActivity style={{ width: 13, height: 13, verticalAlign: -2, marginRight: 6 }} />{t("detail.care")}</span></div>
                    <TechRows rows={sec.care} />
                  </div>
                )}
              </div>
            );
          })()}

          {((project.securityMeasures?.length ?? 0) > 0 || (!readOnly && project.securityNotes)) && (
            <div className="v-block">
              <div className="v-block-head"><span className="v-eyebrow"><IShield style={{ width: 13, height: 13, verticalAlign: -2, marginRight: 6 }} />{t("detail.security")}</span></div>
              {(project.securityMeasures?.length ?? 0) > 0 && (
                <ul className="v-sec-list">
                  {project.securityMeasures.map((m) => <li key={m}><ICheck />{t(`secm.${m}` as TKey)}</li>)}
                </ul>
              )}
              {!readOnly && project.securityNotes && <div className="v-notes-box" style={{ marginTop: 12 }}><NotesContent text={project.securityNotes} /></div>}
            </div>
          )}

          {features.length > 0 && (
            <div className="v-block">
              <div className="v-block-head"><span className="v-eyebrow">{t("detail.highlights")}</span></div>
              <ol className="v-features">{features.map((f, i) => <li key={i}>{f}</li>)}</ol>
            </div>
          )}

          {/* Notes */}
          {readOnly ? (
            isLocked ? (
              <div className="v-block">
                <div className="v-lockbox"><ILock style={{ width: 20, height: 20, color: "var(--v-faint)" }} /><span style={{ color: "var(--v-muted)" }}>{t("detail.notesPrivate")}</span></div>
              </div>
            ) : project.notes ? (
              <div className="v-block">
                <div className="v-block-head"><span className="v-eyebrow">{t("detail.notes")}</span></div>
                <div className="v-notes-box"><NotesContent text={project.notes} /></div>
              </div>
            ) : null
          ) : (
            <div className="v-block">
              <div className="v-block-head">
                <span className="v-eyebrow">{t("detail.privateNotes")}</span>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  {notesSaved && !isLocked && <span className="v-mono" style={{ color: "var(--v-signal)", marginRight: 6 }}>{t("common.saved")}</span>}
                  {(!isLocked || notesUnlocked) && (
                    <button onClick={() => { setSettingPin((v) => !v); setLockAfterPin(false); }} className="v-btn v-btn-sm v-btn-quiet">
                      {notesPin ? t("detail.changePin") : t("detail.setPin")}
                    </button>
                  )}
                  {!isLocked ? (
                    <button onClick={handleLockClick} className="v-btn v-btn-sm v-btn-quiet" title={t("detail.lock")}><ILock /> {t("detail.lock")}</button>
                  ) : notesUnlocked ? (
                    <button onClick={() => { onNotesLockChange?.(project.id, false); setNotesUnlocked(false); }} className="v-btn v-btn-sm v-btn-quiet" style={{ color: "var(--v-signal)" }} title={t("detail.removeLock")}>
                      <IUnlock /> {t("detail.removeLock")}
                    </button>
                  ) : null}
                </div>
              </div>

              {settingPin && (
                <div className="v-subpanel" style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 13, color: "var(--v-text)", marginBottom: 12 }}>{notesPin ? t("detail.pinChangeTitle") : t("detail.pinSetTitle")}</div>
                  <div className="v-field-row">
                    <input type="password" inputMode="numeric" maxLength={4} value={pinDraft}
                      onChange={(e) => { setPinDraft(e.target.value.replace(/\D/g, "")); setPinConfirmError(false); }}
                      placeholder={t("detail.newPin")} className="v-input" />
                    <input type="password" inputMode="numeric" maxLength={4} value={pinConfirm}
                      onChange={(e) => { setPinConfirm(e.target.value.replace(/\D/g, "")); setPinConfirmError(false); }}
                      placeholder={t("detail.confirmPin")} className={`v-input${pinConfirmError ? " is-error" : ""}`} />
                  </div>
                  {pinConfirmError && <div className="v-error" style={{ marginTop: 8 }}>{t("detail.pinMismatch")}</div>}
                  <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                    <button onClick={handleSavePin} disabled={pinSaving || pinDraft.length !== 4} className="v-btn v-btn-sm v-btn-primary">
                      {pinSaving ? t("detail.saving") : lockAfterPin ? t("detail.savePinLock") : t("detail.savePin")}
                    </button>
                    <button onClick={() => { setSettingPin(false); setLockAfterPin(false); setPinDraft(""); setPinConfirm(""); setPinConfirmError(false); }} className="v-btn v-btn-sm v-btn-quiet">{t("common.cancel")}</button>
                  </div>
                </div>
              )}

              {isLocked && !notesUnlocked ? (
                <div className="v-lockbox">
                  <ILock style={{ width: 22, height: 22, color: "var(--v-muted)" }} />
                  <span style={{ color: "var(--v-muted)", fontSize: 14 }}>{t("detail.enterPin")}</span>
                  <input type="password" inputMode="numeric" maxLength={4} value={pinInput}
                    onChange={(e) => { setPinInput(e.target.value.replace(/\D/g, "")); setPinError(false); }}
                    onKeyDown={(e) => { if (e.key === "Enter") tryUnlock(); }}
                    placeholder="····" className={`v-input v-pin-input${pinError ? " is-error" : ""}`} autoFocus />
                  {pinError && <span className="v-error">{t("detail.wrongPin")}</span>}
                  <button onClick={tryUnlock} className="v-btn v-btn-sm">{t("detail.unlock")}</button>
                </div>
              ) : (
                <>
                  <textarea value={notes} onChange={(e) => handleNotesChange(e.target.value)}
                    placeholder={t("detail.notesPh")} rows={5} className="v-input" />
                  <div className="v-hint" style={{ marginTop: 8 }}>{t("detail.autosave")}</div>
                </>
              )}
            </div>
          )}

          {(isOwner || showViewers) && (
            <div className="v-block">
              <button onClick={() => setViewersExpanded((v) => !v)} className="v-btn v-btn-sm v-btn-quiet" style={{ paddingLeft: 0 }}>
                <IEye /> {t("detail.views", { n: totalViews, u: uniqueViews })} {viewersExpanded ? "▴" : "▾"}
              </button>
              {viewersExpanded && (
                <div style={{ marginTop: 8, borderTop: "1px solid var(--v-line)" }}>
                  {guestViews > 0 && <p className="v-hint" style={{ padding: "10px 0 0" }}>{t("detail.guests", { n: guestViews })}</p>}
                  {viewers.length === 0 ? (
                    guestViews > 0 ? null : <p className="v-hint" style={{ padding: "12px 0" }}>{t("detail.noViews")}</p>
                  ) : viewers.map((v, i) => (
                    <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid var(--v-line)" }}>
                      <span style={{ width: 28, height: 28, borderRadius: 8, display: "grid", placeItems: "center", background: "var(--v-panel-3)", fontFamily: "var(--v-display)", fontSize: 16 }}>{v.viewerName.charAt(0).toUpperCase()}</span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: 13 }}>{v.viewerId ? `@${v.viewerName}` : v.viewerName}</span>
                        <span className="v-hint">{t("detail.lastSeen", { t: relativeTime(v.lastSeen) })}</span>
                      </span>
                      <span className="v-mono" style={{ color: "var(--v-signal)" }}>{v.count}×</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {achListOpen && (
            <AchievementList
              projectName={project.name}
              items={achievements}
              onClose={closeAchList}
              onAdd={() => setAchForm({ editing: null })}
              onEdit={(a) => setAchForm({ editing: a })}
              onDelete={deleteAchievement}
            />
          )}
          {achForm && (
            <AchievementForm projectId={project.id} initial={achForm.editing} onClose={closeAchForm} onSaved={achievementSaved} />
          )}

          <div className="v-comments">
            <CommentSection projectId={project.id} isOwner={isOwner} onCommentPosted={() => onView?.(project.id)} />
          </div>
        </div>
      </div>
    </div>
  );
}
