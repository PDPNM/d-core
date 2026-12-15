"use client";

import React, { useId } from "react";

export function VirusLogo({
  size = 28,
  animated = false,
  className = "",
}: {
  size?: number;
  animated?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const mainGrad = `vgMain_${uid}`;
  const bgGrad = `vgBg_${uid}`;
  const topClip = `vTop_${uid}`;
  const midClip = `vMid_${uid}`;
  const botClip = `vBot_${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      className={`${animated ? "virus-logo-animated" : ""} ${className}`}
      aria-label="V.I.R.U.S. Logo"
    >
      <defs>
        <linearGradient id={mainGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="48%" stopColor="#7C3AED" />
          <stop offset="100%" stopColor="#EC4899" />
        </linearGradient>
        <linearGradient id={bgGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0E0B1A" />
          <stop offset="100%" stopColor="#17112B" />
        </linearGradient>
        <clipPath id={topClip}>
          <rect x="0" y="90" width="512" height="106" />
        </clipPath>
        <clipPath id={midClip}>
          <rect x="0" y="196" width="512" height="92" />
        </clipPath>
        <clipPath id={botClip}>
          <rect x="0" y="288" width="512" height="135" />
        </clipPath>
      </defs>

      <rect width="512" height="512" rx="116" fill={`url(#${bgGrad})`} />
      <rect
        x="16"
        y="16"
        width="480"
        height="480"
        rx="102"
        fill="none"
        stroke={`url(#${mainGrad})`}
        strokeWidth="7"
        strokeOpacity={animated ? "0.75" : "0.35"}
      />

      {/* Cyan Chromatic Aberration Layer */}
      <g
        transform="translate(-11, -3)"
        opacity="0.88"
        className={animated ? "virus-glitch-cyan" : ""}
      >
        <path
          d="M116 122 L192 122 L256 286 L320 122 L396 122 L292 394 L220 394 Z"
          fill="#22D3EE"
        />
      </g>

      {/* Magenta Chromatic Aberration Layer */}
      <g
        transform="translate(11, 3)"
        opacity="0.88"
        className={animated ? "virus-glitch-magenta" : ""}
      >
        <path
          d="M116 122 L192 122 L256 286 L320 122 L396 122 L292 394 L220 394 Z"
          fill="#F43F8E"
        />
      </g>

      {/* Core Sliced Glitch V */}
      <g clipPath={`url(#${topClip})`}>
        <path
          d="M116 122 L192 122 L256 286 L320 122 L396 122 L292 394 L220 394 Z"
          fill={`url(#${mainGrad})`}
        />
      </g>
      <g
        clipPath={`url(#${midClip})`}
        transform="translate(9, 0)"
        className={animated ? "virus-glitch-mid" : ""}
      >
        <path
          d="M116 122 L192 122 L256 286 L320 122 L396 122 L292 394 L220 394 Z"
          fill="#F8FAFC"
        />
      </g>
      <g clipPath={`url(#${botClip})`} transform="translate(-6, 0)">
        <path
          d="M116 122 L192 122 L256 286 L320 122 L396 122 L292 394 L220 394 Z"
          fill={`url(#${mainGrad})`}
        />
      </g>

      {/* Horizontal Glitch Shards */}
      <g className={animated ? "virus-glitch-bars" : ""}>
        <rect x="84" y="156" width="72" height="12" rx="3" fill="#22D3EE" />
        <rect x="348" y="182" width="84" height="11" rx="3" fill="#EC4899" />
        <rect x="136" y="232" width="244" height="8" rx="2" fill="#0E0B1A" opacity="0.72" />
        <rect x="98" y="264" width="54" height="10" rx="2" fill="#A855F7" />
        <rect x="336" y="294" width="68" height="10" rx="2" fill="#22D3EE" />
        <rect x="164" y="340" width="186" height="7" rx="2" fill="#0E0B1A" opacity="0.65" />
        <rect x="312" y="356" width="44" height="10" rx="2" fill="#F43F8E" />
        <rect x="148" y="104" width="28" height="10" rx="2" fill="#38BDF8" opacity="0.85" />
        <rect x="364" y="128" width="24" height="9" rx="2" fill="#F43F8E" opacity="0.85" />
      </g>

      {/* Live Scanline Beam while thinking/answering */}
      {animated && (
        <rect
          x="44"
          y="40"
          width="424"
          height="14"
          rx="7"
          fill="#22D3EE"
          opacity="0.55"
          className="virus-scan-beam"
        />
      )}
    </svg>
  );
}
