"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { firstPlanWith, FREE_MODELS, has, MODELS, modelName, planName, type PlanState } from "@/lib/plans";
import type { ModelRoute } from "@/lib/types";

interface Props {
  value: ModelRoute;
  onChange: (model: ModelRoute) => void;
  /** Null while there are no plans: then only the three free models are shown. */
  plan: PlanState | null;
  onPlans: () => void;
}

export default function ModelPicker({ value, onChange, plan, onPlans }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const close = () => { setOpen(false); button.current?.focus(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); return close(); }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(box.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };

  const rows = [{ id: "auto" as ModelRoute, name: "Auto", line: plan && has(plan, "lumen") ? "Picks Spark, Beam or Lumen for you." : "Picks Spark or Beam for you." }, ...MODELS.filter((m) => (plan ? firstPlanWith(plan, m.id) : FREE_MODELS.includes(m.id)))];
  return (
    <div ref={box} className="relative" onKeyDown={open ? onKey : undefined}>
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`Model: ${value === "auto" ? "Auto" : modelName(value)}`} onClick={() => setOpen(!open)}
        className="doom-btn inline-flex items-center gap-1 rounded-xl border border-[var(--border-glass)] px-2 sm:px-2.5 py-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)]">
        {value === "auto" ? "Auto" : modelName(value)} <ChevronDown className="w-3.5 h-3.5" />
      </button>
      {open && (
        <div role="menu" aria-label="Model" className="absolute max-h-[min(30rem,60dvh)] overflow-y-auto bottom-full left-0 z-40 mb-2 w-[min(19rem,calc(100vw-5.5rem))] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] p-1.5 text-[var(--text-main)] shadow-xl">
          {rows.map((m) => {
            // Locked models stay visible and lead to the plans.
            const needs = plan && m.id !== "auto" && !has(plan, m.id) ? firstPlanWith(plan, m.id) : null;
            return (
              <button key={m.id} type="button" role="menuitemradio" aria-checked={value === m.id} onClick={() => { if (needs) { setOpen(false); onPlans(); } else { onChange(m.id); close(); } }}
                className="w-full rounded-[10px] px-3 py-2 text-left hover:bg-[var(--accent-soft)] focus-visible:bg-[var(--accent-soft)] outline-none">
                <span className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold">{m.name}{value === m.id && <Check className="w-4 h-4 text-[var(--accent)]" />}</span>
                  {needs && <span className="text-xs font-medium text-[var(--accent)]">{planName(needs)} plan</span>}
                </span>
                <span className="block text-xs leading-snug text-[var(--text-muted)]">{m.line}</span>
              </button>
            );
          })}
          {plan && (
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onPlans(); }} className="mt-1 w-full rounded-[10px] border-t border-[var(--border-glass)] px-3 py-2.5 text-left text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]">
              See plans
            </button>
          )}
        </div>
      )}
    </div>
  );
}
