"use client";

import { useEffect, useRef } from "react";

/** Resting place of the light, in the emblem's own 512-unit space. */
export const LIGHT = { x: 314, y: 206, r: 70 };
export const TRAIL = [1, 0.8, 0.62, 0.44];

const ORBIT = { x: 250, y: 262, rx: 196, ry: 74, tilt: -0.42, start: -0.75, speed: 4.4 };
const TRAIL_ALPHA = [1, 0.42, 0.24, 0.12];
const LAP = (Math.PI * 2) / ORBIT.speed;

interface Spot { x: number; y: number; r: number; front: boolean; at: number }

/**
 * Moves the light in the logo. While thinking it circles the L, passing behind it and in front.
 * When interactive it also leans towards the pointer and can be dragged, thrown or tapped.
 * Positions go straight to the DOM, and the loop stops as soon as the light is at rest.
 */
export function useLogoLight(thinking: boolean, interactive: boolean) {
  const svgRef = useRef<SVGSVGElement>(null);
  const thinkingRef = useRef(thinking);
  const wakeRef = useRef<() => void>(() => {});

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const layer = (name: string) => Array.from(svg.querySelectorAll<SVGCircleElement>(`[data-light=${name}] circle`));
    const front = layer("front");
    const back = layer("back");

    let raf = 0;
    let last = 0;
    let angle = ORBIT.start;
    let mix = 0;
    let lapLeft = 0;
    let x = 0, y = 0, vx = 0, vy = 0;
    let lean = { x: 0, y: 0 };
    let held: { id: number; dx: number; dy: number; moved: number } | null = null;
    let path: Spot[] = [];

    const draw = (now: number) => {
      TRAIL.forEach((shrink, i) => {
        const spot = i === 0 ? path[0] : path.find((p) => now - p.at >= i * 42);
        const head = path[0];
        const shown = spot && (i === 0 || Math.hypot(spot.x - head.x, spot.y - head.y) > 10);
        for (const [set, isFront] of [[front, true], [back, false]] as const) {
          const el = set[i];
          if (!shown || spot.front !== isFront) { el.setAttribute("display", "none"); continue; }
          el.removeAttribute("display");
          el.setAttribute("cx", spot.x.toFixed(1));
          el.setAttribute("cy", spot.y.toFixed(1));
          el.setAttribute("r", (spot.r * shrink).toFixed(1));
          el.setAttribute("opacity", String(TRAIL_ALPHA[i]));
        }
      });
    };

    const frame = (now: number) => {
      const dt = Math.min(0.034, last ? (now - last) / 1000 : 0.016);
      last = now;
      lapLeft = Math.max(0, lapLeft - dt);
      const orbiting = thinkingRef.current || lapLeft > 0;
      mix = Math.min(1, Math.max(0, mix + (orbiting ? dt : -dt) / 0.45));
      if (mix > 0) angle += ORBIT.speed * dt;
      else angle = ORBIT.start;

      if (!held) {
        vx += ((lean.x - x) * 190 - vx * 15) * dt;
        vy += ((lean.y - y) * 190 - vy * 15) * dt;
        x += vx * dt;
        y += vy * dt;
      }

      const e = mix * mix * (3 - 2 * mix);
      const ox = Math.cos(angle) * ORBIT.rx;
      const oy = Math.sin(angle) * ORBIT.ry;
      const tx = ORBIT.x + ox * Math.cos(ORBIT.tilt) - oy * Math.sin(ORBIT.tilt);
      const ty = ORBIT.y + ox * Math.sin(ORBIT.tilt) + oy * Math.cos(ORBIT.tilt);
      const near = Math.sin(angle);
      path.unshift({
        x: (LIGHT.x + x) * (1 - e) + tx * e,
        y: (LIGHT.y + y) * (1 - e) + ty * e,
        r: LIGHT.r * (1 - e) + (44 + near * 10) * e,
        front: e < 0.2 || near > 0,
        at: now,
      });
      if (path.length > 40) path.pop();
      draw(now);

      const still = !held && !orbiting && mix === 0 && Math.hypot(vx, vy) < 2 && Math.hypot(lean.x - x, lean.y - y) < 0.5;
      const settled = still && path.every((p) => now - p.at > 170 || Math.hypot(p.x - path[0].x, p.y - path[0].y) < 10);
      if (settled) { raf = 0; last = 0; path = []; return; }
      raf = requestAnimationFrame(frame);
    };
    const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
    wakeRef.current = wake;
    if (thinkingRef.current) wake();

    const toLogo = (ev: PointerEvent) => {
      const m = svg.getScreenCTM();
      if (!m) return null;
      return new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
    };
    let moveAt = 0;
    const onMove = (ev: PointerEvent) => {
      const p = toLogo(ev);
      if (!p) return;
      if (held) {
        if (ev.pointerId !== held.id) return;
        const nx = p.x - LIGHT.x - held.dx;
        const ny = p.y - LIGHT.y - held.dy;
        const gap = Math.max(0.008, (ev.timeStamp - moveAt) / 1000);
        vx = vx * 0.4 + ((nx - x) / gap) * 0.6;
        vy = vy * 0.4 + ((ny - y) / gap) * 0.6;
        held.moved += Math.hypot(nx - x, ny - y);
        x = nx;
        y = ny;
        moveAt = ev.timeStamp;
      } else if (ev.pointerType === "mouse") {
        const dx = p.x - LIGHT.x;
        const dy = p.y - LIGHT.y;
        const far = Math.hypot(dx, dy) || 1;
        const reach = Math.min(20, far / 12);
        lean = { x: (dx / far) * reach, y: (dy / far) * reach };
      } else return;
      wake();
    };
    const onDown = (ev: PointerEvent) => {
      const p = toLogo(ev);
      if (!p || held || mix > 0 || ev.button !== 0) return;
      ev.preventDefault();
      held = { id: ev.pointerId, dx: p.x - LIGHT.x - x, dy: p.y - LIGHT.y - y, moved: 0 };
      vx = vy = 0;
      moveAt = ev.timeStamp;
      svg.dataset.held = "true";
      wake();
    };
    const onUp = (ev: PointerEvent) => {
      if (!held || ev.pointerId !== held.id) return;
      if (ev.timeStamp - moveAt > 80) vx = vy = 0;
      // A tap or a hard throw sends the light once around the L.
      if (ev.type === "pointerup" && (held.moved < 12 || Math.hypot(vx, vy) > 2600)) lapLeft = LAP;
      const speed = Math.hypot(vx, vy);
      if (speed > 3000) { vx *= 3000 / speed; vy *= 3000 / speed; }
      held = null;
      delete svg.dataset.held;
      wake();
    };

    // Browsers ignore touch-action on SVG shapes, so a drag would scroll the page instead.
    const keepTouch = (ev: TouchEvent) => ev.preventDefault();
    const grip = interactive ? front[0] : null;
    if (grip) {
      grip.addEventListener("pointerdown", onDown);
      grip.addEventListener("touchstart", keepTouch, { passive: false });
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    }
    return () => {
      cancelAnimationFrame(raf);
      wakeRef.current = () => {};
      grip?.removeEventListener("pointerdown", onDown);
      grip?.removeEventListener("touchstart", keepTouch);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [interactive]);

  useEffect(() => {
    thinkingRef.current = thinking;
    if (thinking) wakeRef.current();
  }, [thinking]);

  return svgRef;
}
