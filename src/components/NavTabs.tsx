"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import type { WorkspaceMode } from "@/lib/types";

const NAV_TABS: Array<{ id: WorkspaceMode; label: string; tip: string }> = [
  { id: "home", label: "Home", tip: "Chat, attach files or screenshots, and create images." },
  { id: "canvas", label: "Canvas", tip: "A board of idea cards for each chat. Drag, edit and connect them." },
  { id: "verify", label: "Verify", tip: "Check a claim against live web sources and get a confidence score." },
  { id: "studio", label: "Studio", tip: "Build websites, apps, 3D scenes and diagrams, and see them live." },
  { id: "pilot", label: "Pilot", tip: "Let DOOM open apps and do steps on your Windows PC or Android phone." },
];

interface Props {
  mode: WorkspaceMode;
  onChange: (mode: WorkspaceMode) => void;
  counts: Partial<Record<WorkspaceMode, number>>;
}

export default function NavTabs({ mode, onChange, counts }: Props) {
  const navRef = useRef<HTMLElement | null>(null);
  const [slider, setSlider] = useState<{ left: number; width: number } | null>(null);

  // Keep the sliding indicator under the active tab, also when labels or the window change size.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const tab = nav.querySelector<HTMLElement>(`[data-tab="${mode}"]`);
      if (!tab) return;
      const next = { left: tab.offsetLeft, width: tab.offsetWidth };
      setSlider((s) => (s && s.left === next.left && s.width === next.width ? s : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    nav.querySelectorAll("[data-tab]").forEach((tab) => observer.observe(tab));
    return () => observer.disconnect();
  }, [mode]);

  return (
    <nav
      ref={navRef}
      aria-label="Workspaces"
      className="relative grid grid-cols-5 md:flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] w-full md:w-auto md:order-2"
    >
      {slider && (
        <span
          aria-hidden="true"
          className="nav-slider absolute left-0 inset-y-1 rounded-lg bg-[var(--accent)]"
          style={{ width: slider.width, transform: `translateX(${slider.left}px)` }}
        />
      )}
      {NAV_TABS.map((t) => {
        const active = mode === t.id;
        const count = counts[t.id] || 0;
        return (
          <div key={t.id} data-tab={t.id} className="doom-tip-wrap min-w-0 md:shrink-0">
            <button
              type="button"
              onClick={() => onChange(t.id)}
              aria-current={active ? "page" : undefined}
              className={`doom-btn w-full md:w-auto px-1 sm:px-3 py-2 md:py-1.5 rounded-lg text-xs font-medium whitespace-nowrap text-center ${
                active ? "text-[var(--on-accent)]" : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              {t.label}
              {count > 0 && <span className="ml-1 font-mono opacity-80">{count}</span>}
            </button>
            {!active && (
              <div className="doom-tip-box hidden md:block">
                <div className="text-xs font-semibold text-[var(--accent)]">{t.label}</div>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">{t.tip}</p>
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
