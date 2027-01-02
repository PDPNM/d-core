import { NextRequest, NextResponse } from "next/server";
import { APP_NAMES, wordsFor, type AppId } from "@/lib/apps";
import { begin, dropKey, Ended, isApp, keyOf, notionFind, notionRead, offered, renew, revoke, saveKey, slackFind } from "@/lib/appsServer";
import { fromOwnPage, protectApiRoute, verifyRequestAuth } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 45;

const fail = (error: string, status: number, more: object = {}) => NextResponse.json({ error, ...more }, { status });
const quiet = { headers: { "Cache-Control": "private, no-store" } };

/** Which apps there are, and which are connected on this device. */
export async function GET(req: NextRequest) {
  if (!fromOwnPage(req)) return fail("Please open Leander to use this.", 403);
  const apps = offered();
  if (!apps.length) return NextResponse.json({ apps: [] }, quiet);
  const auth = await verifyRequestAuth(req);
  if (!auth.ok) return fail(auth.error, auth.status);
  return NextResponse.json({ apps: apps.map((id) => { const key = keyOf(req, id, auth.userId); return { id, connected: Boolean(key), name: key?.name || "" }; }) }, quiet);
}

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "apps", 20);
  if (!guard.ok) return fail(guard.error, guard.status);
  const body = await req.json().catch(() => null);
  const app: unknown = body?.app;
  if (!isApp(app) || !offered().includes(app)) return fail("This app is not available.", 404);

  if (body.do === "start") {
    const { url, keep } = begin(req, app, guard.userId);
    const res = NextResponse.json({ url }, quiet);
    keep(res);
    return res;
  }

  const run = work(app, body);
  if (!run) return fail("Say what to look for.", 400);
  let key = keyOf(req, app, guard.userId);
  if (!key) return fail(`Connect ${APP_NAMES[app]} first.`, 409, { ended: true });
  try {
    try {
      return NextResponse.json(await run(key), quiet);
    } catch (e) {
      const fresh = e instanceof Ended ? await renew(app, key) : null;
      if (!fresh) throw e;
      key = fresh;
      // Saved even if the second try fails: the old key may have stopped working.
      const out = await run(key).then((d) => NextResponse.json(d, quiet), (err) => { if (err instanceof Ended) throw err; return fail(err.message, 502); });
      saveKey(out, app, guard.userId, key);
      return out;
    }
  } catch (e) {
    if (!(e instanceof Ended)) return fail(e instanceof Error ? e.message : "Something went wrong.", 502);
    const res = fail(`Leander can't open ${APP_NAMES[app]} any more. Connect it again.`, 409, { ended: true });
    dropKey(res, app);
    return res;
  }
}

type Key = NonNullable<ReturnType<typeof keyOf>>;
function work(app: AppId, body: { do?: unknown; text?: unknown; id?: unknown; title?: unknown }): ((key: Key) => Promise<object>) | null {
  const typed = typeof body.text === "string" ? body.text.slice(0, 600) : "";
  const words = wordsFor(typed);
  if (app === "slack") {
    const query = words || typed.trim();
    if (body.do !== "ask" || !query) return null;
    return async (key) => ({ files: [{ name: `Slack: ${query}`.slice(0, 80), text: (await slackFind(key, query)) || "Nothing was found in Slack for this." }] });
  }
  if (body.do === "find") return async (key) => ({ pages: await notionFind(key, words || typed.trim()) });
  if (body.do === "read") {
    const id = String(body.id || "");
    if (!/^[0-9a-f-]{32,36}$/i.test(id)) return null;
    return async (key) => ({ files: [{ name: `Notion: ${String(body.title || "page").slice(0, 80)}`, text: await notionRead(key, id) }] });
  }
  if (body.do !== "ask") return null;
  return async (key) => {
    const pages = (await notionFind(key, words)).slice(0, 2);
    if (!pages.length) return { files: [{ name: "Notion: no page found", text: "No Notion page with these words in its title is shared with Leander. Pages must be shared with Leander in Notion to be found." }] };
    return { files: await Promise.all(pages.map(async (p) => ({ name: `Notion: ${p.title}`, text: await notionRead(key, p.id, 9000) }))) };
  };
}

/** One app: ends the access there too. No app named: only forgets the keys on this device, as when signing out. */
export async function DELETE(req: NextRequest) {
  if (!fromOwnPage(req)) return fail("Please open Leander to use this.", 403);
  const app = req.nextUrl.searchParams.get("app");
  const res = NextResponse.json({ ok: true }, quiet);
  if (!app) {
    dropKey(res, "notion");
    dropKey(res, "slack");
    return res;
  }
  if (!isApp(app)) return fail("This app is not available.", 404);
  const auth = await verifyRequestAuth(req);
  if (!auth.ok) return fail(auth.error, auth.status);
  const key = keyOf(req, app, auth.userId);
  if (key) await revoke(app, key);
  dropKey(res, app);
  return res;
}
