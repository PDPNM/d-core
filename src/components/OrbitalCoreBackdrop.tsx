"use client";

import React, { useEffect, useRef } from "react";
import type { ThemeMode } from "@/lib/types";

interface OrbitalCoreBackdropProps {
  theme: ThemeMode;
  active?: boolean; // boosts orbit energy slightly while thinking/speaking
  subtle?: boolean; // softer opacity when viewing chat messages or other tabs
}

interface StarParticle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  phase: number;
}

interface OrbitSpec {
  rxScale: number;
  ryScale: number;
  tilt: number;
  speed: number;
  balls: Array<{ offset: number; radius: number; bright: boolean }>;
}

const ORBITS: OrbitSpec[] = [
  {
    rxScale: 0.22,
    ryScale: 0.085,
    tilt: -0.34,
    speed: 0.58,
    balls: [
      { offset: 0, radius: 5.5, bright: true },
      { offset: Math.PI, radius: 3.8, bright: false },
    ],
  },
  {
    rxScale: 0.31,
    ryScale: 0.125,
    tilt: 0.42,
    speed: -0.41,
    balls: [
      { offset: 0.8, radius: 6.2, bright: true },
      { offset: 2.9, radius: 4.0, bright: false },
      { offset: 5.0, radius: 3.4, bright: false },
    ],
  },
  {
    rxScale: 0.41,
    ryScale: 0.165,
    tilt: -0.18,
    speed: 0.27,
    balls: [
      { offset: 1.5, radius: 5.0, bright: true },
      { offset: 4.2, radius: 3.6, bright: false },
    ],
  },
  {
    rxScale: 0.145,
    ryScale: 0.058,
    tilt: 0.85,
    speed: -0.78,
    balls: [{ offset: 2.2, radius: 4.4, bright: true }],
  },
];

