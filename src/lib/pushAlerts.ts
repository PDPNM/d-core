import { sendNotification } from "web-push";

export interface PushAlert { id: string; title: string; endpoint: string; p256dh: string; auth: string; public_key: string; private_key: string }

const MAX_ALERTS = 500;
const HOSTS = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/, /^web\.push\.apple\.com$/];

/** Without this the route could be pointed at any address. */
export function isPushService(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

/** Returns null when the request makes no sense. Single bad entries are dropped. */
export function readAlerts(text: string): PushAlert[] | null {
  if (!text || text.length > 1_000_000) return null;
  let list: unknown;
  try {
    list = JSON.parse(text)?.alerts;
  } catch {
    return null;
  }
  if (!Array.isArray(list) || !list.length || list.length > MAX_ALERTS) return null;
  const key = (v: unknown, max: number) => typeof v === "string" && v.length <= max && /^[A-Za-z0-9_=-]+$/.test(v);
  return list.filter(
    (a): a is PushAlert =>
      Boolean(a) && typeof a.endpoint === "string" && a.endpoint.length <= 1000 && isPushService(a.endpoint) &&
      typeof a.title === "string" && a.title.length > 0 && a.title.length <= 200 &&
      key(a.id, 64) && key(a.p256dh, 120) && key(a.auth, 40) && key(a.public_key, 120) && key(a.private_key, 60)
  );
}

/** What the alert is about. Without a kind it is a reminder. */
export async function sendAlerts(alerts: PushAlert[], kind?: "job" | "job-stopped"): Promise<{ sent: number; failed: number }> {
  const results = await Promise.allSettled(
    alerts.map((a) =>
      sendNotification(
        { endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
        JSON.stringify({ id: a.id, title: a.title, kind }),
        {
          TTL: 3600,
          urgency: "high",
          timeout: 10000,
          vapidDetails: { subject: "https://doom-core.vercel.app", publicKey: a.public_key, privateKey: a.private_key },
        }
      )
    )
  );
  const sent = results.filter((r) => r.status === "fulfilled").length;
  return { sent, failed: results.length - sent };
}
