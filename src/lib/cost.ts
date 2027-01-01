import { gptModel } from "./openai";
import type { ModelId } from "./plans";

/** Dollars per million tokens, which is the same as millionths of a dollar per token. Check these when a price changes. */
type Rate = { in: number; out: number; read: number };
const RATES: [RegExp, Rate][] = [
  [/^claude-haiku-5/, { in: 0.1, out: 0.5, read: 0.01 }],
  [/^claude-sonnet-5/, { in: 2, out: 10, read: 0.1 }],
  [/^claude-opus-5-[56]/, { in: 4, out: 20, read: 0.2 }],
  [/^claude-opus/, { in: 5, out: 25, read: 0.5 }],
  [/^gpt-6[.\d]*-sol$/, { in: 2, out: 10, read: 0.2 }],
  [/gpt-oss/, { in: 0.35, out: 0.75, read: 0.35 }],
  [/flash-lite/, { in: 0.3, out: 2.5, read: 0.3 }],
  [/^gemini/, { in: 1.5, out: 7.5, read: 1.5 }],
  [/^deepseek/, { in: 1.32, out: 3.96, read: 1.32 }],
  [/\/free$/, { in: 0, out: 0, read: 0 }],
];
/** An engine nobody priced is counted as expensive, so a forgotten line can't lose money. */
const rateOf = (engine: string): Rate => RATES.find(([r]) => r.test(engine))?.[1] ?? { in: 10, out: 50, read: 10 };

export interface Used { in: number; out: number; read?: number; write?: number }

/** Millionths of a dollar. Haiku costs five times more once the question passes 100,000 tokens. */
export function costOf(engine: string, u: Used): number {
  const r = rateOf(engine);
  const size = u.in + (u.read ?? 0) + (u.write ?? 0);
  const times = engine.startsWith("claude-haiku-5") && size > 100000 ? 5 : 1;
  return Math.ceil(times * (u.in * r.in + u.out * r.out + (u.read ?? 0) * r.read + (u.write ?? 0) * r.in * 1.25));
}

/** Indian languages take more tokens per letter than English. */
export const tokensIn = (text: string) => Math.ceil(text.length / 3.5 + (text.match(/[^\x00-\x7f]/g)?.length ?? 0));

/** Engine and usual reply length, thinking included, for holding back money before the real cost is known. */
export const PAID: Record<ModelId, { engine: string; effort: "low" | "medium" | "high"; usual: number; most: number }> = {
  spark: { engine: "claude-haiku-5-5", effort: "low", usual: 600, most: 6000 },
  beam: { engine: "claude-haiku-5-5", effort: "high", usual: 2500, most: 16000 },
  lumen: { engine: "claude-sonnet-5-6", effort: "medium", usual: 1600, most: 16000 },
  prism: { engine: gptModel(), effort: "medium", usual: 1600, most: 16000 },
  halo: { engine: "claude-opus-5-6", effort: "medium", usual: 1600, most: 16000 },
  zenith: { engine: "claude-opus-5-6", effort: "high", usual: 4000, most: 16000 },
};

export const holdFor = (model: ModelId, letters: number) => costOf(PAID[model].engine, { in: letters / 3.5 + 1500, out: PAID[model].usual });

/** Adds up everything one reply costs: search planning, draft, check and answer. */
export class Meter {
  total = 0;
  add(engine: string, used: Used) {
    this.total += costOf(engine, used);
  }
}
