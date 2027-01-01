import { NextRequest, NextResponse } from "next/server";
import { claudeKey } from "@/lib/claude";
import { closeJob, knowsNow, type Job } from "@/lib/jobAlerts";
import { capCost, checkProject, dropFiles, goOn, isProjectKey, jobFile, lookIn, readRepo, removeJob, startJob, stopJob, uploadPiece, type JobModel, type SentFile } from "@/lib/jobs";
import { getSupabaseAdmin, protectApiRoute } from "@/lib/security";
import { planState, plansOn, settle, spend } from "@/lib/usage";

export const runtime = "nodejs";
export const maxDuration = 60;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const PIECE = 4_000_000;
const MAX_BYTES = 30_000_000;
const MAX_PIECES = 20;
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// Looking in happens every few seconds, so it has its own limit and never uses up the one for starting.
async function enter(req: NextRequest, perMinute: number) {
  const guard = await protectApiRoute(req, `job-${req.method.toLowerCase()}`, perMinute, req.method !== "GET");
  if (!guard.ok) return { no: fail(guard.error, guard.status) };
  const db = getSupabaseAdmin();
  if (!plansOn() || !claudeKey() || !db) return { no: fail("Jobs are not open yet.", 404) };
  return { userId: guard.userId, db };
}
type Db = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

/** Only ever the caller's own job. */
async function mine(db: Db, userId: string, id: unknown): Promise<Job | null> {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  const { data } = await db.from("jobs").select("*").eq("id", id).eq("user_id", userId).maybeSingle();
  return data as Job | null;
}

/** Takes this person's waiting files out of the list, so each is used once. Null when one is missing or not theirs. */
async function claim(db: Db, userId: string, raw: string): Promise<SentFile[] | null> {
  let list: SentFile[];
  try {
    list = (JSON.parse(raw || "[]") as SentFile[]).map((f) => ({ name: String(f.name), ids: f.ids.map(String) }));
  } catch {
    return null;
  }
  const ids = list.flatMap((f) => f.ids);
  if (!ids.length) return list.length ? null : [];
  if (list.length > 10 || ids.length > MAX_PIECES || list.some((f) => !f.ids.length) || new Set(ids).size !== ids.length) return null;
  const { data } = await db.from("job_uploads").delete().eq("user_id", userId).in("file_id", ids).select("file_id, size");
  if (data?.length === ids.length && data.reduce((n, r) => n + r.size, 0) <= MAX_BYTES) return list;
  await dropFiles((data ?? []).map((r) => r.file_id));
  return null;
}

