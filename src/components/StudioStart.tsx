"use client";

import React, { useState } from "react";
import { ArrowUp } from "lucide-react";

const line = { fill: "none", stroke: "var(--accent)", strokeWidth: 1.5, strokeLinejoin: "round" as const };

const IDEAS = [
  {
    label: "A 3D crystal you can spin",
    prompt: "Build a 3D Cobalt Blue orbital crystal core in Three.js with OrbitControls and speed slider",
    art: (
      <g {...line}>
        <path d="M80 14 116 48 80 106 44 48Z" fill="var(--accent-soft)" />
        <path d="M44 48 70 56 80 14 92 56 116 48M70 56 92 56 80 106Z" />
        <ellipse cx="80" cy="60" rx="66" ry="17" transform="rotate(-12 80 60)" opacity=".5" />
      </g>
    ),
  },
  {
    label: "A monthly budget calculator",
    prompt: "Build an interactive monthly budget & savings calculator in React",
    art: (
      <g {...line}>
        <path d="M22 98h116" opacity=".5" />
        <rect x="32" y="62" width="16" height="36" rx="2" fill="var(--accent-soft)" />
        <rect x="58" y="44" width="16" height="54" rx="2" fill="var(--accent-soft)" />
        <rect x="84" y="54" width="16" height="44" rx="2" fill="var(--accent-soft)" />
        <rect x="110" y="24" width="16" height="74" rx="2" fill="var(--accent-fill)" stroke="none" />
      </g>
    ),
  },
  {
    label: "An animated diagram",
    prompt: "Create an animated SVG system architecture diagram for an AI OS",
    art: (
      <g {...line}>
        <path d="M52 60h22M106 52l16-20M106 68l16 20" strokeDasharray="4 4" />
        <rect x="16" y="46" width="36" height="28" rx="6" fill="var(--accent-soft)" />
        <circle cx="90" cy="60" r="16" fill="var(--accent-fill)" stroke="none" />
        <rect x="118" y="12" width="30" height="24" rx="6" fill="var(--accent-soft)" />
        <rect x="118" y="84" width="30" height="24" rx="6" fill="var(--accent-soft)" />
      </g>
    ),
  },
];

export default function StudioStart({ busy, onBuild }: { busy: boolean; onBuild: (prompt: string) => void }) {
  const [idea, setIdea] = useState("");
  return (
    <div className="flex-1 overflow-y-auto px-4 sm:px-8">
      <div className="max-w-3xl mx-auto py-8 md:py-16">
        <h1 className="page-title">What should we build?</h1>
        <p className="page-lead">Describe a website, app, 3D scene or diagram. It opens here, ready to use. If something breaks, Leander can fix it.</p>
        <form
          className="mt-6 flex items-center gap-2 field rounded-2xl p-2 pl-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (idea.trim() && !busy) onBuild(idea.trim());
          }}
        >
          <input value={idea} onChange={(e) => setIdea(e.target.value)} aria-label="What to build" placeholder="A quiz app for my economics chapter" className="flex-1 min-w-0 h-10 bg-transparent text-base focus:outline-none" />
          <button type="submit" disabled={!idea.trim() || busy} title="Build" className="doom-btn w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-xl bg-[var(--accent-fill)] text-[var(--on-accent)] disabled:opacity-40">
            <ArrowUp className="w-5 h-5" />
          </button>
        </form>
        <h2 className="mt-10 text-sm font-medium text-[var(--text-muted)]">Or start from one of these</h2>
        <ul className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {IDEAS.map(({ label, prompt, art }) => (
            <li key={label}>
              <button type="button" disabled={busy} onClick={() => onBuild(prompt)} className="doom-btn w-full h-full flex sm:flex-col items-center sm:items-stretch gap-4 sm:gap-0 text-left rounded-2xl bg-[var(--bg-glass)] hover:bg-[var(--bg-elevated)] p-3 sm:p-4 disabled:opacity-40">
                <svg viewBox="0 0 160 120" aria-hidden="true" className="w-24 sm:w-full shrink-0">{art}</svg>
                <span className="sm:mt-3 text-base font-medium leading-snug">{label}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
