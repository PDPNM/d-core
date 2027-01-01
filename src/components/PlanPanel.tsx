"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";
import { MODELS, PLANS, type PlanState } from "@/lib/plans";

export default function PlanPanel({ plan, onClose }: { plan: PlanState; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const mine = PLANS.find((p) => p.id === plan.plan)!;
  const col = (id: string) => (id === plan.plan ? "bg-[var(--accent-soft)] font-semibold" : "");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Plans" onClick={(e) => e.stopPropagation()} className="w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-main)] p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold">You are on {mine.name}</h2>
            {plan.until && <p className="text-sm text-[var(--text-muted)]">Until {new Date(plan.until).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</p>}
          </div>
          <button type="button" onClick={onClose} title="Close" aria-label="Close" className="doom-btn w-9 h-9 shrink-0 grid place-items-center rounded-[10px] hover:bg-[var(--accent-soft)]"><X className="w-4 h-4" /></button>
        </div>

        <ul className="mt-4 space-y-3.5">
          {MODELS.map((m) => {
            const u = plan.models[m.id];
            if (!u) return null;
            return (
              <li key={m.id}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-base font-semibold">{m.name}</span>
                  <span className="text-sm text-[var(--text-muted)]">{u.used} of {u.limit} used today</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--accent-soft)]"><div className="h-full rounded-full bg-[var(--accent-fill)]" style={{ width: `${u.limit ? Math.min(100, (u.used / u.limit) * 100) : 0}%` }} /></div>
                <p className="mt-1 text-sm text-[var(--text-muted)]">{m.line}</p>
              </li>
            );
          })}
        </ul>

        <h3 className="mt-6 text-base font-semibold">Answers a day on each plan</h3>
        <table className="mt-2 w-full table-fixed text-base">
          <thead>
            <tr>
              <td className="w-[31%]" />
              {PLANS.map((p) => <th key={p.id} scope="col" className={`rounded-t-[10px] py-2 font-semibold ${col(p.id)}`}>{p.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {MODELS.map((m, i) => (
              <tr key={m.id}>
                <th scope="row" className="py-2 text-left font-normal">{m.name}</th>
                {PLANS.map((p) => <td key={p.id} className={`py-2 text-center tabular-nums ${col(p.id)} ${i === MODELS.length - 1 ? "rounded-b-[10px]" : ""}`}>{plan.limits.find((l) => l.plan === p.id && l.model === m.id)?.per_day ?? 0}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 text-sm text-[var(--text-muted)]">{plan.plan === "free" ? "Plus and Pro are not on sale yet. " : ""}Counts start again at midnight, India time. An answer that fails is not counted.</p>
      </div>
    </div>
  );
}