export async function GET(req: NextRequest) {
  const e = await enter(req, 60);
  if (e.no) return e.no;
  const q = req.nextUrl.searchParams;
  if (!q.has("id")) {
    const { data, error } = await e.db.from("jobs").select("id, title, open, created_at").eq("user_id", e.userId).order("created_at", { ascending: false }).limit(30);
    return error ? fail("Could not load your jobs.", 500) : NextResponse.json({ jobs: data }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const job = await mine(e.db, e.userId, q.get("id"));
  if (!job) return fail("This job is gone.", 404);
  try {
    const file = q.get("file");
    if (file) {
      const f = await jobFile(job.session_id, file);
      if (!f) return fail("This file is gone.", 404);
      // Always a download: a page made by a job must never run as part of Leander.
      return new Response(f.body.body, { headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, "Cache-Control": "private, no-store" } });
    }
    const { cents, ...view } = await lookIn(job.session_id, job.message);
    if (view.done) {
      // Whoever is looking needs no alert.
      await knowsNow(e.db, job.id);
      await closeJob(e.db, job, cents);
    }
    return NextResponse.json({ id: job.id, title: job.title, ...view }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("Job check failed", (err as { status?: number })?.status ?? "");
    return fail("Could not check on this job. It keeps going.", 502);
  }
}

/** One file, or a piece of a bigger one, sent before the job starts. */
export async function PUT(req: NextRequest) {
  const e = await enter(req, 40);
  if (e.no) return e.no;
  if (Number(req.headers.get("content-length")) > PIECE) return fail("This piece is too big.", 413);
  const plan = await planState(e.userId);
  if (!plan?.plans.find((p) => p.plan === plan.plan)?.models.includes("job")) return fail("Your plan does not include jobs.", 403);
  const { data: waiting, error: unread } = await e.db.from("job_uploads").select("size").eq("user_id", e.userId);
  if (unread) return fail("Could not take the file. Please try again.", 500);
  const bytes = await req.arrayBuffer().catch(() => null);
  if (!bytes || bytes.byteLength > PIECE) return fail("This piece is too big.", 413);
  // Room for one full job waiting, and one more try of it.
  if (waiting.length >= MAX_PIECES * 2 || waiting.reduce((n, r) => n + r.size, 0) + bytes.byteLength > MAX_BYTES * 2) return fail("Too many files are waiting. Try again tomorrow.", 429);
  let id = "";
  try {
    id = await uploadPiece(bytes);
    const { error } = await e.db.from("job_uploads").insert({ file_id: id, user_id: e.userId, size: bytes.byteLength });
    if (error) throw error;
    return NextResponse.json({ id });
  } catch {
    if (id) await dropFiles([id]);
    return fail("Could not take the file. Please try again.", 502);
  }
}

export async function POST(req: NextRequest) {
  const e = await enter(req, 12);
  if (e.no) return e.no;
  if (Number(req.headers.get("content-length")) > 200_000) return fail("This is too long.", 413);
  const form = await req.formData().catch(() => null);
  if (!form) return fail("Could not read the request.", 400);

  const old = form.has("id") ? await mine(e.db, e.userId, form.get("id")) : null;
  if (form.has("id") && !old) return fail("This job is gone.", 404);
  if (old && form.get("stop")) {
    await stopJob(old.session_id).catch(() => {});
    return NextResponse.json({ ok: true });
  }

  const task = String(form.get("task") ?? "").trim().slice(0, 8000);
  if (!task) return fail("Say what the job is.", 400);
  const model: JobModel = old ? old.model : form.get("model") === "halo" ? "halo" : "lumen";
  const link = String(form.get("link") ?? "").trim();
  const repo = link ? readRepo(link) : null;
  if (link && !repo) return fail("That is not a GitHub project link.", 400);
  const key = repo ? String(form.get("key") ?? "").trim() || null : null;
  if (key && !isProjectKey(key)) return fail("Use a key made for this project only. It starts with github_pat_.", 400);
  if (old?.open) return fail("This job is still going. Wait for it, or stop it first.", 409);
  const project = repo ? { repo, key } : null;
  const wrong = !old && project ? await checkProject(project) : null;
  if (wrong) return fail(wrong, 400);
  const files = old ? [] : await claim(e.db, e.userId, String(form.get("uploads") ?? ""));
  if (!files) return fail("The files did not arrive. Please try again. Up to 10 files, 30 MB in all.", 400);

  const spent = await spend(e.userId, "job", capCost(model));
  if (!spent.ok) {
    await dropFiles(files.flatMap((f) => f.ids));
    return fail(spent.error, 429);
  }
  if (old) {
    try {
      const { message, base } = await goOn(old.session_id, task, model);
      const { error } = await e.db.rpc("reopen_job", { job: old.id, held: spent.hold, day: spent.day, msg: message, so_far: base });
      // The work has started. If saving failed, what was set aside simply stays counted.
      if (error) console.error("Could not save a job's next round");
      return NextResponse.json({ id: old.id });
    } catch {
      await settle(e.userId, spent, 0);
      return fail("Could not go on with this job. Start a new one.", 502);
    }
  }
  let started: Awaited<ReturnType<typeof startJob>>;
  try {
    started = await startJob(task, model, files, project);
  } catch (err) {
    console.error("Job start failed", (err as { status?: number })?.status ?? "");
    await settle(e.userId, spent, 0);
    return fail("Could not start the job. Please try again.", 502);
  }
  const { data, error } = await e.db.from("jobs").insert({ user_id: e.userId, session_id: started.session, title: task.split("\n")[0].slice(0, 80), model, hold: spent.hold, on_day: spent.day, files: started.files }).select("id").single();
  if (error) {
    // Without a record nobody could see it, so it is stopped. It may have cost something already: that stays counted.
    await removeJob(started.session, started.files).catch(() => {});
    return fail("Could not save the job. Please try again.", 500);
  }
  return NextResponse.json({ id: data.id });
}

export async function DELETE(req: NextRequest) {
  const e = await enter(req, 20);
  if (e.no) return e.no;
  const job = await mine(e.db, e.userId, req.nextUrl.searchParams.get("id"));
  if (!job) return NextResponse.json({ ok: true });
  try {
    if (job.open) {
      const now = await lookIn(job.session_id, job.message).catch(() => null);
      // Deleting a job that is still going does not give money back, or that would be a way to pay less.
      if (now?.done) await closeJob(e.db, job, now.cents);
    }
    await removeJob(job.session_id, job.files);
  } catch {
    return fail("Could not delete this job yet. Try again in a minute.", 502);
  }
  const { error } = await e.db.from("jobs").delete().eq("id", job.id).eq("user_id", e.userId);
  return error ? fail("Could not delete this job.", 500) : NextResponse.json({ ok: true });
}