export default function OrbitalCoreBackdrop({
  theme,
  active = false,
  subtle = false,
}: OrbitalCoreBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ theme, active, subtle });
  stateRef.current = { theme, active, subtle };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let t = 0;
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };

    const stars: StarParticle[] = Array.from({ length: 68 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.1 + Math.random() * 2.5,
      vx: (Math.random() - 0.5) * 0.00018,
      vy: (Math.random() - 0.5) * 0.00018,
      alpha: 0.2 + Math.random() * 0.6,
      phase: Math.random() * Math.PI * 2,
    }));

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth || window.innerWidth;
      height = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const onMove = (e: PointerEvent) => {
      mouse.tx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 28;
      mouse.ty = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 20;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    let lastTime = performance.now();

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      if (document.hidden) {
        lastTime = now;
        return;
      }

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const { theme: curTheme, active: isActive, subtle: isSubtle } = stateRef.current;
      const speedMult = isActive ? 1.85 : 1.0;
      t += dt * speedMult;

      mouse.x += (mouse.tx - mouse.x) * 0.06;
      mouse.y += (mouse.ty - mouse.y) * 0.06;

      ctx.clearRect(0, 0, width, height);

      const isLight = curTheme === "light";
      const masterAlpha = isSubtle ? (isLight ? 0.32 : 0.38) : 1;
      const cx = width * 0.5 + mouse.x;
      const cy = height * 0.44 + mouse.y;
      const baseDim = Math.min(width, height * 1.15);

      // 1. Floating Ambient Cobalt Spheres (Drifting Star-Orbs)
      for (const s of stars) {
        s.x += s.vx * (isActive ? 1.8 : 1);
        s.y += s.vy * (isActive ? 1.8 : 1);
        if (s.x < -0.02) s.x = 1.02;
        if (s.x > 1.02) s.x = -0.02;
        if (s.y < -0.02) s.y = 1.02;
        if (s.y > 1.02) s.y = -0.02;

        const sx = s.x * width + mouse.x * 0.35;
        const sy = s.y * height + mouse.y * 0.35;
        const twinkle = 0.65 + 0.35 * Math.sin(t * 1.6 + s.phase);
        const a = s.alpha * twinkle * masterAlpha * (isLight ? 0.55 : 0.85);

        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fillStyle = isLight
          ? `rgba(37, 99, 235, ${a.toFixed(3)})`
          : `rgba(56, 189, 248, ${a.toFixed(3)})`;
        ctx.fill();
      }

      // 2. Elliptical Orbital Paths + Depth-Scaled Moving Cobalt Balls
      for (let oi = 0; oi < ORBITS.length; oi++) {
        const orb = ORBITS[oi];
        const rx = Math.max(105, baseDim * orb.rxScale);
        const ry = Math.max(40, baseDim * orb.ryScale);
        const tilt = orb.tilt + Math.sin(t * 0.25 + oi) * 0.03;

        // Draw tilted elliptical ring
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);

        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.strokeStyle = isLight
          ? `rgba(37, 99, 235, ${(0.18 * masterAlpha).toFixed(3)})`
          : `rgba(56, 189, 248, ${(0.24 * masterAlpha).toFixed(3)})`;
        ctx.lineWidth = oi === 0 ? 1.4 : 1.1;
        ctx.setLineDash(oi === 2 ? [5, 7] : []);
        ctx.stroke();
        ctx.setLineDash([]);

        // Draw moving glowing spheres ("moving balls") along the ellipse
        for (const ball of orb.balls) {
          const ang = t * orb.speed + ball.offset;
          const bx = Math.cos(ang) * rx;
          const by = Math.sin(ang) * ry;

          // Perspective depth factor based on sine of angle (front of ellipse = bigger & brighter)
          const depth = 0.68 + 0.48 * ((Math.sin(ang) + 1) * 0.5);
          const radius = ball.radius * depth;

          // Trailing comet arc behind each moving ball
          const dir = orb.speed >= 0 ? -1 : 1;
          ctx.beginPath();
          for (let step = 0; step <= 10; step++) {
            const ta = ang + dir * step * 0.045;
            const tx = Math.cos(ta) * rx;
            const ty = Math.sin(ta) * ry;
            if (step === 0) ctx.moveTo(tx, ty);
            else ctx.lineTo(tx, ty);
          }
          ctx.strokeStyle = isLight
            ? `rgba(37, 99, 235, ${(0.36 * depth * masterAlpha).toFixed(3)})`
            : `rgba(56, 189, 248, ${(0.52 * depth * masterAlpha).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.2, radius * 0.55);
          ctx.lineCap = "round";
          ctx.stroke();

          // Outer glow halo
          const glow = ctx.createRadialGradient(bx, by, 0, bx, by, radius * 3.8);
          if (isLight) {
            glow.addColorStop(0, `rgba(37, 99, 235, ${(0.75 * masterAlpha).toFixed(3)})`);
            glow.addColorStop(0.45, `rgba(56, 189, 248, ${(0.28 * masterAlpha).toFixed(3)})`);
            glow.addColorStop(1, "rgba(56, 189, 248, 0)");
          } else {
            glow.addColorStop(0, `rgba(186, 230, 253, ${(0.92 * masterAlpha).toFixed(3)})`);
            glow.addColorStop(0.35, `rgba(56, 189, 248, ${(0.48 * masterAlpha).toFixed(3)})`);
            glow.addColorStop(1, "rgba(37, 99, 235, 0)");
          }

          ctx.beginPath();
          ctx.arc(bx, by, radius * 3.8, 0, Math.PI * 2);
          ctx.fillStyle = glow;
          ctx.fill();

          // Crisp 3D sphere core
          ctx.beginPath();
          ctx.arc(bx, by, radius, 0, Math.PI * 2);
          ctx.fillStyle = ball.bright
            ? isLight
              ? `rgba(29, 78, 216, ${masterAlpha.toFixed(3)})`
              : `rgba(224, 242, 254, ${masterAlpha.toFixed(3)})`
            : isLight
            ? `rgba(37, 99, 235, ${(0.85 * masterAlpha).toFixed(3)})`
            : `rgba(56, 189, 248, ${(0.9 * masterAlpha).toFixed(3)})`;
          ctx.fill();
        }

        ctx.restore();
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
