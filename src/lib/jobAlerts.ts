import type { SupabaseClient } from "@supabase/supabase-js";
import { CENT, type JobModel } from "./jobs";

export interface Job { id: string; user_id: string; session_id: string; title: string; model: JobModel; message: string | null; base: number; open: boolean; files: string[] }

/** Gives back what was set aside and not used. The database does it once, even when two devices look at the same moment. */
export async function closeJob(db: SupabaseClient, job: Job, cents: number) {
  if (!job.open || !Number.isFinite(cents)) return;
  const { error } = await db.rpc("close_job", { job: job.id, cost: Math.ceil(Math.max(0, cents - job.base) * CENT) });
  if (error) console.error("Could not settle a job");
}

/** Marks that someone knows the job is finished. True for the first caller only, so there is never a second alert. */
export async function knowsNow(db: SupabaseClient, id: string): Promise<boolean> {
  const { data } = await db.from("jobs").update({ check_until: null }).eq("id", id).not("check_until", "is", null).select("id");
  return Boolean(data?.length);
}
