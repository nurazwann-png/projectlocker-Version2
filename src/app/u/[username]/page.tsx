"use client";

import { useEffect, useState, use } from "react";
import { useSession } from "@/lib/session";
import PortfolioView, { toPortfolio, type PortfolioState } from "@/components/PortfolioView";
import { recordVisit } from "@/lib/recordVisit";

/** A member's portfolio: the owner's preview, or a visitor whose access request was accepted. Others can ask for access. */
export default function OwnerPortfolioPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = use(params);
  const { user, isLoaded } = useSession();
  const [state, setState] = useState<PortfolioState>({ kind: "loading" });
  const [isPublic, setIsPublic] = useState(false);

  useEffect(() => {
    if (!isLoaded) return;
    (async () => {
      try {
        const [pRes, prRes, evRes] = await Promise.all([
          fetch(`/api/public/${username}/profile`),
          fetch(`/api/public/${username}/projects`),
          fetch(`/api/public/${username}/evidence`),
        ]);
        if (pRes.status === 404) return setState({ kind: "message", title: "px.notFound", sub: "px.privateSub" });
        if (!pRes.ok || !prRes.ok) return setState({ kind: "message", title: "px.private", sub: "ar.privateSub", access: username });
        const p = await pRes.json();
        setIsPublic(p.isPublic === true);
        setState({ kind: "ready", data: toPortfolio(p, await prRes.json(), { ownerId: p.ownerId, viewerIsAdmin: p.viewerIsAdmin, evidence: evRes.ok ? await evRes.json() : [] }) });
      } catch {
        setState({ kind: "message", title: "px.private", sub: "px.privateSub" });
      }
    })();
  }, [username, isLoaded]);

  const isOwner = state.kind === "ready" && !!user && state.data.ownerId === user.id;
  const banner = isOwner || state.kind !== "ready" ? "owner" : isPublic ? "public" : "shared";
  return (
    <PortfolioView
      state={state}
      path={`/ u / ${username}`}
      banner={banner}
      viewerId={user?.id}
      onProjectOpen={(projectId) => {
        if (isOwner) return;
        const from = new URLSearchParams(window.location.search).get("from");
        recordVisit(projectId, from === "community" ? "community" : "profile");
      }}
    />
  );
}
