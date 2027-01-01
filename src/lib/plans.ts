/** Leander's own models. They differ in how they work, not only in name: see buildProviderChain and /api/chat. */
export type ModelId = "spark" | "beam" | "lumen" | "halo" | "zenith";
export type PlanId = "free" | "lite" | "plus" | "pro";

export const MODELS: { id: ModelId; name: string; line: string }[] = [
  { id: "spark", name: "Spark", line: "Quickest. Short questions and everyday chat." },
  { id: "beam", name: "Beam", line: "Thinks first. Study, writing and planning." },
  { id: "lumen", name: "Lumen", line: "Strong at code, long files and hard homework." },
  { id: "halo", name: "Halo", line: "Strongest. Big projects and tricky problems." },
  { id: "zenith", name: "Zenith", line: "Most careful. A second AI checks the answer." },
];
/** What people can pick while there are no plans: only these three work differently on the free engines. */
export const FREE_MODELS: ModelId[] = ["spark", "beam", "zenith"];

export const PLANS: { id: PlanId; name: string }[] = [
  { id: "free", name: "Free" },
  { id: "lite", name: "Lite" },
  { id: "plus", name: "Plus" },
  { id: "pro", name: "Pro" },
];
export const modelName = (id: ModelId) => MODELS.find((m) => m.id === id)!.name;
export const planName = (id: PlanId) => PLANS.find((p) => p.id === id)!.name;

/** What the server says about this account. Prices and limits live in the database table plans, nowhere else. */
export interface PlanState {
  plan: PlanId;
  until: string | null;
  /** Share of the allowance used, 0 to 100. */
  today: number;
  month: number;
  plans: { plan: PlanId; price: number; times: number; models: ModelId[] }[];
}

/** "fast" and "pro" come from pages that were opened before the models had names. */
export function readModel(route: unknown): ModelId | "auto" {
  if (route === "fast") return "spark";
  if (route === "pro") return "zenith";
  return MODELS.some((m) => m.id === route) ? (route as ModelId) : "auto";
}

/** What Auto tries, best first. It never picks Halo or Zenith, so those are only spent on purpose. */
export function autoModels(text: string, serious: boolean): ModelId[] {
  if (serious) return ["lumen", "beam", "spark"];
  const casual = text.trim().length <= 60 && !/[?\d]|\b(what|why|how|who|when|where|which|explain|write|code|fix|make|compare|calculate|translate|summar\w+)\b/i.test(text);
  return casual ? ["spark"] : ["beam", "spark"];
}

export const has = (state: PlanState, model: ModelId) => Boolean(state.plans.find((p) => p.plan === state.plan)?.models.includes(model));
/** The cheapest plan that includes a model. */
export const firstPlanWith = (state: PlanState, model: ModelId) => state.plans.find((p) => p.models.includes(model))?.plan;
