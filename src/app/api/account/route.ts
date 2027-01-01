import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { deleteUserMedia } from "@/lib/r2Storage";
import { dropFiles, jobsOf, removeJob, uploadsOf } from "@/lib/jobs";
import { checkRateLimit, fromOwnPage, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 60;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

// Deletes the caller's own account. Deliberately skips ALLOWED_EMAILS: anyone may remove their data.
export async function DELETE(req: NextRequest) {
  if (!fromOwnPage(req)) return fail("Please open Leander to use this.", 403);
  const limit = await checkRateLimit(`rl:ip:${getClientIp(req)}:account`, 5, 60);
  if (!limit.allowed) return fail("Too many requests. Please wait a minute.", 429);

  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();
  if (!url || !key) return fail("Sign-in is not configured on this server.", 503);

  const header = req.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return fail("Please sign in to continue.", 401);

  // Acts as the user, so the database itself decides which account can be deleted.
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error: userError } = await client.auth.getUser(token);
  if (userError || !data?.user) return fail("Session expired. Please sign in again.", 401);

  const jobs = await jobsOf(data.user.id).catch(() => []);
  const uploads = await uploadsOf(data.user.id).catch(() => []);
  const { error } = await client.rpc("delete_my_account");
  if (error) return fail("Account deletion is not available yet. Please contact the owner.", 500);

  try {
    await dropFiles(uploads);
    for (const j of jobs) await removeJob(j.session_id, j.files);
    await deleteUserMedia(data.user.id);
  } catch (e) {
    console.error("Media cleanup failed after account deletion", data.user.id, e);
    return NextResponse.json({ ok: true, mediaLeft: true });
  }
  return NextResponse.json({ ok: true });
}
