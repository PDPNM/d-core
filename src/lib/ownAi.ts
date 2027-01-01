import { claudeKey, claudeWhole } from "./claude";
import { holdFor, Meter, PAID } from "./cost";
import type { ModelId } from "./plans";
import { plansOn, settle, spend } from "./usage";

/** One whole Claude reply for the smaller tools: Verify, quizzes, Studio fixes and Pilot. Counted like a chat answer.
 * Empty when plans are off, the allowance is used up or Claude is down, and the free engines take over. */
export async function askClaude(
  userId: string,
  models: ModelId[],
  ask: { system: string; user: string; image?: string; maxTokens: number },
  ms: number
): Promise<string> {
  if (!plansOn() || !claudeKey()) return "";
  const until = Date.now() + ms;
  // A picture counts like about 5,000 letters.
  const letters = ask.system.length + ask.user.length + (ask.image ? 5000 : 0);
  for (const model of models) {
    const spent = await spend(userId, model, holdFor(model, letters));
    if (!spent.ok || spent.hold === null) continue;
    const meter = new Meter();
    const text = await claudeWhole(
      { engine: PAID[model].engine, effort: PAID[model].effort, maxTokens: ask.maxTokens, system: ask.system, fresh: "", messages: [{ role: "user", text: ask.user, images: ask.image ? [ask.image] : [] }] },
      meter,
      AbortSignal.timeout(Math.max(1000, until - Date.now()))
    );
    await settle(userId, spent, meter.total);
    return text;
  }
  return "";
}
