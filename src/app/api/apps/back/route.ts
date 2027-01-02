import { NextRequest, NextResponse } from "next/server";
import { APP_NAMES } from "@/lib/apps";
import { endPass, finish, saveKey } from "@/lib/appsServer";
import { checkRateLimit, getClientIp } from "@/lib/security";

export const runtime = "nodejs";

/** Notion or Slack sends the person back here, so the request comes from another website. What protects it is the
 * locked pass from /api/apps: without one made in this browser, in the last ten minutes, nothing happens. */
export async function GET(req: NextRequest) {
  const limit = await checkRateLimit(`rl:ip:${getClientIp(req)}:apps-back`, 20, 60);
  const done = limit.allowed ? await finish(req) : null;
  const say = done ? `${APP_NAMES[done.app]} is connected.` : "It was not connected. Please try again from Leander.";
  const res = new NextResponse(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Leander</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:12px;padding:24px;text-align:center;font:17px system-ui;background:#050811;color:#eaf0ff}a{color:#8fb0ff}</style><p>${say}</p><a href="/">Back to Leander</a><script>new BroadcastChannel("leander-apps").postMessage(${Boolean(done)});setTimeout(()=>window.close(),${done ? 600 : 2500})</script></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } }
  );
  if (done) saveKey(res, done.app, done.userId, done.key);
  endPass(res);
  return res;
}
