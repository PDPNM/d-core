"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import SharedPlan from "./SharedPlan";
import { firstPlanWith, MODELS, modelName, planName, type PlanState } from "@/lib/plans";

export default function PlanPanel({ plan, supabase, onClose, onChanged }: { plan: PlanState; supabase: SupabaseClient | null; onClose: () => void; onChanged: () => void }) {
  const shared = plan.plan === "family" || plan.plan === "team";
  const models = MODELS.filter((m) => firstPlanWith(plan, m.id));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Plans" onClick={(e) => e.stopPropagation()} className="w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-main)] p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold">You are on {planName(plan.plan)}</h2>
            {plan.until && <p className="text-sm text-[var(--text-muted)]">Until {new Date(plan.until).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</p>}
          </div>
          <button type="button" onClick={onClose} title="Close" aria-label="Close" className="doom-btn w-9 h-9 shrink-0 grid place-items-center rounded-[10px] hover:bg-[var(--accent-soft)]"><X className="w-4 h-4" /></button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4">
          {([["Today", plan.today], ["Last 30 days", plan.month]] as const).map(([name, used]) => (
            <div key={name}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span>{name}</span>
                <span className="text-[var(--text-muted)] tabular-nums">{used}% used</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--accent-soft)]"><div className="h-full rounded-full bg-[var(--accent-fill)]" style={{ width: `${used}%` }} /></div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-sm text-[var(--text-muted)]">{shared ? "Everyone on your plan shares this. " : ""}Stronger models and longer chats use more.</p>

        {supabase && <SharedPlan supabase={supabase} onChanged={onChanged} />}

        <ul className="mt-5 divide-y divide-[var(--border-glass)] border-y border-[var(--border-glass)]">
          {plan.plans.map((p) => (
            <li key={p.plan} className="py-3.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-display text-base font-semibold">{planName(p.plan)}{p.plan === plan.plan && <span className="ml-2 font-sans text-sm font-medium text-[var(--accent)]">Your plan</span>}</span>
                <span className="text-base tabular-nums"><strong className="font-semibold">₹{p.price.toLocaleString("en-IN")}</strong>{p.price > 0 && <span className="text-sm text-[var(--text-muted)]">{p.each ? " a month each" : " a month"}</span>}</span>
              </div>
              <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                {p.each ? `For 3 to ${p.people} people. ${p.times} times the use of Free for each, shared by all. ` : (p.people ?? 1) > 1 ? `For up to ${p.people} people. ${p.times} times the use of Free, shared by all. ` : p.times > 1 ? `${p.times} times the use of Free. ` : "For trying it out. "}
                {models.every((m) => p.models.includes(m.id)) ? "All models" : models.filter((m) => p.models.includes(m.id)).map((m) => modelName(m.id)).join(", ")}
                {p.models.includes("image") && ", better pictures"}
                {p.models.includes("job") && ", and whole jobs on files and code"}.
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-[var(--text-muted)]">Paid plans are not on sale yet.</p>

        <h3 className="mt-5 text-base font-semibold">What each model is for</h3>
        <dl className="mt-2 space-y-1.5 text-sm">
          {models.map((m) => (
            <div key={m.id} className="flex gap-3">
              <dt className="w-16 shrink-0 font-semibold">{m.name}</dt>
              <dd className="text-[var(--text-muted)]">{m.line}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
