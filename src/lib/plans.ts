/** Leander's own models. They differ in how they work, not only in name: see buildProviderChain and /api/chat. */
export type ModelId = "spark" | "beam" | "zenith";
export type PlanId = "free" | "plus" | "pro";

export const MODELS: { id: ModelId; name: string; line: string }[] = [
  { id: "spark", name: "Spark", line: "Quickest. Short questions and everyday chat." },
  { id: "beam", name: "Beam", line: "Smarter. Study, work, writing and code." },
  { id: "zenith", name: "Zenith", line: "Slower and most careful. Checked by a second AI." },
];
export const PLANS: { id: PlanId; name: string }[] = [
  { id: "free", name: "Free" },
  { id: "plus", name: "Plus" },
  { id: "pro", name: "Pro" },
];
export const modelName = (id: ModelId) => MODELS.find((m) => m.id === id)!.name;

/** What the server says about this account. The numbers live in the database table plan_limits, nowhere else. */
export interface PlanState {
  plan: PlanId;
  until: string | null;
  models: Partial<Record<ModelId, { used: number; limit: number }>>;
  limits: { plan: PlanId; model: ModelId; per_day: number }[];
}

/** "fast" and "pro" come from pages that were opened before the models had names. */
export function readModel(route: unknown): ModelId | "auto" {
  if (route === "spark" || route === "fast") return "spark";
  if (route === "zenith" || route === "pro") return "zenith";
  return route === "beam" ? "beam" : "auto";
}

/** Auto never picks Zenith, so the few careful answers are only spent on purpose. */
export function autoModel(text: string, serious: boolean): ModelId {
  const casual = text.trim().length <= 60 && !/[?\d]|\b(what|why|how|who|when|where|which|explain|write|code|fix|make|compare|calculate|translate|summar\w+)\b/i.test(text);
  return !serious && casual ? "spark" : "beam";
}

export const left = (state: PlanState | null, model: ModelId) => {
  const m = state?.models[model];
  return m ? Math.max(0, m.limit - m.used) : null;
};
