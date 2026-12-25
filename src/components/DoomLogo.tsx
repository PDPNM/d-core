"use client";

import React, { useId } from "react";
import type { CoreAccent, ThemeMode } from "@/lib/types";

const ACCENT_GEM: Record<CoreAccent, { left: string; right: string; lightLeft: string; lightRight: string }> = {
  emerald: { left: "#27BE8B", right: "#0D835C", lightLeft: "#229D72", lightRight: "#126648" },
  crimson: { left: "#FB7185", right: "#BE123C", lightLeft: "#E11D48", lightRight: "#9F1239" },
  cobalt: { left: "#38BDF8", right: "#0284C7", lightLeft: "#0EA5E9", lightRight: "#0369A1" },
};

export function DoomLogo({
  size = 28,
  thinking = false,
  theme = "dark",
  accent = "emerald",
  className = "",
}: {
  size?: number;
  thinking?: boolean;
  theme?: ThemeMode;
  accent?: CoreAccent;
  className?: string;
}) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, "");
  const isLight = theme === "light";

  const bg = isLight ? "#F2F0E9" : "#121715";
  const border = isLight ? "#DAD6CC" : "#27312D";
  const hi = isLight ? "#3B3B39" : "#D7D9DB";
  const mid = isLight ? "#252523" : "#AEB2B5";
  const lo = isLight ? "#181817" : "#868A8E";
  const gem = ACCENT_GEM[accent] || ACCENT_GEM.emerald;
  const emLeft = isLight ? gem.lightLeft : gem.left;
  const emRight = isLight ? gem.lightRight : gem.right;

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-xl ${
        thinking ? "doom-thinking-ring" : ""
      } ${className}`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 512 512"
        width={size}
        height={size}
        aria-label="DOOM Cipher Logo"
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

        <rect width="512" height="512" rx="112" fill={bg} />
        <rect
          x="16"
          y="16"
          width="480"
          height="480"
          rx="98"
          fill="none"
          stroke={thinking ? emLeft : border}
          strokeWidth="6"
          className={thinking ? "doom-border-glow" : ""}
        />

        {/* First D Assembly (Outer Horizontal D) */}
        <g
          className={thinking ? "doom-d-outer" : ""}
          style={{ transformOrigin: "256px 305px", transformBox: "view-box" }}
        >
          <path
            d="M 114 202 H 184 V 222 H 134 V 366 H 168 V 386 H 114 Z"
            fill={`url(#doomMetalV-${uid})`}
          />
          <polygon
            points="212,202 300,202 281,222 231,222"
            fill={`url(#doomMetalV-${uid})`}
          />
          <polygon
            points="203,366 309,366 301,386 203,386"
            fill={`url(#doomMetalR-${uid})`}
          />
          <path
            d="M 350 212 C 388 232, 406 264, 406 299 C 406 335, 386 368, 349 385 L 354 360 C 375 345, 385 324, 385 299 C 385 273, 370 247, 338 229 Z"
            fill={`url(#doomMetalR-${uid})`}
          />
        </g>

        {/* Second D Assembly (Interlocking Vertical D / U Monogram Loop) */}
        <g
          className={thinking ? "doom-d-inner" : ""}
          style={{ transformOrigin: "256px 305px", transformBox: "view-box" }}
        >
          <path
            d="M 171 236 L 191 247 V 414 H 262 C 298 414, 322 390, 322 346 V 240 H 342 V 346 C 342 402, 309 434, 262 434 H 171 Z"
            fill={`url(#doomMetalV-${uid})`}
          />
        </g>

        {/* Top Hooded Cloak Arch */}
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

        {/* Central Faceted Core Diamond */}
        <g
          className={thinking ? "doom-core-pulse" : ""}
          style={{ transformOrigin: "256px 305px", transformBox: "view-box" }}
        >
          <polygon points="256,274 256,336 226,305" fill={emLeft} />
          <polygon points="256,274 286,305 256,336" fill={emRight} />
        </g>
      </svg>
    </div>
  );
}

export default DoomLogo;
