import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { modelName, type ModelId, type PlanState } from "./plans";
import { getSupabaseAdmin } from "./security";

/** Off until subscriptions open: everyone then keeps the one shared daily limit. */
export const plansOn = () => process.env.PLANS_ENABLED === "true" && Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

/** Speaks to the database as the signed-in person, so nobody can spend or see another account's answers. */
function asUser(req: NextRequest): SupabaseClient | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const key = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
  const auth = req.headers.get("authorization") || "";
  if (!url || !key || !auth) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: auth } } });
}

export async function planState(req: NextRequest): Promise<PlanState | null> {
  const { data, error } = (await asUser(req)?.rpc("my_plan")) ?? { data: null, error: true };
  return error ? null : (data as PlanState);
}

export type Spent = { ok: true; counted: boolean } | { ok: false; error: string };

/** Counts one answer. The database decides, in one step, so many requests at once can't slip past the limit. */
export async function spend(req: NextRequest, model: ModelId): Promise<Spent> {
  if (!plansOn()) return { ok: true, counted: false };
  const { data, error } = (await asUser(req)?.rpc("use_model", { which: model })) ?? { data: null, error: true };
  // If counting breaks, everyday answers still work under the shared daily limit. Zenith costs the most, so it waits.
  if (error || !data) return model === "zenith" ? { ok: false, error: "Zenith is not available right now. Try Beam." } : { ok: true, counted: false };
  if (data.ok) return { ok: true, counted: true };
  const name = modelName(model);
  return { ok: false, error: data.limit ? `You have used today's ${data.limit} ${name} ${data.limit === 1 ? "answer" : "answers"}. More tomorrow, or pick another model.` : `${name} is not part of your plan.` };
}

/** Returns an answer that never arrived. Only the server may do this. */
export async function giveBack(userId: string, model: ModelId): Promise<void> {
  try {
    await getSupabaseAdmin()?.rpc("give_back", { who: userId, which: model });
  } catch {
    // Losing one count is better than failing the reply.
  }
}
