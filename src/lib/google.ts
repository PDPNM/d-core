import type { DayEvent } from "./brief";

/**
 * Gmail and Calendar, straight from the browser to Google. The access token lives only in
 * memory (gone on reload), is never sent to Leander's server and is never saved.
 * Needs NEXT_PUBLIC_GOOGLE_CLIENT_ID (free, from Google Cloud Console).
 */
export const GOOGLE_CLIENT_ID = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "").trim();

const CALENDAR = "https://www.googleapis.com/auth/calendar.events";
const SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  CALENDAR,
  "https://www.googleapis.com/auth/drive.readonly",
];

let token = "";
let expires = 0;
/** False when only the calendar was asked for. */
let everything = false;

export const calendarConnected = () => Boolean(token) && Date.now() < expires;
export const googleConnected = () => everything && calendarConnected();

function loadScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if ((window as any).google?.accounts?.oauth2) return resolve(); // eslint-disable-line @typescript-eslint/no-explicit-any
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load Google sign-in."));
    document.head.appendChild(s);
  });
}

export async function connectGoogle(calendarOnly = false): Promise<void> {
  if (!GOOGLE_CLIENT_ID) throw new Error("Google tools are not available yet.");
  await loadScript();
  await new Promise<void>((resolve, reject) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client = (window as any).google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: calendarOnly ? CALENDAR : SCOPES.join(" "),
      callback: (r: { access_token?: string; expires_in?: number; scope?: string; error?: string }) => {
        if (!r.access_token) return reject(new Error(r.error || "Google did not grant access."));
        token = r.access_token;
        const given = (r.scope || "").split(" ");
        everything = !calendarOnly || SCOPES.every((s) => given.includes(s));
        expires = Date.now() + (Number(r.expires_in) || 3000) * 1000;
        resolve();
      },
      error_callback: () => reject(new Error("Google sign-in was closed.")),
    });
    client.requestAccessToken();
  });
}

export function disconnectGoogle() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (token) (window as any).google?.accounts?.oauth2?.revoke(token);
  forgetGoogle();
}

/** Drops access on this page without removing the permission from the Google account. */
export function forgetGoogle() {
  token = "";
  expires = 0;
  everything = false;
}

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  if (!calendarConnected()) throw new Error("Connect Google first.");
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init.headers },
  });
  if (!res.ok) throw new Error(`Google returned ${res.status}. Reconnect and check the API is enabled.`);
  return res.json() as Promise<T>;
}

const CAL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

export async function upcomingEvents(days = 7): Promise<string> {
  const q = new URLSearchParams({
    timeMin: new Date().toISOString(),
    timeMax: new Date(Date.now() + days * 86400000).toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "25",
  });
  const data = await api<{ items?: Array<{ summary?: string; location?: string; start?: { dateTime?: string; date?: string } }> }>(`${CAL}?${q}`);
  const lines = (data.items || []).map((e) => {
    const when = e.start?.dateTime ? new Date(e.start.dateTime).toLocaleString("en-IN") : `${e.start?.date} (all day)`;
    return `- ${when}: ${e.summary || "(no title)"}${e.location ? ` @ ${e.location}` : ""}`;
  });
  return lines.join("\n") || "No events in this period.";
}

/** What is left on the calendar today. */
export async function todaysEvents(): Promise<DayEvent[]> {
  const now = new Date();
  const q = new URLSearchParams({
    timeMin: now.toISOString(),
    timeMax: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "20",
    fields: "items(summary,status,start,attendees(self,responseStatus))",
  });
  const data = await api<{ items?: Array<{ summary?: string; status?: string; start?: { dateTime?: string; date?: string }; attendees?: Array<{ self?: boolean; responseStatus?: string }> }> }>(`${CAL}?${q}`);
  return (data.items || [])
    .filter((e) => e.status !== "cancelled" && !e.attendees?.some((a) => a.self && a.responseStatus === "declined"))
    .map((e) => ({ title: (e.summary || "Busy").slice(0, 120), start: e.start?.dateTime ? new Date(e.start.dateTime).toISOString() : null }));
}

export async function unreadMail(max = 10): Promise<string> {
  const base = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
  const list = await api<{ messages?: Array<{ id: string }> }>(`${base}?q=is:unread+in:inbox&maxResults=${max}`);
  const rows = await Promise.all(
    (list.messages || []).map(async (m) => {
      const d = await api<{ snippet?: string; payload?: { headers?: Array<{ name: string; value: string }> } }>(
        `${base}/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`
      );
      const h = (n: string) => d.payload?.headers?.find((x) => x.name === n)?.value || "";
      return `- From: ${h("From")}\n  Subject: ${h("Subject")}\n  Date: ${h("Date")}\n  Preview: ${d.snippet || ""}`;
    })
  );
  return rows.join("\n") || "No unread mail.";
}

export async function addReminder(title: string, when: Date): Promise<void> {
  await api(CAL, {
    method: "POST",
    body: JSON.stringify({
      summary: title,
      start: { dateTime: when.toISOString() },
      end: { dateTime: new Date(when.getTime() + 15 * 60000).toISOString() },
      reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 0 }] },
    }),
  });
}

/** Text of the newest Google Doc, Sheet (as CSV) or plain-text file whose name contains `name`. */
export async function driveFile(name: string): Promise<{ name: string; text: string }> {
  const safe = name.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const kinds = ["application/vnd.google-apps.document", "application/vnd.google-apps.spreadsheet", "text/plain"];
  const q = new URLSearchParams({
    q: `name contains '${safe}' and trashed = false and (${kinds.map((k) => `mimeType = '${k}'`).join(" or ")})`,
    orderBy: "modifiedTime desc",
    pageSize: "1",
    fields: "files(id,name,mimeType)",
  });
  const base = "https://www.googleapis.com/drive/v3/files";
  const file = (await api<{ files?: Array<{ id: string; name: string; mimeType: string }> }>(`${base}?${q}`)).files?.[0];
  if (!file) throw new Error("No Doc, Sheet or text file with that name.");
  const id = encodeURIComponent(file.id);
  const url = file.mimeType === "text/plain"
    ? `${base}/${id}?alt=media`
    : `${base}/${id}/export?mimeType=${file.mimeType.endsWith("spreadsheet") ? "text/csv" : "text/plain"}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Google returned ${res.status}.`);
  return { name: file.name, text: (await res.text()).slice(0, 18000) };
}
