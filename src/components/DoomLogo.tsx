"use client";

import React, { useId } from "react";
import type { ThemeMode } from "@/lib/types";

export function DoomLogo({
  size = 28,
  bare = false,
  thinking = false,
  theme = "dark",
  className = "",
}: {
  size?: number | string;
  /** Draws the emblem alone, without its rounded tile. */
  bare?: boolean;
  thinking?: boolean;
  theme?: ThemeMode;
  className?: string;
}) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, "");
  const isLight = theme === "light";

  const bg = isLight ? "#EAF1FF" : "#070C18";
  const border = isLight ? "#BDD4FF" : "#1E3054";
  const hi = isLight ? "#1E2F4D" : "#E8F1FF";
  const mid = isLight ? "#36507A" : "#B0C4E8";
  const lo = isLight ? "#16243D" : "#7B93BC";
  const gemLeft = isLight ? "#2563EB" : "#38BDF8";
  const gemRight = isLight ? "#1D4ED8" : "#2563EB";

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-xl ${
        thinking && !bare ? "doom-thinking-ring" : ""
      } ${className}`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={bare ? "76 76 360 368" : "0 0 512 512"}
        width={size}
        height={size}
        role="img"
        aria-label="Leander logo"
      >
        <defs>
          <linearGradient id={`doomMetalV-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={hi} />
            <stop offset="55%" stopColor={mid} />
            <stop offset="100%" stopColor={lo} />
          </linearGradient>
          <linearGradient id={`doomLight-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={gemLeft} />
            <stop offset="100%" stopColor={gemRight} />
          </linearGradient>
        </defs>

        {!bare && <rect width="512" height="512" rx="112" fill={bg} />}
        {!bare && <rect
          x="16"
          y="16"
          width="480"
          height="480"
          rx="98"
          fill="none"
          stroke={thinking ? gemLeft : border}
          strokeWidth="6"
          className={thinking ? "doom-border-glow" : ""}
        />}

        {/* An L that holds a light: Leander crossed the sea at night by following a lamp. */}
        <path d="M 124 100 H 196 V 272 C 196 318, 222 344, 268 344 H 400 L 372 416 H 262 C 176 416, 124 364, 124 278 Z" fill={`url(#doomMetalV-${uid})`} />
        <g
          className={thinking ? "doom-core-pulse" : ""}
          style={{ transformOrigin: "314px 206px", transformBox: "view-box" }}
        >
          <circle cx="314" cy="206" r="70" fill={`url(#doomLight-${uid})`} />
        </g>
      </svg>
    </div>
  );
}

export default DoomLogo;
