import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import type { AppId } from "./apps";
import { claudeKey } from "./claude";
import { plansOn } from "./usage";

/**
 * Notion and Slack, read only. The key an app gives us is locked with AES and kept in a cookie on the person's own
 * device: never in the database, never in the page, and useless to another account or without the server's secret.
 */
const env = (name: string) => (process.env[name] || "").trim();
const KEYS: Record<AppId, () => { id: string; secret: string }> = {
  notion: () => ({ id: env("NOTION_CLIENT_ID"), secret: env("NOTION_CLIENT_SECRET") }),
  slack: () => ({ id: env("SLACK_CLIENT_ID"), secret: env("SLACK_CLIENT_SECRET") }),
};
/** Public and private channels the person is in. Direct messages are left out on purpose. */
const SLACK_MAY = "search:read.public,search:read.private";
const NOTION = "https://api.notion.com/v1";
const MOST = 18000;

export const isApp = (v: unknown): v is AppId => v === "notion" || v === "slack";
/** Only with the paid engine: free engines may train on what they read, and this is other people's writing too. */
export const offered = (): AppId[] => (plansOn() && claudeKey() ? (["notion", "slack"] as const).filter((a) => KEYS[a]().id && KEYS[a]().secret) : []);

interface Key { token: string; refresh?: string; name: string }

const lockFor = (app: AppId, use: string) => Buffer.from(hkdfSync("sha256", KEYS[app]().secret, "leander-apps", `${app} ${use}`, 32));
function lock(app: AppId, use: string, value: object): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", lockFor(app, use), iv);
  const body = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}
