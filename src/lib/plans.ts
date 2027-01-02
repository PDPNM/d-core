/** Leander's own models. They differ in how they work, not only in name: see buildProviderChain and /api/chat. */
export type ModelId = "spark" | "beam" | "lumen" | "prism" | "halo" | "zenith";
/** Things a plan can include besides models: bigger work on files and code, and better pictures. */
export type Extra = "job" | "image";
export type PlanId = "free" | "lite" | "plus" | "pro" | "family" | "team";

export const MODELS: { id: ModelId; name: string; line: string }[] = [
  { id: "spark", name: "Spark", line: "Quickest. Short questions and everyday chat." },
  { id: "beam", name: "Beam", line: "Thinks first. Study, writing and planning." },
  { id: "lumen", name: "Lumen", line: "Strong at code, long files and hard homework." },
  { id: "prism", name: "Prism", line: "Only for code. Runs on OpenAI." },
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
  { id: "family", name: "Family" },
  { id: "team", name: "Team" },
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
  plans: { plan: PlanId; price: number; times: number; models: (ModelId | Extra)[]; /** The most who can share it. */ people?: number; /** The price is for each person. */ each?: boolean }[];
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

export const has = (state: PlanState, model: ModelId | Extra) => Boolean(state.plans.find((p) => p.plan === state.plan)?.models.includes(model));
/** The cheapest plan that includes a model. */
export const firstPlanWith = (state: PlanState, model: ModelId | Extra) => state.plans.find((p) => p.models.includes(model))?.plan;

/** Code questions, and short follow-ups to them. Only these may go to OpenAI: everything else is answered by Claude.
 * Everyday words such as "function", "react" or "swift" do not count alone. When unsure, Claude answers. */
const CODE = [
  /```|<\/?[a-z][a-z0-9]*(\s[^>]*)?>|\w\(\)|\bc\+\+|\bc#/i,
  /\b(coding|codebase|source code|python|java|javascript|typescript|kotlin|golang|php|sql|html|css|json|regex|next\.?js|node\.?js|react(js| native| component| app| hooks?)|npm|github|debug(ging)?|compiler?|refactor|unit tests?|stack trace|syntax error)\b/i,
  /\b(write|fix|build|make|create|review|optimi[sz]e|test|deploy)\b[^.?!\n]{0,40}\b(code|website|web ?app|web ?page|app|api|algorithm|backend|frontend|bug)\b/i,
];
export function isCode(asked: string[], lastReply: string): boolean {
  const last = asked[asked.length - 1] ?? "";
  if (CODE.some((r) => r.test(last))) return true;
  return last.length < 160 && /```/.test(lastReply) && /\b(it|this|that|now|error|fix|again|change|add|remove|line|why|still|make)\b/i.test(last);
}
