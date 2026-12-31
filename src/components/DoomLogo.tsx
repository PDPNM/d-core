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
        aria-label="Drevia logo"
      >
        <defs>
          <linearGradient id={`doomMetalV-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={hi} />
            <stop offset="55%" stopColor={mid} />
            <stop offset="100%" stopColor={lo} />
          </linearGradient>
          <linearGradient id={`doomMetalR-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={mid} />
            <stop offset="100%" stopColor={lo} />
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

        <g
          className={thinking ? "doom-d-outer" : ""}
          style={{ transformOrigin: "256px 305px", transformBox: "view-box" }}
        >
          <path
            d="M 114 202 H 184 V 222 H 134 V 366 H 168 V 386 H 114 Z"
            fill={`url(#doomMetalV-${uid})`}
          />
          <polygon points="212,202 300,202 281,222 231,222" fill={`url(#doomMetalV-${uid})`} />
          <polygon points="203,366 309,366 301,386 203,386" fill={`url(#doomMetalR-${uid})`} />
          <path
            d="M 350 212 C 388 232, 406 264, 406 299 C 406 335, 386 368, 349 385 L 354 360 C 375 345, 385 324, 385 299 C 385 273, 370 247, 338 229 Z"
            fill={`url(#doomMetalR-${uid})`}
          />
        </g>

        <g
          className={thinking ? "doom-d-inner" : ""}
          style={{ transformOrigin: "256px 305px", transformBox: "view-box" }}
        >
          <path
            d="M 171 236 L 191 247 V 414 H 262 C 298 414, 322 390, 322 346 V 240 H 342 V 346 C 342 402, 309 434, 262 434 H 171 Z"
            fill={`url(#doomMetalV-${uid})`}
          />
        </g>

        <g
          className={thinking ? "doom-hood-float" : ""}
          style={{ transformOrigin: "256px 176px", transformBox: "view-box" }}
        >
          <path
            d="M 256 86 C 226 101, 207 116, 197 138 L 169 204 L 241 271 L 253 257 L 195 202 L 215 159 C 224 143, 239 133, 256 126 Z"
            fill={hi}
          />
          <path
            d="M 256 86 C 286 101, 305 116, 315 138 L 343 204 L 271 271 L 259 257 L 317 202 L 297 159 C 288 143, 273 133, 256 126 Z"
            fill={mid}
          />
        </g>

        <g
          className={thinking ? "doom-core-pulse" : ""}
          style={{ transformOrigin: "256px 305px", transformBox: "view-box" }}
        >
          <polygon points="256,274 256,336 226,305" fill={gemLeft} />
          <polygon points="256,274 286,305 256,336" fill={gemRight} />
        </g>
      </svg>
    </div>
  );
}

export default DoomLogo;
