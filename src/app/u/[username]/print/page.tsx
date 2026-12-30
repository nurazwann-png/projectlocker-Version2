"use client";

import { useEffect, useMemo, useState, use } from "react";
import Link from "next/link";
import { useSession } from "@/lib/session";
import { toPortfolio, type PortfolioData } from "@/components/PortfolioView";
import type { Evidence } from "@/components/EvidenceView";
import { useT, type TKey } from "@/lib/i18n";
import { formatDate, monogram } from "@/lib/projectMeta";
import { hasImpact } from "@/lib/impact";
import { isImage } from "@/lib/achievements";
import { isLinkVideo } from "@/lib/videoLinks";
import { IArrowUpRight, IDownload, LockerMark } from "@/components/icons";

type Status = "loading" | "denied" | "ready";

/** A clean, printable portfolio. "Save as PDF" uses the browser's own print dialog. Owner only. */
export default function PrintPortfolioPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = use(params);
  const t = useT();
  const { isLoaded, user } = useSession();
  const [status, setStatus] = useState<Status>("loading");
  const [data, setData] = useState<PortfolioData | null>(null);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [onlyPublic, setOnlyPublic] = useState(true);
  const [photos, setPhotos] = useState(true);

  useEffect(() => {
    if (!isLoaded) return;
    (async () => {
      try {
        const [pRes, prRes, evRes] = await Promise.all([
          fetch(`/api/public/${username}/profile`),
          fetch(`/api/public/${username}/projects`),
          fetch("/api/achievements", { credentials: "include" }),
        ]);
        if (!pRes.ok || !prRes.ok) return setStatus("denied");
        const p = await pRes.json();
        // Only the owner prints their own portfolio (achievements come from the signed-in account).
        if (!user || p.ownerId !== user.id) return setStatus("denied");
        setData(toPortfolio(p, await prRes.json(), { ownerId: p.ownerId }));
        setEvidence(evRes.ok ? await evRes.json() : []);
        setStatus("ready");
      } catch {
        setStatus("denied");
      }
    })();
  }, [username, isLoaded, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const byProject = useMemo(() => {
    const m = new Map<string, Evidence[]>();
    for (const a of evidence) {
      if (onlyPublic && !a.isPublic) continue;
      m.set(a.projectId, [...(m.get(a.projectId) ?? []), a]);
    }
    return m;
  }, [evidence, onlyPublic]);

  if (status === "loading") return <div className="pr-wait"><div className="px-spinner" /></div>;
  if (status === "denied" || !data) return (
    <div className="pr-wait">
      <p>{t("px.privateSub")}</p>
      <Link href="/" className="v-btn">{t("pdf.back")}</Link>
    </div>
  );

  const { profile, projects } = data;
  const name = data.displayName || (data.handle ? `@${data.handle}` : "Portfolio");
  const sorted = [...projects].sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.deploymentDate || b.createdAt).localeCompare(a.deploymentDate || a.createdAt));
  const achievementCount = [...byProject.values()].reduce((n, l) => n + l.length, 0);
  const links = [profile.links.github, profile.links.linkedin, profile.links.website].filter(Boolean) as string[];
  const today = new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="pr-page">
      <div className="pr-toolbar" role="toolbar">
        <Link href={`/u/${username}`} className="v-btn v-btn-sm">← {t("pdf.back")}</Link>
        <label className="pr-opt"><input type="checkbox" checked={onlyPublic} onChange={(e) => setOnlyPublic(e.target.checked)} /> {t("pdf.onlyPublic")}</label>
        <label className="pr-opt"><input type="checkbox" checked={photos} onChange={(e) => setPhotos(e.target.checked)} /> {t("pdf.photos")}</label>
        <span style={{ flex: 1 }} />
        <span className="pr-tip">{t("pdf.tip")}</span>
        <button type="button" className="v-btn v-btn-primary v-btn-sm" onClick={() => window.print()}><IDownload /> {t("pdf.save")}</button>
      </div>

      <article className="pr-sheet">
        <header className="pr-head">
          <div className="pr-avatar">{profile.avatar ? <img src={profile.avatar} alt="" /> : <span>{monogram(name.replace("@", ""))}</span>}</div>
          <div style={{ minWidth: 0 }}>
            <div className="pr-kicker">{t("pdf.kicker")}</div>
            <h1>{name}</h1>
            {profile.bio && <p className="pr-bio">{profile.bio}</p>}
            {links.length > 0 && <p className="pr-links">{links.map((l) => l.replace(/^https?:\/\/(www\.)?/, "")).join("  ·  ")}</p>}
          </div>
        </header>

        <div className="pr-stats">
          <div><b>{projects.length}</b><span>{t("stat.projects")}</span></div>
          <div><b>{projects.filter((p) => p.status === "Live").length}</b><span>{t("stat.live")}</span></div>
          <div><b>{new Set(projects.flatMap((p) => p.techStack)).size}</b><span>{t("stat.tech")}</span></div>
          <div><b>{achievementCount}</b><span>{t("pdf.achievements")}</span></div>
        </div>
        {profile.skills.length > 0 && <p className="pr-skills"><b>{t("px.skills")}:</b> {profile.skills.join(", ")}</p>}

        <h2 className="pr-section">{t("px.work")}</h2>
        {sorted.map((p, i) => {
          const awards = byProject.get(p.id) ?? [];
          const pics = photos ? awards.flatMap((a) => a.files.filter((f) => isImage(f.contentType))).slice(0, 4) : [];
          return (
            <section key={p.id} className="pr-project">
              <div className="pr-project-head">
                <span className="pr-no">{String(i + 1).padStart(2, "0")}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3>{p.name}</h3>
                  <div className="pr-meta">
                    {t(`status.${p.status}` as TKey)}
                    {p.deploymentDate && <> · {formatDate(p.deploymentDate)}</>}
                    {p.liveUrl && <> · <a href={p.liveUrl}>{p.liveUrl.replace(/^https?:\/\//, "")}</a></>}
                  </div>
                </div>
                {p.thumbnail && <img className="pr-thumb" src={p.thumbnail} alt="" />}
              </div>
              {p.description && <p className="pr-desc">{p.description}</p>}
              {p.techStack.length > 0 && <p className="pr-line"><b>{t("pdf.tech")}:</b> {p.techStack.join(", ")}</p>}
              {hasImpact(p.impact) && (
                <p className="pr-line">
                  <b>{t("pdf.impact")}:</b> {p.impact?.statement}
                  {p.impact?.who?.length ? <> ({p.impact.who.map((w) => t(`imp.who.${w}` as TKey)).join(", ")})</> : null}
                </p>
              )}
              {p.securityMeasures && p.securityMeasures.length > 0 && (
                <p className="pr-line"><b>{t("pdf.security")}:</b> {p.securityMeasures.map((m) => t(`secm.${m}` as TKey)).join(", ")}</p>
              )}
              {awards.length > 0 && (
                <ul className="pr-awards">
                  {awards.map((a) => <li key={a.id}>🏅 <b>{a.award}</b> · {a.title} · {a.level} {a.year}</li>)}
                </ul>
              )}
              {awards.some((a) => a.files.some((f) => isLinkVideo(f.contentType))) && (
                <p className="pr-line pr-videos">
                  <b>{t("pdf.videos")}:</b>{" "}
                  {awards.flatMap((a) => a.files.filter((f) => isLinkVideo(f.contentType))).map((f, k) => (
                    <span key={f.url}>{k > 0 && " · "}▶ <a href={f.url}>{f.caption || f.name}</a></span>
                  ))}
                </p>
              )}
              {pics.length > 0 && (
                <div className="pr-photos">
                  {pics.map((f) => <figure key={f.id}><img src={f.thumbUrl || f.url} alt="" />{f.caption && <figcaption>{f.caption}</figcaption>}</figure>)}
                </div>
              )}
            </section>
          );
        })}

        <footer className="pr-foot">
          <span><LockerMark className="pr-mark" /> Project Locker</span>
          <span>{t("pdf.generated", { d: today })}</span>
          <a href={`/u/${username}`}>{t("pdf.online")} <IArrowUpRight /></a>
        </footer>
      </article>
    </div>
  );
}
