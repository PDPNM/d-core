"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import { Layers, MessageCircle, MousePointerClick, ShieldCheck, Waypoints } from "lucide-react";
import type { WorkspaceMode } from "@/lib/types";

const NAV_TABS = [
  { id: "home", label: "Chat", Icon: MessageCircle, tip: "Ask anything, attach files and create images." },
  { id: "canvas", label: "Canvas", Icon: Waypoints, tip: "A board of idea cards for each chat." },
  { id: "verify", label: "Verify", Icon: ShieldCheck, tip: "Check a claim against live web sources." },
  { id: "studio", label: "Studio", Icon: Layers, tip: "Build websites, apps and 3D scenes, and see them live." },
  { id: "pilot", label: "Pilot", Icon: MousePointerClick, tip: "Let Leander do steps on your PC or phone." },
] as const satisfies ReadonlyArray<{ id: WorkspaceMode; label: string; Icon: React.ElementType; tip: string }>;

interface Props {
  mode: WorkspaceMode;
  onChange: (mode: WorkspaceMode) => void;
  counts: Partial<Record<WorkspaceMode, number>>;
  /** "side" is the desktop sidebar, "bottom" the phone tab bar. */
  placement: "side" | "bottom";
  collapsed?: boolean;
}

export default function NavTabs({ mode, onChange, counts, placement, collapsed = false }: Props) {
  const navRef = useRef<HTMLElement | null>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const side = placement === "side";

  // Keep the sliding indicator under the active tab, also when labels or the window change size.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const tab = nav.querySelector<HTMLElement>(`[data-tab="${mode}"]`);
      if (!tab || !tab.offsetWidth) return;
      const n = { x: tab.offsetLeft, y: tab.offsetTop, w: tab.offsetWidth, h: tab.offsetHeight };
      setBox((b) => (b && b.x === n.x && b.y === n.y && b.w === n.w && b.h === n.h ? b : n));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [mode, collapsed]);

  return (
    <nav
      ref={navRef}
      aria-label="Workspaces"
      className={
        side
          ? "relative flex flex-col gap-0.5"
          : "md:hidden relative z-30 shrink-0 grid grid-cols-5 px-2 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] bg-[var(--bg-side)] border-t border-[var(--border-glass)]"
      }
    >
      {box && (
        <span
          aria-hidden="true"
          className="nav-slider absolute left-0 top-0 rounded-[10px] bg-[var(--accent-soft)]"
          style={{ width: box.w, height: box.h, transform: `translate(${box.x}px, ${box.y}px)` }}
        />
      )}
      {NAV_TABS.map(({ id, label, Icon, tip }) => {
        const active = mode === id;
        const count = counts[id] || 0;
        return (
          <div key={id} data-tab={id} className={side ? "doom-tip-wrap doom-tip-right" : "min-w-0"}>
            <button
              type="button"
              onClick={() => onChange(id)}
              aria-label={count ? `${label}, ${count}` : label}
              aria-current={active ? "page" : undefined}
              className={`doom-btn w-full rounded-[10px] font-medium ${
                side
                  ? `flex items-center gap-3 h-10 text-sm ${collapsed ? "justify-center" : "px-3"}`
                  : "flex flex-col items-center gap-0.5 py-1.5 text-xs"
              } ${active ? "text-[var(--accent)]" : "text-[var(--text-muted)] hover:text-[var(--text-main)]"}`}
            >
              <Icon className={side ? "w-[18px] h-[18px] shrink-0" : "w-5 h-5"} strokeWidth={active ? 2.2 : 1.8} />
              {!(side && collapsed) && <span>{label}</span>}
              {side && !collapsed && count > 0 && <span className="ml-auto text-xs tabular-nums opacity-80">{count}</span>}
            </button>
            {side && (
              <div className="doom-tip-box">
                <div className="text-sm font-semibold">{label}</div>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">{tip}</p>
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