function unlock<T>(app: AppId, use: string, text: string | undefined): T | null {
  if (!text || text.length > 4000 || !KEYS[app]().secret) return null;
  try {
    const raw = Buffer.from(text, "base64url");
    const d = createDecipheriv("aes-256-gcm", lockFor(app, use), raw.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8")) as T;
  } catch {
    return null;
  }
}

const jar = (app: AppId) => `leander_${app}`;
const pass = (app: AppId) => `leander_${app}_start`;
const safe = { httpOnly: true, secure: process.env.NODE_ENV === "production", path: "/api/apps" } as const;

export const keyOf = (req: NextRequest, app: AppId, userId: string) => unlock<Key>(app, `key ${userId}`, req.cookies.get(jar(app))?.value);
export const saveKey = (res: NextResponse, app: AppId, userId: string, key: Key) =>
  res.cookies.set(jar(app), lock(app, `key ${userId}`, key), { ...safe, sameSite: "strict", maxAge: 90 * 86400 });
export const dropKey = (res: NextResponse, app: AppId) => res.cookies.set(jar(app), "", { ...safe, sameSite: "strict", maxAge: 0 });

const backTo = (req: NextRequest) => `${req.nextUrl.origin}/api/apps/back`;

/** Where to send the person, and a pass that ties the answer to this browser and this account. */
export function begin(req: NextRequest, app: AppId, userId: string): { url: string; keep: (res: NextResponse) => void } {
  const state = `${app}.${randomBytes(24).toString("base64url")}`;
  const q = new URLSearchParams({ client_id: KEYS[app]().id, redirect_uri: backTo(req), state });
  if (app === "notion") {
    q.set("response_type", "code");
    q.set("owner", "user");
  } else q.set("user_scope", SLACK_MAY);
  const url = `${app === "notion" ? `${NOTION}/oauth/authorize` : "https://slack.com/oauth/v2/authorize"}?${q}`;
  const held = lock(app, "start", { state, userId, until: Date.now() + 600000 });
  // Lax, because the app sends the person back from its own website.
  return { url, keep: (res) => void res.cookies.set(pass(app), held, { ...safe, sameSite: "lax", maxAge: 600 }) };
}

/** The person came back from the app. Null when the pass does not fit: nothing is exchanged then. */
export async function finish(req: NextRequest): Promise<{ app: AppId; userId: string; key: Key } | null> {
  const state = req.nextUrl.searchParams.get("state") || "";
  const code = req.nextUrl.searchParams.get("code") || "";
  const app = state.split(".")[0];
  if (!isApp(app) || !offered().includes(app) || !code || code.length > 2000) return null;
  const held = unlock<{ state: string; userId: string; until: number }>(app, "start", req.cookies.get(pass(app))?.value);
  if (!held || held.state !== state || held.until < Date.now()) return null;
  const key = await trade(app, { grant_type: "authorization_code", code, redirect_uri: backTo(req) });
  return key ? { app, userId: held.userId, key } : null;
}
export const endPass = (res: NextResponse) => (["notion", "slack"] as const).forEach((a) => res.cookies.set(pass(a), "", { ...safe, sameSite: "lax", maxAge: 0 }));

const notionSelf = () => ({ Authorization: `Basic ${Buffer.from(`${KEYS.notion().id}:${KEYS.notion().secret}`).toString("base64")}`, "Content-Type": "application/json", "Notion-Version": "2025-09-03" });

async function trade(app: AppId, ask: Record<string, string>, before?: Key): Promise<Key | null> {
  try {
    if (app === "notion") {
      const res = await fetch(`${NOTION}/oauth/token`, { method: "POST", headers: notionSelf(), body: JSON.stringify(ask), signal: AbortSignal.timeout(10000) });
      const d = res.ok ? await res.json() : null;
      return d?.access_token ? { token: d.access_token, refresh: d.refresh_token || undefined, name: String(d.workspace_name || before?.name || "").slice(0, 80) } : null;
    }
    const res = await fetch("https://slack.com/api/oauth.v2.access", { method: "POST", body: new URLSearchParams({ ...ask, client_id: KEYS.slack().id, client_secret: KEYS.slack().secret }), signal: AbortSignal.timeout(10000) });
    const d = await res.json();
    // A first sign-in puts the person's key under authed_user. A renewed one comes at the top.
    const from = d?.authed_user?.access_token ? d.authed_user : ask.grant_type === "refresh_token" ? d : null;
    return d?.ok && from?.access_token ? { token: from.access_token, refresh: from.refresh_token || undefined, name: String(d.team?.name || before?.name || "").slice(0, 80) } : null;
  } catch {
    return null;
  }
}
export const renew = (app: AppId, key: Key) => (key.refresh ? trade(app, { grant_type: "refresh_token", refresh_token: key.refresh }, key) : Promise.resolve(null));

/** Ends Leander's access at the app itself. */
export async function revoke(app: AppId, key: Key): Promise<void> {
  const signal = AbortSignal.timeout(6000);
  await (app === "notion"
    ? fetch(`${NOTION}/oauth/revoke`, { method: "POST", headers: notionSelf(), body: JSON.stringify({ token: key.token }), signal })
    : fetch("https://slack.com/api/auth.revoke", { method: "POST", headers: { Authorization: `Bearer ${key.token}` }, signal })
  ).catch(() => {});
}

/** The key no longer works, so it is worth renewing or asking the person to connect again. */
export class Ended extends Error {}
const busy = (app: string) => new Error(`${app} is busy. Please try again in a minute.`);

async function notion<T>(key: Key, path: string, body?: object): Promise<T> {
  const res = await fetch(`${NOTION}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${key.token}`, "Notion-Version": "2025-09-03", "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  }).catch(() => { throw new Error("Notion is not answering. Please try again."); });
  if (res.status === 401) throw new Ended();
  if (res.status === 429) throw busy("Notion");
  if (res.status === 404 || res.status === 403) throw new Error("Leander can't open that page. Share it with Leander in Notion first.");
  if (!res.ok) throw new Error("Notion could not do that. Please try again.");
  return res.json() as Promise<T>;
}

export interface Page { id: string; title: string; edited: string }
interface RawPage { id?: string; last_edited_time?: string; properties?: Record<string, { type?: string; title?: { plain_text?: string }[] }> }

/** Notion looks at titles only, so a question that finds nothing is tried again with its longest word. */
export async function notionFind(key: Key, words: string): Promise<Page[]> {
  const look = async (query: string) => {
    const d = await notion<{ results?: RawPage[] }>(key, "/search", { ...(query ? { query } : { sort: { timestamp: "last_edited_time", direction: "descending" } }), filter: { property: "object", value: "page" }, page_size: 8 });
    return (d.results || []).filter((p) => p.id).map((p) => ({
      id: p.id!,
      title: (Object.values(p.properties || {}).find((x) => x?.type === "title")?.title || []).map((t) => t.plain_text || "").join("").slice(0, 120) || "Untitled",
      edited: String(p.last_edited_time || "").slice(0, 10),
    }));
  };
  const got = await look(words);
  const longest = words.split(/\s+/).sort((a, b) => b.length - a.length)[0];
  return got.length || !longest || longest === words ? got : look(longest);
}

export async function notionRead(key: Key, id: string, room = MOST): Promise<string> {
  const d = await notion<{ markdown?: string; truncated?: boolean }>(key, `/pages/${encodeURIComponent(id)}/markdown`);
  const text = String(d.markdown || "").trim();
  return (text.slice(0, room) || "This page is empty.") + (d.truncated || text.length > room ? "\n\n[The page is longer. Only this part was read.]" : "");
}

export async function slackFind(key: Key, words: string): Promise<string> {
  const res = await fetch("https://slack.com/api/assistant.search.context", {
    method: "POST",
    headers: { Authorization: `Bearer ${key.token}` },
    body: new URLSearchParams({ query: words, channel_types: "public_channel,private_channel", content_types: "messages", limit: "20" }),
    signal: AbortSignal.timeout(12000),
  }).catch(() => { throw new Error("Slack is not answering. Please try again."); });
  if (res.status === 429) throw busy("Slack");
  const d = await res.json().catch(() => null);
  if (!d?.ok) {
    if (/^(invalid_auth|not_authed|account_inactive|token_(revoked|expired))$/.test(d?.error)) throw new Ended();
    if (d?.error === "ratelimited") throw busy("Slack");
    throw new Error("Slack did not allow this search. Your workspace may need to approve Leander.");
  }
  let room = MOST;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((d.results?.messages || []) as any[]).flatMap((m) => {
    const at = Number(m.message_ts) ? new Date(Number(m.message_ts) * 1000).toISOString().slice(0, 16).replace("T", " ") : "";
    const line = `#${m.channel_name || "channel"}, ${m.author_name || "someone"}, ${at} UTC: ${String(m.content || "").slice(0, 1500)}${m.permalink ? `\n${m.permalink}` : ""}`;
    room -= line.length;
    return room > 0 ? [line] : [];
  }).join("\n\n");
}
