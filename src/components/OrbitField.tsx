"use client";

import React, { useEffect, useRef, useState } from "react";
import { DoomLogo } from "./DoomLogo";
import { CORE_Y, OPEN_FLATTEN, RINGS, TILT } from "./OrbitalCoreBackdrop";
import { fullLabel, RING_TARGETS, ringOf, whenLabel, type OrbitItem } from "@/lib/orbit";
import type { ThemeMode } from "@/lib/types";

interface Props {
  theme: ThemeMode;
  /** At most six; more would not be readable. */
  items: OrbitItem[];
  now: number;
  selected: string | null;
  onSelect: (id: string) => void;
  onStart: (item: OrbitItem) => void;
  onMove: (item: OrbitItem, due: Date) => void;
}

const LAP_SECONDS = 260;
const SIZES = [20, 16, 13, 11];
/** Dropping closer to the logo than this share of the inner ring starts the task. */
const START_ZONE = 0.62;

type Drop = { kind: "start" } | { kind: "ring"; ring: number } | null;

export default function OrbitField({ theme, items, now, selected, onSelect, onStart, onMove }: Props) {
  const fieldRef = useRef<HTMLDivElement>(null);
  const coreRef = useRef<HTMLDivElement>(null);
  const nodes = useRef(new Map<string, HTMLButtonElement>());
  const [drop, setDrop] = useState<Drop>(null);
  const [heldId, setHeldId] = useState<string | null>(null);
  const live = useRef({ items, now });
  live.current = { items, now };
  const held = useRef<{ id: string; pointer: number; sx: number; sy: number; x: number; y: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);

  /** Everything is measured from the emblem, so planets sit exactly on the rings drawn by the backdrop. */
  const geometry = () => {
    const f = fieldRef.current?.getBoundingClientRect();
    const c = coreRef.current?.getBoundingClientRect();
    return f && c && c.width ? { cx: c.left - f.left + c.width / 2, cy: c.top - f.top + c.height * CORE_Y, size: c.width, left: f.left, top: f.top, height: f.height } : null;
  };

  /** Distance from the logo along the tilted ring shape, in emblem widths. */
  const reach = (clientX: number, clientY: number) => {
    const g = geometry();
    if (!g) return null;
    const dx = clientX - g.left - g.cx;
    const dy = clientY - g.top - g.cy;
    const x = dx * Math.cos(TILT) + dy * Math.sin(TILT);
    const y = (-dx * Math.sin(TILT) + dy * Math.cos(TILT)) / OPEN_FLATTEN;
    return Math.hypot(x, y) / g.size;
  };

  const dropAt = (clientX: number, clientY: number): Drop => {
    const r = reach(clientX, clientY);
    if (r === null) return null;
    if (r < RINGS[0].open * START_ZONE) return { kind: "start" };
    let ring = 0;
    RINGS.forEach((x, i) => { if (Math.abs(x.open - r) < Math.abs(RINGS[ring].open - r)) ring = i; });
    return { kind: "ring", ring };
  };

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const spots = new Map<string, { angle: number; radius: number; dx: number; dy: number }>();
    let raf = 0;
    let last = 0;
    let turn = -0.5;
    let hover = false;
    let g = geometry();
    let frame = 0;

    /** When two names meet, the less urgent one fades out until there is room again. The list still shows it. */
    const clearNames = () => {
      const { items: list, now: at } = live.current;
      const shown: DOMRect[] = [];
      [...list]
        .sort((a, b) => ringOf(a.due, at) - ringOf(b.due, at))
        .forEach((item) => {
          const el = nodes.current.get(item.id);
          const label = el?.querySelector(".orbit-label");
          if (!el || !label) return;
          const range = document.createRange();
          range.selectNodeContents(label);
          const b = range.getBoundingClientRect();
          const gap = el.dataset.quiet ? 10 : 4;
          if (shown.some((o) => b.left < o.right + gap && o.left < b.right + gap && b.top < o.bottom + gap && o.top < b.bottom + gap)) el.dataset.quiet = "true";
          else {
            delete el.dataset.quiet;
            shown.push(b);
          }
        });
    };

    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || t - last < 26) return;
      const dt = Math.min(0.06, last ? (t - last) / 1000 : 0.03);
      last = t;
      if (frame++ % 6 === 0) g = geometry();
      if (!g) return;
      if (!still && !hover && !held.current) turn += (dt * Math.PI * 2) / LAP_SECONDS;
      const ease = still ? 1 : 1 - Math.exp(-dt * 5);
      const { items: list, now: at } = live.current;
      list.forEach((item, i) => {
        const el = nodes.current.get(item.id);
        if (!el || !g) return;
        const wantAngle = (i / list.length) * Math.PI * 2;
        const wantRadius = RINGS[ringOf(item.due, at)].open;
        // New planets fly out from the logo.
        const s = spots.get(item.id) || { angle: wantAngle - 0.6, radius: still ? wantRadius : 0.3, dx: 0, dy: 0 };
        spots.set(item.id, s);
        s.angle += Math.atan2(Math.sin(wantAngle - s.angle), Math.cos(wantAngle - s.angle)) * ease;
        s.radius += (wantRadius - s.radius) * ease;
        const h = held.current?.id === item.id && held.current.moved ? held.current : null;
        const a = s.angle + turn;
        const rx = Math.cos(a) * s.radius * g.size;
        const ry = Math.sin(a) * s.radius * g.size * OPEN_FLATTEN;
        const x = g.cx + rx * Math.cos(TILT) - ry * Math.sin(TILT);
        const y = g.cy + rx * Math.sin(TILT) + ry * Math.cos(TILT);
        if (h) {
          s.dx = h.x - g.left - x;
          s.dy = h.y - g.top - y;
        } else {
          s.dx *= 1 - ease;
          s.dy *= 1 - ease;
        }
        el.style.transform = `translate(${(x + s.dx).toFixed(1)}px, ${(y + s.dy).toFixed(1)}px)`;
        el.style.zIndex = h ? "30" : Math.sin(a) > 0 ? "20" : "5";
        el.style.visibility = "visible";
        // Names point away from the logo, unless that would run into the text below.
        // The margins stop them flickering at the crossing point.
        const lean = el.dataset.up ? 12 : -12;
        const above = y + s.dy < g.cy + lean || y + s.dy + 44 > g.height - lean / 6;
        if (above) el.dataset.up = "true";
        else delete el.dataset.up;
      });
      if (frame % 6 === 0) clearNames();
      for (const id of spots.keys()) if (!nodes.current.has(id)) spots.delete(id);
    };
    raf = requestAnimationFrame(tick);

    // Hold still while someone is reading or aiming.
    const field = fieldRef.current;
    const stop = new AbortController();
    const on = { signal: stop.signal };
    const enter = (e: PointerEvent) => { if (e.pointerType === "mouse") hover = true; };
    const leave = () => { hover = false; };
    field?.addEventListener("pointerenter", enter, on);
    field?.addEventListener("pointerleave", leave, on);
    field?.addEventListener("focusin", (e) => { if ((e.target as Element).matches(":focus-visible")) hover = true; }, on);
    field?.addEventListener("focusout", leave, on);
    return () => {
      cancelAnimationFrame(raf);
      stop.abort();
    };
  }, []);

  const down = (e: React.PointerEvent<HTMLButtonElement>, id: string) => {
    if (e.button !== 0 || held.current) return;
    justDragged.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    held.current = { id, pointer: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, moved: false };
  };
  const drag = (e: React.PointerEvent) => {
    const h = held.current;
    if (!h || h.pointer !== e.pointerId) return;
    h.x = e.clientX;
    h.y = e.clientY;
    if (!h.moved && Math.hypot(h.x - h.sx, h.y - h.sy) < 7) return;
    if (!h.moved) setHeldId(h.id);
    h.moved = true;
    const next = dropAt(h.x, h.y);
    setDrop((d) => (JSON.stringify(d) === JSON.stringify(next) ? d : next));
  };
  const release = (e: React.PointerEvent) => {
    const h = held.current;
    if (!h || h.pointer !== e.pointerId) return;
    held.current = null;
    setHeldId(null);
    setDrop(null);
    if (!h.moved) return;
    justDragged.current = true;
    window.setTimeout(() => { justDragged.current = false; }, 0);
    const item = items.find((i) => i.id === h.id);
    const target = e.type === "pointerup" ? dropAt(e.clientX, e.clientY) : null;
    if (!item || !target) return;
    if (target.kind === "start") onStart(item);
    else if (target.ring !== ringOf(item.due, Date.now())) onMove(item, RING_TARGETS[target.ring].due(new Date()));
  };

  const heldItem = items.find((i) => i.id === heldId);
  const sameRing = drop?.kind === "ring" && heldItem && drop.ring === ringOf(heldItem.due, now);
  const hint = !heldItem ? "" : !drop ? "" : drop.kind === "start" ? "Start now" : sameRing ? whenLabel(heldItem.due, now) : RING_TARGETS[drop.ring].label;

  return (
    <div ref={fieldRef} className="orbit-field relative select-none w-full h-[222px] sm:h-[300px] lg:w-[360px] lg:h-[380px] xl:w-[520px] xl:h-[440px]">
      <div
        ref={coreRef}
        data-orbit-core
        data-orbit-open
        className={`hero-core absolute z-10 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[66px] h-[66px] sm:w-[100px] sm:h-[100px] lg:w-[82px] lg:h-[82px] xl:w-[116px] xl:h-[116px] ${drop?.kind === "start" ? "orbit-ready" : ""}`}
      >
        <DoomLogo size="100%" bare interactive thinking={drop?.kind === "start"} theme={theme} />
      </div>

      {drop?.kind === "ring" && (
        <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" aria-hidden="true">
          {(() => {
            const g = geometry();
            if (!g) return null;
            const rx = RINGS[drop.ring].open * g.size;
            return <ellipse cx={g.cx} cy={g.cy} rx={rx} ry={rx * OPEN_FLATTEN} transform={`rotate(${(TILT * 180) / Math.PI} ${g.cx} ${g.cy})`} fill="none" stroke="var(--accent)" strokeWidth="2.5" />;
          })()}
        </svg>
      )}

      {items.map((item) => {
        const ring = ringOf(item.due, now);
        const late = Boolean(item.due) && Date.parse(item.due!) <= now;
        const isHeld = heldId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            ref={(el) => { if (el) nodes.current.set(item.id, el); else nodes.current.delete(item.id); }}
            onPointerDown={(e) => down(e, item.id)}
            onPointerMove={drag}
            onPointerUp={release}
            onPointerCancel={release}
            onClick={() => { if (!justDragged.current) onSelect(item.id); justDragged.current = false; }}
            aria-label={`${item.title}, ${fullLabel(item, now)}`}
            className={`orbit-planet ${late ? "is-late" : ""} ${selected === item.id ? "is-selected" : ""} ${isHeld ? "is-held" : ""}`}
            style={{ visibility: "hidden", "--dot": `${SIZES[ring]}px` } as React.CSSProperties}
          >
            <span className={`orbit-dot ${item.thread_id ? "is-chat" : ""}`} style={{ width: SIZES[ring], height: SIZES[ring] }} />
            <span className="orbit-label">{isHeld && hint ? hint : item.title}</span>
          </button>
        );
      })}
    </div>
  );
}
