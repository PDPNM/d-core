import { NextRequest, NextResponse } from "next/server";
import { claudeKey } from "@/lib/claude";
import { closeJob, knowsNow, type Job } from "@/lib/jobAlerts";
import { dropFiles, lookIn } from "@/lib/jobs";
import { readAlerts, sendAlerts } from "@/lib/pushAlerts";
import { checkRateLimit, getClientIp, getSupabaseAdmin } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 60;

// Called by the database once a minute while a job runs. Anyone else may call it too: it takes nothing from the
// caller, tells them nothing, and the database hands out each job at most every 25 seconds.
export async function POST(req: NextRequest) {
  const limit = await checkRateLimit(`rl:ip:${getClientIp(req)}:job-done`, 10, 60);
  if (!limit.allowed) return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  const db = getSupabaseAdmin();
  if (!db || !claudeKey()) return NextResponse.json({ ok: true });

  const { data } = await db.rpc("jobs_to_check");
  await Promise.allSettled(((data ?? []) as Job[]).map(async (job) => {
    const view = await lookIn(job.session_id, job.message);
    if (!view.done) return;
    const first = await knowsNow(db, job.id);
    await closeJob(db, job, view.cents);
    if (!first) return;
    const { data: devices } = await db.from("push_devices").select("endpoint, p256dh, auth, public_key, private_key").eq("user_id", job.user_id).order("seen_at", { ascending: false }).limit(5);
    const alerts = readAlerts(JSON.stringify({ alerts: (devices ?? []).map((d) => ({ ...d, id: job.id, title: job.title })) }));
    if (alerts) await sendAlerts(alerts, view.end === "finished" ? "job" : "job-stopped");
  }));

  const { data: old } = await db.from("job_uploads").delete().lt("created_at", new Date(Date.now() - 86_400_000).toISOString()).select("file_id");
  if (old?.length) await dropFiles(old.map((r) => r.file_id));
  return NextResponse.json({ ok: true });
}
