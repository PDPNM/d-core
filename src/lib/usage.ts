import { claudeKey } from "./claude";
import { openaiKey } from "./openai";
import { modelName, planName, type Extra, type ModelId, type PlanId, type PlanState } from "./plans";
import { getSupabaseAdmin } from "./security";

/** Off until subscriptions open: everyone then keeps the one shared daily limit and the free engines. */
export const plansOn = () => process.env.PLANS_ENABLED === "true" && Boolean(getSupabaseAdmin());

export async function planState(userId: string): Promise<PlanState | null> {
  const { data, error } = (await getSupabaseAdmin()?.rpc("plan_state", { who: userId })) ?? { data: null, error: true };
  if (error || !data) return null;
  // Nobody is shown something that is not connected yet.
  const off = new Set<string>([...(openaiKey() ? [] : ["prism", "image"]), ...(claudeKey() ? [] : ["job"])]);
  const state = data as PlanState;
  return { ...state, plans: state.plans.map((p) => ({ ...p, models: p.models.filter((m) => !off.has(m)) })) };
}

/** hold is what was set aside, in millionths of a dollar. Null hold means this answer is not counted. */
export type Spent = { ok: true; hold: number | null; day: string } | { ok: false; error: string };

/** Sets money aside for one answer. The database decides, in one step, so many requests at once can't slip past the limit. */
export async function spend(userId: string, model: ModelId | Extra, cost: number): Promise<Spent> {
  const name = model === "job" ? "Jobs" : model === "image" ? "Better pictures" : modelName(model);
  const many = model === "job" || model === "image";
  if (!plansOn()) return { ok: true, hold: null, day: "" };
  const { data, error } = (await getSupabaseAdmin()?.rpc("spend_ai", { who: userId, which: model, cost })) ?? { data: null, error: true };
  // If counting breaks, quick answers still work on the free engines. Nothing that costs money does.
  if (error || !data) return model === "spark" ? { ok: true, hold: null, day: "" } : { ok: false, error: many ? `${name} are not available right now.` : `${name} is not available right now. Try Spark.` };
  if (data.ok) return { ok: true, hold: cost, day: data.day };
  const why: Record<string, string> = {
    plan: `${name} ${many ? "come" : "comes"} with the ${planName((data.needs as PlanId) || "pro")} plan.`,
    today: model === "job" ? "Not enough of today's allowance is left for a job. More tomorrow." : "You have used today's allowance. More tomorrow, or pick a lighter model.",
    month: model === "job" ? "Not enough of your allowance for these 30 days is left for a job." : "You have used your allowance for these 30 days. A lighter model may still work.",
    mine: "You have used your part of the shared plan for today. More tomorrow.",
    busy: "Free answers have run out for today. They come back at midnight, India time.",
  };
  return { ok: false, error: why[data.why as string] || "This model is not available right now." };
}

/** Swaps what was set aside for what the answer really cost. */
export async function settle(userId: string, spent: { hold: number | null; day: string }, real: number): Promise<void> {
  if (spent.hold === null || spent.hold === real) return;
  const { error } = (await getSupabaseAdmin()?.rpc("settle_ai", { who: userId, on_day: spent.day, change: Math.ceil(real) - spent.hold })) ?? { error: true };
  if (error) console.error("Could not settle the cost of an answer");
}
