import React from "react";

const EXAMPLES = ["Humans use only 10% of their brain", "The Great Wall of China is visible from space", "Honey never goes bad"];
const STEPS = [
  ["It answers first", "Leander writes down what it believes is true."],
  ["Then doubts itself", "It compares that answer with live web sources and marks weak points."],
  ["You get a verdict", "A clear answer, how confident Leander is, and the links."],
];

export default function VerifyIntro({ busy, onPick }: { busy: boolean; onPick: (claim: string) => void }) {
  return (
    <div className="grid md:grid-cols-2 gap-10 pt-4">
      <section>
        <h2 className="text-sm font-medium text-[var(--text-muted)]">Not sure about one of these?</h2>
        <ul className="mt-2 -ml-3">
          {EXAMPLES.map((claim) => (
            <li key={claim}>
              <button type="button" disabled={busy} onClick={() => onPick(claim)} className="doom-btn w-full min-h-11 px-3 py-2 rounded-[10px] text-left text-base hover:bg-[var(--accent-soft)] disabled:opacity-40">
                {claim}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="text-sm font-medium text-[var(--text-muted)]">How the check works</h2>
        <ol className="mt-4">
          {STEPS.map(([title, body], i) => (
            <li key={title} className="relative flex gap-4 pb-6 last:pb-0">
              {i < STEPS.length - 1 && <span aria-hidden="true" className="absolute left-[5px] top-4 bottom-[-6px] w-px bg-[var(--border-strong)]" />}
              <span aria-hidden="true" className={`relative mt-1.5 w-[11px] h-[11px] shrink-0 rounded-full ${i === STEPS.length - 1 ? "bg-[var(--accent-fill)]" : "bg-[var(--bg-canvas)] border-2 border-[var(--accent)]"}`} />
              <div>
                <div className="text-base font-medium">{title}</div>
                <p className="text-sm text-[var(--text-muted)]">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
