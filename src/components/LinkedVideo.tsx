"use client";

import { embedUrl, isLinkVideo } from "@/lib/videoLinks";

/**
 * One component for both kinds of video: files we store (<video>) and YouTube / Google Drive links (their player).
 * - still: a picture, nothing plays
 * - preview: plays silently on a loop (Drive can't autoplay, so it stays a picture)
 * - full: the normal player with sound and controls
 */
export default function VideoMedia({ src, type, thumb, mode, className }: {
  src: string; type: string; thumb?: string | null; mode: "still" | "preview" | "full"; className?: string;
}) {
  if (!isLinkVideo(type)) {
    if (mode === "full") return <video className={className} src={src} controls autoPlay playsInline />;
    if (mode === "preview") return <video key="live" className={className} src={src} muted autoPlay loop playsInline preload="auto" />;
    return <video key="still" className={className} src={`${src}#t=0.5`} muted preload="metadata" playsInline />;
  }
  const canPreview = type === "video/x-youtube";
  if (mode === "full" || (mode === "preview" && canPreview)) {
    return (
      <iframe
        key={mode}
        className={`vm-frame${mode === "preview" ? " is-preview" : ""}${className ? ` ${className}` : ""}`}
        src={embedUrl(src, mode === "full" ? "full" : "preview") ?? undefined}
        title="Video"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        loading="lazy"
        tabIndex={mode === "preview" ? -1 : undefined}
      />
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={`vm-still${className ? ` ${className}` : ""}`} src={thumb ?? ""} alt="" referrerPolicy="no-referrer" loading="lazy" draggable={false}
    onError={(e) => { (e.target as HTMLImageElement).style.opacity = "0"; }} />;
}
