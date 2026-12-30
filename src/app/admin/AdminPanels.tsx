"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { monogram, pad } from "@/lib/projectMeta";
import { ISearch, ITrash } from "@/components/icons";

/* ── shared ── */

function adminFetch(path: string, pin?: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (pin) headers["x-admin-pin"] = pin;
  if (init.body) headers["Content-Type"] = "application/json";
  return fetch(path, { ...init, headers, credentials: "include" });
}

const mb = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);

function ago(iso: string | null): string {
  if (!iso) return "never";
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function Head({ title, right }: { title: string; right?: React.ReactNode }) {
  return <div className="ax-head"><span className="v-eyebrow">{title}</span>{right}</div>;
}

/* ── 8. Announcements ── */

type Announcement = { id: string; message: string; tone: string; active: boolean; endsAt: string | null; createdBy: string; createdAt: string };

export function AnnouncementsPanel({ pin, onChange }: { pin?: string; onChange: () => void }) {
  const [rows, setRows] = useState<Announcement[] | null>(null);
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"info" | "warning">("info");
  const [days, setDays] = useState("7");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    adminFetch("/api/admin/announcements", pin).then((r) => (r.ok ? r.json() : [])).then(setRows).catch(() => setRows([]));
  }, [pin]);
  useEffect(load, [load]);

  async function post() {
    if (!message.trim()) return;
    setBusy(true);
    try {
      const r = await adminFetch("/api/admin/announcements", pin, { method: "POST", body: JSON.stringify({ message, tone, days: Number(days) || 0 }) });
      if (r.ok) { setMessage(""); load(); onChange(); }
    } finally { setBusy(false); }
  }

  async function end(id: string) {
    await adminFetch("/api/admin/announcements", pin, { method: "PATCH", body: JSON.stringify({ id }) });
    load(); onChange();
  }

  const now = Date.now();
  const live = (a: Announcement) => a.active && (!a.endsAt || new Date(a.endsAt).getTime() > now);

  return (
    <section className="ax-panel">
      <Head title="Announcements" right={<span className="v-hint">Shown at the top of every member&apos;s locker</span>} />
      <div className="ax-ann-form">
        <textarea className="v-input" rows={2} maxLength={300} placeholder="e.g. Project Locker will be down for maintenance on 5 Jan, 9–10 pm." value={message} onChange={(e) => setMessage(e.target.value)} />
        <div className="ax-ann-opts">
          <select className="v-input" value={tone} onChange={(e) => setTone(e.target.value as "info" | "warning")} aria-label="Style">
            <option value="info">Information (blue)</option>
            <option value="warning">Important (amber)</option>
          </select>
          <select className="v-input" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Show for">
            <option value="1">Show for 1 day</option>
            <option value="3">Show for 3 days</option>
            <option value="7">Show for 7 days</option>
            <option value="30">Show for 30 days</option>
            <option value="0">Until I end it</option>
          </select>
          <button className="v-btn v-btn-primary" disabled={busy || !message.trim()} onClick={post}>{busy ? "Posting…" : "Post"}</button>
        </div>
        <span className="v-hint">{message.length}/300</span>
      </div>
      {rows === null ? <p className="v-hint">Loading…</p> : rows.length === 0 ? <p className="v-hint" style={{ marginTop: 12 }}>No announcements yet.</p> : (
        <div style={{ marginTop: 12 }}>
          {rows.slice(0, 8).map((a) => (
            <div key={a.id} className="ax-row" style={{ alignItems: "flex-start" }}>
              <span className={`ax-ann-dot is-${a.tone}`} aria-hidden />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, lineHeight: 1.5 }}>{a.message}</div>
                <div className="ax-sub">
                  {live(a) ? <b style={{ color: "var(--v-live)" }}>Showing</b> : "Ended"} · posted {ago(a.createdAt)} by {a.createdBy}
                  {live(a) && a.endsAt && <> · ends {new Date(a.endsAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</>}
                </div>
              </div>
              {live(a) && <button className="v-btn v-btn-sm v-btn-quiet" onClick={() => end(a.id)}>End now</button>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/* ── 4–6. Storage, sharing & access, growth ── */

type Week = { start: string; count: number };
type Overview = {
  storage: { totalBytes: number; files: number; quota: number; nearQuota: number };
  sharing: { activeLinks: number; closedLinks: number; opens30d: number; requests: { pending: number; accepted: number; rejected: number }; publicProfiles: number; privateProfiles: number };
  growth: { members: Week[]; projects: Week[] };
};

/** One series of weekly bars: thin rounded bars, hover shows the week and count. */
function WeeklyBars({ label, weeks }: { label: string; weeks: Week[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...weeks.map((w) => w.count));
  const total = weeks.reduce((n, w) => n + w.count, 0);
  const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const h = hover === null ? null : weeks[hover];
  return (
    <figure className="ax-bars" aria-label={`${label}: ${total} in the last 12 weeks`}>
      <figcaption>
        <span className="ax-bars-total">{total}</span>
        <span className="v-mono">{label} · 12 weeks</span>
      </figcaption>
      <div className="ax-bars-plot" onMouseLeave={() => setHover(null)}>
        <span className="ax-bars-max v-mono">{max}</span>
        {weeks.map((w, i) => (
          <button
            key={w.start}
            type="button"
            className={`ax-bar${hover === i ? " is-on" : ""}`}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            aria-label={`Week of ${fmt(w.start)}: ${w.count}`}
          >
            <i style={{ height: w.count ? `${Math.max(6, (w.count / max) * 100)}%` : 0 }} />
          </button>
        ))}
        {h && <span className="ax-bars-tip" style={{ left: `${((hover! + 0.5) / weeks.length) * 100}%` }}>Week of {fmt(h.start)}: <b>{h.count}</b></span>}
      </div>
      <div className="ax-bars-axis v-mono"><span>{fmt(weeks[0].start)}</span><span>this week</span></div>
    </figure>
  );
}

export function OverviewPanels({ pin }: { pin?: string }) {
  const [o, setO] = useState<Overview | null>(null);
  useEffect(() => {
    adminFetch("/api/admin/overview", pin).then((r) => (r.ok ? r.json() : null)).then(setO).catch(() => {});
  }, [pin]);
  if (!o) return <section className="ax-panel"><p className="v-hint">Loading overview…</p></section>;
  const { storage: s, sharing: sh } = o;
  const used = Math.min(100, (s.totalBytes / Math.max(1, s.quota)) * 100);

  return (
    <>
      <div className="ax-two">
        <section className="ax-panel">
          <Head title="Storage" />
          <div className="ax-kpis">
            <div><b>{mb(s.totalBytes)}</b><span>used by everyone</span></div>
            <div><b>{s.files}</b><span>uploaded files</span></div>
            <div><b className={s.nearQuota ? "is-warn" : undefined}>{s.nearQuota}</b><span>members over 80% of {mb(s.quota)}</span></div>
          </div>
          <p className="v-hint" style={{ marginTop: 12 }}>Each member can store up to {mb(s.quota)}. The Members list below shows each person&apos;s use ({used < 1 ? "everyone is well under it" : "see who is close"}).</p>
        </section>
        <section className="ax-panel">
          <Head title="Sharing & access" />
          <div className="ax-kpis">
            <div><b>{sh.activeLinks}</b><span>active share links</span></div>
            <div><b>{sh.opens30d}</b><span>link visits · 30 days</span></div>
            <div><b>{sh.publicProfiles}<small> / {sh.publicProfiles + sh.privateProfiles}</small></b><span>public profiles</span></div>
          </div>
          <div className="ax-req">
            <span>Access requests</span>
            <span><b>{sh.requests.pending}</b> waiting</span>
            <span><b>{sh.requests.accepted}</b> allowed</span>
            <span><b>{sh.requests.rejected}</b> rejected</span>
            {sh.closedLinks > 0 && <span><b>{sh.closedLinks}</b> closed links</span>}
          </div>
        </section>
      </div>
      <section className="ax-panel">
        <Head title="Growth" />
        <div className="ax-two">
          <WeeklyBars label="new members" weeks={o.growth.members} />
          <WeeklyBars label="new projects" weeks={o.growth.projects} />
        </div>
      </section>
    </>
  );
}

/* ── 1–3. Members ── */

type Member = {
  id: string; name: string; email: string; username: string | null; avatarUrl: string | null; isPublic: boolean; isAdmin: boolean;
  createdAt: string; lastLoginAt: string | null; locked: boolean; lockedUntil: string | null; failedLogins: number;
  projects: number; achievements: number; activeLinks: number; storageBytes: number;
};
type Sort = "newest" | "login" | "storage" | "name";

export function MembersPanel({ pin, onChange }: { pin?: string; onChange: () => void }) {
  const [data, setData] = useState<{ quota: number; members: Member[] } | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [note, setNote] = useState<{ id: string; text: string; bad?: boolean } | null>(null);

  const load = useCallback(() => {
    adminFetch("/api/admin/members", pin).then((r) => (r.ok ? r.json() : null)).then(setData).catch(() => {});
  }, [pin]);
  useEffect(load, [load]);

  const list = useMemo(() => {
    if (!data) return [];
    const s = q.trim().toLowerCase();
    const rows = data.members.filter((m) => !s || [m.name, m.email, m.username ?? ""].some((v) => v.toLowerCase().includes(s)));
    const by: Record<Sort, (a: Member, b: Member) => number> = {
      newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
      login: (a, b) => (b.lastLoginAt ?? "").localeCompare(a.lastLoginAt ?? ""),
      storage: (a, b) => b.storageBytes - a.storageBytes,
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return [...rows].sort(by[sort]);
  }, [data, q, sort]);

  async function act(m: Member, action: "unlock" | "signout" | "reset") {
    setBusy(`${m.id}:${action}`);
    setNote(null);
    try {
      const r = await adminFetch(`/api/admin/members/${m.id}`, pin, { method: "POST", body: JSON.stringify({ action }) });
      const done = { unlock: "Account unlocked.", signout: "Signed out of every device.", reset: `Reset link emailed to ${m.email}.` }[action];
      setNote({ id: m.id, text: r.ok ? done : r.status === 503 ? "The email couldn't be sent. Check the email settings." : "That didn't work. Try again.", bad: !r.ok });
      if (r.ok) { load(); onChange(); }
    } finally { setBusy(null); }
  }

  async function remove(m: Member) {
    setBusy(`${m.id}:delete`);
    try {
      const r = await adminFetch(`/api/admin/members/${m.id}`, pin, { method: "DELETE" });
      if (r.ok) { setConfirm(null); load(); onChange(); }
      else setNote({ id: m.id, text: "Couldn't delete this member.", bad: true });
    } finally { setBusy(null); }
  }

  return (
    <section className="ax-panel">
      <Head title="Members" right={data && <span className="v-mono" style={{ color: "var(--v-faint)" }}>{pad(data.members.length)} accounts</span>} />
      <div className="ax-tools">
        <label className="v-search" style={{ flex: 1, minWidth: 200 }}>
          <ISearch />
          <input className="v-input" placeholder="Search name, email or @username…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search members" />
        </label>
        <select className="v-input" style={{ width: "auto" }} value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort members">
          <option value="newest">Newest first</option>
          <option value="login">Last signed in</option>
          <option value="storage">Most storage</option>
          <option value="name">Name A–Z</option>
        </select>
      </div>

      {!data ? <p className="v-hint">Loading…</p> : list.length === 0 ? <p className="v-hint">No one matches.</p> : list.map((m) => {
        const pct = Math.min(100, (m.storageBytes / data.quota) * 100);
        return (
          <div key={m.id} className="ax-member">
            <div className="ax-av" style={{ width: 40, height: 40, borderRadius: 12 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {m.avatarUrl ? <img src={m.avatarUrl} alt="" /> : monogram(m.name || m.email)}
            </div>
            <div className="ax-member-main">
              <div className="ax-member-top">
                <span className="ax-name">{m.name}</span>
                {m.username ? <a className="ax-tag" href={`/u/${m.username}`} target="_blank" rel="noreferrer">@{m.username}</a> : <span className="ax-tag is-dim">no profile yet</span>}
                {m.username && <span className={`ax-tag ${m.isPublic ? "is-pub" : ""}`}>{m.isPublic ? "Public" : "Private"}</span>}
                {m.isAdmin && <span className="ax-tag is-admin">Admin</span>}
                {m.locked && <span className="ax-tag is-locked">Locked</span>}
              </div>
              <div className="ax-sub" style={{ marginTop: 3 }}>{m.email}</div>
              <div className="ax-member-facts">
                <span>Joined {ago(m.createdAt)}</span>
                <span title="Sign-ins are recorded from 30 Dec 2026">Last sign-in {m.lastLoginAt ? ago(m.lastLoginAt) : "not recorded yet"}</span>
                <span>{m.projects} project{m.projects !== 1 ? "s" : ""}</span>
                <span>{m.achievements} award{m.achievements !== 1 ? "s" : ""}</span>
                <span>{m.activeLinks} share link{m.activeLinks !== 1 ? "s" : ""}</span>
              </div>
              <div className="ax-store" title={`${mb(m.storageBytes)} of ${mb(data.quota)}`}>
                <span className="ax-store-bar"><i className={pct >= 80 ? "is-warn" : undefined} style={{ width: `${Math.max(pct, m.storageBytes ? 1 : 0)}%` }} /></span>
                <span className="v-mono">{mb(m.storageBytes)} / {mb(data.quota)}</span>
              </div>

              {confirm === m.id ? (
                <div className="ax-confirm">
                  <p>
                    Delete <b>{m.name}</b> for good? This removes the sign-in account, {m.projects} project{m.projects !== 1 ? "s" : ""}, {m.achievements} award{m.achievements !== 1 ? "s" : ""} with their files ({mb(m.storageBytes)}), share links and access requests. It can&apos;t be undone.
                  </p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button className="v-btn v-btn-sm v-btn-danger" disabled={!!busy} onClick={() => remove(m)}>{busy === `${m.id}:delete` ? "Deleting…" : "Yes, delete everything"}</button>
                    <button className="v-btn v-btn-sm v-btn-quiet" onClick={() => setConfirm(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="ax-actions">
                  {m.locked && <button className="v-btn v-btn-sm" disabled={!!busy} onClick={() => act(m, "unlock")}>Unlock</button>}
                  <button className="v-btn v-btn-sm" disabled={!!busy} onClick={() => act(m, "signout")} title="Ends every session; they must sign in again">{busy === `${m.id}:signout` ? "Signing out…" : "Sign out all devices"}</button>
                  <button className="v-btn v-btn-sm" disabled={!!busy} onClick={() => act(m, "reset")}>{busy === `${m.id}:reset` ? "Sending…" : "Send reset link"}</button>
                  {!m.isAdmin && <button className="v-icon-btn is-danger" onClick={() => { setConfirm(m.id); setNote(null); }} aria-label={`Delete ${m.name}`} title="Delete member"><ITrash /></button>}
                </div>
              )}
              {note?.id === m.id && <p className={note.bad ? "v-error" : "ax-ok"}>{note.text}</p>}
            </div>
          </div>
        );
      })}
    </section>
  );
}

/* ── 7. Admin log ── */

type Action = { id: string; actor: string; action: string; target: string | null; detail: Record<string, unknown> | null; createdAt: string };

const ACTION_TEXT: Record<string, string> = {
  "member.delete": "deleted the account of",
  "member.unlock": "unlocked",
  "member.signout": "signed out every device of",
  "member.reset": "sent a password reset link to",
  "announcement.post": "posted an announcement",
  "announcement.end": "ended an announcement",
  "maintenance.run": "ran the weekly check",
};

export function AdminLogPanel({ pin, version }: { pin?: string; version: number }) {
  const [rows, setRows] = useState<Action[] | null>(null);
  useEffect(() => {
    adminFetch("/api/admin/log", pin).then((r) => (r.ok ? r.json() : [])).then(setRows).catch(() => setRows([]));
  }, [pin, version]);
  return (
    <section className="ax-panel">
      <Head title="Admin log" right={<span className="v-hint">Every admin action, newest first</span>} />
      {rows === null ? <p className="v-hint">Loading…</p> : rows.length === 0 ? <p className="v-hint">Nothing yet. Actions on members and announcements will appear here.</p> : rows.slice(0, 30).map((a) => (
        <div key={a.id} className="ax-row" style={{ alignItems: "flex-start" }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: 13, lineHeight: 1.5, color: "var(--v-muted)" }}>
            <b style={{ color: "var(--v-text)", fontWeight: 500 }}>{a.actor}</b> {ACTION_TEXT[a.action] ?? a.action}{a.target && <> <b style={{ color: "var(--v-text)", fontWeight: 500 }}>{a.target}</b></>}
            {a.action === "member.delete" && a.detail && (
              <span> ({String(a.detail.projects ?? 0)} projects, {String(a.detail.achievements ?? 0)} awards, {String(a.detail.blobs ?? 0)} files)</span>
            )}
            {a.action.startsWith("announcement") && typeof a.detail?.message === "string" && <span>: “{a.detail.message}”</span>}
          </div>
          <span className="ax-sub" style={{ flexShrink: 0, marginTop: 0 }}>{ago(a.createdAt)}</span>
        </div>
      ))}
    </section>
  );
}
