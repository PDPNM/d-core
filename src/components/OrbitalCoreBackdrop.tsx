"use client";

import React, { useEffect, useRef } from "react";
import type { ThemeMode } from "@/lib/types";

interface OrbitalCoreBackdropProps {
  theme: ThemeMode;
  active?: boolean;
  subtle?: boolean;
  paused?: boolean;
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
    speed: 0.56,
    balls: [
      { offset: 0, radius: 5.2, bright: true },
      { offset: Math.PI, radius: 3.6, bright: false },
    ],
  },
  {
    rxScale: 0.31,
    ryScale: 0.125,
    tilt: 0.42,
    speed: -0.4,
    balls: [
      { offset: 0.8, radius: 5.8, bright: true },
      { offset: 2.9, radius: 3.8, bright: false },
      { offset: 5.0, radius: 3.2, bright: false },
    ],
  },
  {
    rxScale: 0.41,
    ryScale: 0.165,
    tilt: -0.18,
    speed: 0.26,
    balls: [
      { offset: 1.5, radius: 4.8, bright: true },
      { offset: 4.2, radius: 3.4, bright: false },
    ],
  },
  {
    rxScale: 0.145,
    ryScale: 0.058,
    tilt: 0.85,
    speed: -0.74,
    balls: [{ offset: 2.2, radius: 4.2, bright: true }],
  },
];

function createGlowSprite(isLight: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const gctx = c.getContext("2d");
  if (!gctx) return c;

  const grad = gctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (isLight) {
    grad.addColorStop(0, "rgba(29, 78, 216, 0.95)");
    grad.addColorStop(0.26, "rgba(37, 99, 235, 0.55)");
    grad.addColorStop(0.6, "rgba(56, 189, 248, 0.16)");
    grad.addColorStop(1, "rgba(56, 189, 248, 0)");
  } else {
    grad.addColorStop(0, "rgba(224, 242, 254, 0.98)");
    grad.addColorStop(0.25, "rgba(56, 189, 248, 0.62)");
    grad.addColorStop(0.6, "rgba(37, 99, 235, 0.18)");
    grad.addColorStop(1, "rgba(37, 99, 235, 0)");
  }
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, 64, 64);
  return c;
}

export default function OrbitalCoreBackdrop({
  theme,
  active = false,
  subtle = false,
  paused = false,
}: OrbitalCoreBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ theme, active, subtle, paused });
  stateRef.current = { theme, active, subtle, paused };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const darkSprite = createGlowSprite(false);
    const lightSprite = createGlowSprite(true);

    let width = 0;
    let height = 0;
    let rafId = 0;
    let t = 0;
    let lastDraw = 0;
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };

    const stars: StarParticle[] = Array.from({ length: 38 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.1 + Math.random() * 2.1,
      vx: (Math.random() - 0.5) * 0.00018,
      vy: (Math.random() - 0.5) * 0.00018,
      alpha: 0.22 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2,
    }));

    const resize = () => {
      width = canvas.clientWidth || window.innerWidth;
      height = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width));
      canvas.height = Math.max(1, Math.floor(height));
    };

    resize();
    window.addEventListener("resize", resize, { passive: true });

    const onMove = (e: PointerEvent) => {
      mouse.tx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 24;
      mouse.ty = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 16;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const { theme: curTheme, active: isActive, subtle: isSubtle, paused: isPaused } = stateRef.current;

      if (document.hidden || isPaused) {
        lastDraw = now;
        return;
      }

      const minInterval = isSubtle ? 50 : 28;
      if (now - lastDraw < minInterval) return;

      const dt = Math.min(0.06, (now - (lastDraw || now)) / 1000);
      lastDraw = now;

      t += dt * (isActive ? 1.75 : 1.0);
      mouse.x += (mouse.tx - mouse.x) * 0.08;
      mouse.y += (mouse.ty - mouse.y) * 0.08;

      ctx.clearRect(0, 0, width, height);

      const isLight = curTheme === "light";
      const sprite = isLight ? lightSprite : darkSprite;
      const masterAlpha = isSubtle ? (isLight ? 0.28 : 0.34) : 1;
      const cx = width * 0.5 + mouse.x;
      const cy = height * 0.44 + mouse.y;
      const baseDim = Math.min(width, height * 1.15);

      ctx.fillStyle = isLight ? "rgb(37, 99, 235)" : "rgb(56, 189, 248)";
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        s.x += s.vx * (isActive ? 1.6 : 1);
        s.y += s.vy * (isActive ? 1.6 : 1);
        if (s.x < -0.02) s.x = 1.02;
        else if (s.x > 1.02) s.x = -0.02;
        if (s.y < -0.02) s.y = 1.02;
        else if (s.y > 1.02) s.y = -0.02;

        const sx = s.x * width + mouse.x * 0.3;
        const sy = s.y * height + mouse.y * 0.3;
        const twinkle = 0.65 + 0.35 * Math.sin(t * 1.5 + s.phase);
        ctx.globalAlpha = s.alpha * twinkle * masterAlpha * (isLight ? 0.55 : 0.82);
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let oi = 0; oi < ORBITS.length; oi++) {
        const orb = ORBITS[oi];
        const rx = Math.max(95, baseDim * orb.rxScale);
        const ry = Math.max(36, baseDim * orb.ryScale);
        const tilt = orb.tilt + Math.sin(t * 0.25 + oi) * 0.025;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);

        ctx.globalAlpha = (isLight ? 0.2 : 0.26) * masterAlpha;
        ctx.strokeStyle = isLight ? "#2563EB" : "#38BDF8";
        ctx.lineWidth = oi === 0 ? 1.35 : 1.05;
        if (oi === 2) ctx.setLineDash([5, 7]);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        if (oi === 2) ctx.setLineDash([]);

        const dir = orb.speed >= 0 ? -1 : 1;
        for (let bi = 0; bi < orb.balls.length; bi++) {
          const ball = orb.balls[bi];
          const ang = t * orb.speed + ball.offset;
          const bx = Math.cos(ang) * rx;
          const by = Math.sin(ang) * ry;
          const depth = 0.7 + 0.45 * ((Math.sin(ang) + 1) * 0.5);
          const radius = ball.radius * depth;

          ctx.globalAlpha = 0.45 * depth * masterAlpha;
          ctx.lineWidth = Math.max(1.2, radius * 0.5);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(bx, by);
          for (let step = 1; step <= 4; step++) {
            const ta = ang + dir * step * 0.085;
            ctx.lineTo(Math.cos(ta) * rx, Math.sin(ta) * ry);
          }
          ctx.stroke();

          const glowSize = radius * 7.2;
          ctx.globalAlpha = (ball.bright ? 0.95 : 0.78) * masterAlpha;
          ctx.drawImage(sprite, bx - glowSize * 0.5, by - glowSize * 0.5, glowSize, glowSize);
        }

        ctx.restore();
      }

      ctx.globalAlpha = 1;
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  if (paused) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
