/** Other apps Leander can read from. The server holds no key: see appsServer.ts. */
export type AppId = "notion" | "slack";
export const APP_NAMES: Record<AppId, string> = { notion: "Notion", slack: "Slack" };
export interface AppState { id: AppId; connected: boolean; name: string }
export interface AppText { name: string; text: string }

/** Text read from a connected app. It is never saved with the chat, and the server sends it to the paid engines only. */
export const fromApp = (name: string) => /^(Notion|Slack): /.test(name);
/** Google text is not saved either. */
export const keepOut = (name: string) => name.startsWith("Google:") || fromApp(name);

const ASK = /\b(?:my|our|in|on|from|through|across|check|search|read|open)\s+(?:(?:my|our|the)\s+)?(notion|slack)\b(?!\s+(?:of|that)\b)/i;
/** "What did Riya say in Slack about the launch?" asks the app. "What is Notion?" and "how do I use Slack" do not. */
export function askedApp(text: string): AppId | null {
  if (text.length > 600 || /\bhow\s+(?:do|does|can|to|should)\b/i.test(text)) return null;
  return (ASK.exec(text)?.[1].toLowerCase() as AppId) ?? null;
}

const SMALL = new Set("a an the i me my we our you your it its is are was were be been do does did can could will would should have has had what whats when where who which why how say says said tell show find get give look check search read open summarize summarise summary of in on at to for from with about and or any all that this these those there page pages note notes doc docs document message messages channel please leander notion slack latest last recent up".split(" "));
/** The words worth looking for. Made only from what the person typed. */
export const wordsFor = (text: string) =>
  (text.toLowerCase().match(/[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}'’.-]*/gu) || []).map((w) => w.replace(/['’]s$|[.'’-]+$/g, "")).filter((w) => w && !SMALL.has(w)).slice(0, 8).join(" ").slice(0, 120);
