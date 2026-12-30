"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { IX } from "./icons";

export interface FilterOption {
  value: string;
  label: string;
  /** Small line under the label, e.g. "EMAS · NEGERI". */
  sub?: string;
  count?: number;
  /** Options with the same group are listed under that heading. */
  group?: string;
  /** Something drawn before the label, e.g. a medal dot. */
  mark?: ReactNode;
}

/**
 * A compact filter button that opens a searchable list. Stays one button wide however many
 * options there are. Empty value means "all"; the ✕ on the button clears the choice.
 */
export default function FilterSelect({ icon, allLabel, value, options, onChange, searchLabel, emptyLabel, clearLabel }: {
  icon: ReactNode;
  allLabel: string;
  value: string;
  options: FilterOption[];
  onChange: (value: string) => void;
  searchLabel: string;
  emptyLabel: string;
  clearLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [place, setPlace] = useState<CSSProperties>({});

  // Keep the panel inside the screen: it opens under the button but slides left if it would
  // run off the right edge (narrow phones), and follows the button on scroll or resize.
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const b = btnRef.current?.getBoundingClientRect();
      if (!b) return;
      const vw = document.documentElement.clientWidth;
      const width = Math.min(360, vw - 24);
      const left = Math.max(12, Math.min(b.left, vw - width - 12));
      setPlace({ position: "fixed", top: b.bottom + 8, left, width });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => { window.removeEventListener("resize", update); window.removeEventListener("scroll", update, true); };
  }, [open]);
  const id = useId();

  const chosen = options.find((o) => o.value === value);
  const total = options.reduce((n, o) => n + (o.count ?? 0), 0);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    // Matches in the name come first, then matches only in the sub line or group
    const list = !s ? options : [
      ...options.filter((o) => o.label.toLowerCase().includes(s)),
      ...options.filter((o) => !o.label.toLowerCase().includes(s) && `${o.sub ?? ""} ${o.group ?? ""}`.toLowerCase().includes(s)),
    ];
    return [{ value: "", label: allLabel, count: total } as FilterOption, ...list];
  }, [q, options, allLabel, total]);

  // Close on a click outside
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (open) { setQ(""); setActive(Math.max(0, [{ value: "" }, ...options].findIndex((o) => o.value === value))); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // While searching, Enter picks the best match rather than "All"
  useEffect(() => { setActive(q.trim() ? 1 : 0); }, [q]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function choose(v: string) {
    onChange(v);
    setOpen(false);
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(shown.length - 1, i + 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    if (e.key === "Enter") { e.preventDefault(); const o = shown[active]; if (o) choose(o.value); }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); }
  }

  let lastGroup: string | undefined;

  return (
    <div className={`fs${open ? " is-open" : ""}${chosen ? " is-set" : ""}`} ref={rootRef}>
      <button
        type="button"
        ref={btnRef}
        className="fs-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); setOpen(true); } }}
      >
        <span className="fs-icon" aria-hidden>{chosen?.mark ?? icon}</span>
        <span className="fs-value">{chosen ? chosen.label : allLabel}</span>
        {!chosen && <svg className="fs-caret" viewBox="0 0 12 12" aria-hidden><path d="m3 4.5 3 3 3-3" /></svg>}
      </button>
      {chosen && (
        <button type="button" className="fs-clear" onClick={() => onChange("")} aria-label={clearLabel} title={clearLabel}><IX /></button>
      )}

      {open && (
        <div className="fs-pop" style={place} onKeyDown={onKey}>
          <div className="fs-search">
            <svg viewBox="0 0 16 16" aria-hidden><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></svg>
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={searchLabel}
              aria-label={searchLabel}
              role="combobox"
              aria-expanded
              aria-controls={`${id}-list`}
              aria-activedescendant={`${id}-o${active}`}
            />
          </div>
          <ul className="fs-list" role="listbox" id={`${id}-list`} ref={listRef}>
            {shown.length === 1 && q && <li className="fs-empty">{emptyLabel}</li>}
            {shown.map((o, i) => {
              const head = !q.trim() && o.value && o.group && o.group !== lastGroup ? o.group : null;
              if (o.value) lastGroup = o.group;
              return [
                head && <li key={`g-${head}-${i}`} className="fs-group" role="presentation">{head}</li>,
                <li
                  key={o.value || "__all"}
                  id={`${id}-o${i}`}
                  data-i={i}
                  role="option"
                  aria-selected={o.value === value}
                  className={`fs-opt${i === active ? " is-active" : ""}${o.value ? "" : " is-all"}`}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o.value)}
                >
                  {o.mark && <span className="fs-mark" aria-hidden>{o.mark}</span>}
                  <span className="fs-opt-main">
                    <span className="fs-opt-label">{o.label}</span>
                    {(o.sub || (q.trim() && o.group)) && <span className="fs-opt-sub">{[q.trim() ? o.group : null, o.sub].filter(Boolean).join(" · ")}</span>}
                  </span>
                  {o.count !== undefined && <span className="fs-count">{o.count}</span>}
                  {o.value === value && <svg className="fs-tick" viewBox="0 0 12 12" aria-hidden><path d="m2.5 6.2 2.3 2.3 4.7-5" /></svg>}
                </li>,
              ];
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
