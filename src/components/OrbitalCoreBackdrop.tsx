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

/** The emblem's own light, baked once like the other sprites. */
function createHalo(rgb: string, strength: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(256, 256, 0, 256, 256, 256);
    grad.addColorStop(0, `rgba(${rgb}, ${strength})`);
    grad.addColorStop(0.45, `rgba(${rgb}, ${strength * 0.42})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 512);
  }
  return c;
}

/** Rings share one tilt, like planets around one sun. Sizes are relative to the emblem. */
export const TILT = -0.36;
export const RINGS = [
  { size: 0.8, open: 0.98, speed: 0.42, start: 0.6, body: 4.2 },
  { size: 1.12, open: 1.36, speed: -0.27, start: 2.4, body: 5.4 },
  { size: 1.52, open: 1.74, speed: 0.18, start: 4.1, body: 4.4 },
  { size: 2.05, open: 2.12, speed: -0.12, start: 5.6, body: 6 },
];
const FLATTEN = 0.36;
/** With real things in orbit the rings open up. OrbitField.tsx places its planets on them. */
export const OPEN_FLATTEN = 0.62;
/** Where the rings are centred, as a share of the emblem's height. */
export const CORE_Y = 0.56;
const TAIL_STEPS = 18;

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
    grad.addColorStop(0.6, "rgba(77, 130, 255, 0.16)");
    grad.addColorStop(1, "rgba(77, 130, 255, 0)");
  } else {
    grad.addColorStop(0, "rgba(232, 240, 255, 1)");
    grad.addColorStop(0.25, "rgba(96, 147, 255, 0.7)");
    grad.addColorStop(0.6, "rgba(43, 102, 255, 0.2)");
    grad.addColorStop(1, "rgba(43, 102, 255, 0)");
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
    let frameNo = 0;
    const haloDark = createHalo("43, 102, 255", 0.46);
    const haloLight = createHalo("36, 89, 234", 0.24);
    let opening = 0;
    let opened = false;
    let core: { x: number; y: number; size: number } | null = null;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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
      frameNo = 0;
    };

    resize();
    window.addEventListener("resize", resize, { passive: true });

    const onMove = (e: PointerEvent) => {
      mouse.tx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 10;
      mouse.ty = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 7;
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

      t += still ? 0 : dt * (isActive ? 1.75 : 1.0);
      mouse.x += (mouse.tx - mouse.x) * 0.08;
      mouse.y += (mouse.ty - mouse.y) * 0.08;

      ctx.clearRect(0, 0, width, height);

      const isLight = curTheme === "light";
      const sprite = isLight ? lightSprite : darkSprite;
      const masterAlpha = isSubtle ? (isLight ? 0.35 : 0.45) : 1;
      ctx.fillStyle = isLight ? "rgb(36, 89, 234)" : "rgb(143, 178, 255)";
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

      // The emblem marks the centre of the rings. It only exists on the empty chat screen.
      if (frameNo++ % 6 === 0) {
        const el = document.querySelector("[data-orbit-core]");
        const r = el?.getBoundingClientRect();
        core = r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height * CORE_Y, size: r.width } : null;
        opened = Boolean(el?.hasAttribute("data-orbit-open"));
      }

      if (core && !isSubtle) {
        opening += ((opened ? 1 : 0) - opening) * (still ? 1 : 0.1);
        const drift = 1 - opening;
        const flatten = FLATTEN + (OPEN_FLATTEN - FLATTEN) * opening;
        const halo = core.size * (2.3 + opening * 1.4);
        ctx.globalAlpha = 1;
        ctx.drawImage(isLight ? haloLight : haloDark, core.x - halo / 2, core.y - halo / 2, halo, halo);
        ctx.save();
        ctx.translate(core.x + mouse.x * drift, core.y + mouse.y * drift);
        ctx.rotate(TILT);
        ctx.strokeStyle = isLight ? "rgb(36, 89, 234)" : "rgb(110, 155, 255)";
        ctx.lineCap = "round";
        for (const ring of RINGS) {
          const rx = core.size * (ring.size + (ring.open - ring.size) * opening);
          const ry = rx * flatten;
          ctx.globalAlpha = isLight ? 0.24 : 0.3;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();

          if (drift < 0.05) continue;
          const ang = t * ring.speed + ring.start;
          const back = ring.speed >= 0 ? -1 : 1;
          const near = 0.65 + 0.35 * Math.sin(ang);
          ctx.lineWidth = 2;
          for (let i = 0; i < TAIL_STEPS; i++) {
            const a0 = ang + back * i * 0.05;
            const a1 = a0 + back * 0.05;
            ctx.globalAlpha = drift * 0.85 * near * (1 - i / TAIL_STEPS);
            ctx.beginPath();
            ctx.moveTo(Math.cos(a0) * rx, Math.sin(a0) * ry);
            ctx.lineTo(Math.cos(a1) * rx, Math.sin(a1) * ry);
            ctx.stroke();
          }
          const glow = ring.body * (0.8 + 0.4 * near) * Math.min(1.4, Math.max(0.8, core.size / 230)) * 7;
          ctx.globalAlpha = drift * (0.6 + 0.4 * near);
          ctx.drawImage(sprite, Math.cos(ang) * rx - glow / 2, Math.sin(ang) * ry - glow / 2, glow, glow);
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
