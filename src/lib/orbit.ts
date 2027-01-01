import { clockOf, nextTime, readRepeat, repeatLabel } from "./repeat";

/** Things in the orbit: reminders and pinned chats. The closer the ring, the sooner it needs you. */
export interface OrbitItem {
  id: string;
  title: string;
  /** ISO time, or null when no time is set. */
  due: string | null;
  /** How it repeats (see repeat.ts), or missing when it happens once. */
  repeat?: string | null;
  /** The chat this belongs to, if it came from one. */
  thread_id: string | null;
  created_at: string;
}

const HOUR = 3600000;
const DAY = 24 * HOUR;
export const TITLE_MAX = 160;

/** 0 is the inner ring. */
export function ringOf(due: string | null, now: number): number {
  if (!due) return 3;
  const left = Date.parse(due) - now;
  if (left <= HOUR) return 0;
  const d = new Date(now);
  // Tomorrow morning is not "today", even late at night.
  if (left <= 12 * HOUR && now + left < new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 5).getTime()) return 1;
  return left <= 6 * DAY ? 2 : 3;
}

const at = (base: Date, days: number, h: number, m = 0) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, h, m);

/** What dropping something on a ring sets. */
export const RING_TARGETS: { label: string; due: (now: Date) => Date }[] = [
  { label: "In 1 hour", due: (n) => new Date(n.getTime() + HOUR) },
  { label: "In 3 hours", due: (n) => new Date(n.getTime() + 3 * HOUR) },
  { label: "Tomorrow", due: (n) => at(n, 1, 9) },
  { label: "Next week", due: (n) => at(n, 7, 9) },
];

const clock = (d: Date) => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();

export function whenLabel(due: string | null, nowMs: number): string {
  if (!due) return "No time set";
  const d = new Date(due);
  const left = d.getTime() - nowMs;
  if (left < -HOUR) return "Overdue";
  if (left <= 0) return "Now";
  if (left < HOUR) return `In ${Math.max(1, Math.round(left / 60000))} min`;
  const now = new Date(nowMs);
  if (d < at(now, 1, 0)) return `Today, ${clock(d)}`;
  if (d < at(now, 2, 0)) return `Tomorrow, ${clock(d)}`;
  if (d < at(now, 7, 0)) return `${d.toLocaleDateString("en-IN", { weekday: "short" })}, ${clock(d)}`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() && { year: "numeric" }) });
}

const WEEK = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const UNITS: Record<string, number> = { min: 60000, hour: HOUR, hr: HOUR, day: DAY, week: 7 * DAY };
const PARTS: Record<string, number> = { morning: 9, noon: 12, afternoon: 15, evening: 18, tonight: 20, night: 20 };

export interface Parsed { title: string; due: Date | null; repeat: string | null }

/** Reads "gym every Monday at 7am" or "pay rent tomorrow at 5pm". Runs on the device; nothing is sent. */
export function parseWhen(text: string, now = new Date()): Parsed {
  const found = readRepeat(text.replace(/\s+/g, " ").trim(), now);
  if (!found) return { ...parseOnce(text, now), repeat: null };
  let once = parseOnce(found.rest, now);
  if (!once.due) once = parseOnce(`${found.rest} ${found.dated ? "today at 9am" : ""}`, now);
  const day = once.due ?? now;
  const rule = found.dated ? `year:${day.getMonth() + 1}-${day.getDate()}` : found.rule;
  const repeat = `${rule}@${once.due ? clockOf(once.due) : "09:00"}`;
  return { title: once.title, due: nextTime(repeat, now.getTime()), repeat };
}

/** "Every Mon, next Tomorrow, 7:00 am" */
export const fullLabel = (item: { due: string | null; repeat?: string | null }, now: number) =>
  item.repeat ? `${repeatLabel(item.repeat)}, next ${whenLabel(item.due, now).replace(/^(Today|Tomorrow|In)/, (w) => w.toLowerCase())}` : whenLabel(item.due, now);

function parseOnce(text: string, now: Date): { title: string; due: Date | null } {
  let rest = ` ${text.replace(/\s+/g, " ").trim()} `;
  const take = (re: RegExp): RegExpMatchArray | null => {
    const m = rest.match(re);
    if (m) rest = rest.replace(m[0], " ");
    return m;
  };
  const done = (due: Date | null) => ({
    title: rest.replace(/\s+/g, " ").trim().replace(/^(?:to|that|about)\s+/i, "").replace(/(?:\s+(?:at|on|by|in|to|please))+$/i, "").replace(/[\s,.!?]+$/, "").slice(0, TITLE_MAX),
    due,
  });

  const span = take(/\s(?:in|after)\s+(an?|half an|\d{1,3})\s+(min|hour|hr|day|week)(?:ute)?s?(?=[\s,.!?])/i);
  if (span) {
    const n = /^half/i.test(span[1]) ? 0.5 : /^a/i.test(span[1]) ? 1 : Number(span[1]);
    return done(new Date(now.getTime() + n * UNITS[span[2].toLowerCase()]));
  }

  // Time of day
  const beforeTime = rest;
  let hour: number | null = null;
  let minute = 0;
  let vague = false;
  const exact = take(/\s(?:at\s+|by\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)(?=[\s,.!?])/i);
  const plain = exact ? null : take(/\s(?:at|by)\s+(\d{1,2})(?::(\d{2}))?(?=[\s,.!?])(?!\s+(?:min|hour|day|week))/i) || take(/\s()([01]?\d|2[0-3]):([0-5]\d)(?=[\s,.!?])/);
  if (exact && Number(exact[1]) >= 1 && Number(exact[1]) <= 12) {
    hour = (Number(exact[1]) % 12) + (/^p/i.test(exact[3]) ? 12 : 0);
    minute = Number(exact[2] || 0);
  } else if (plain) {
    const [h, m] = plain[1] ? [plain[1], plain[2]] : [plain[2], plain[3]];
    if (Number(h) < 24) {
      hour = Number(h);
      minute = Number(m || 0);
      vague = hour >= 1 && hour <= 12;
    }
  }
  if (hour === null || minute > 59) {
    hour = null;
    minute = 0;
    rest = beforeTime;
  }

  // Day
  let day: Date | null = null;
  let part: number | null = null;
  let weekday = false;
  if (take(/\sday after tomorrow(?=[\s,.!?])/i)) day = at(now, 2, 0);
  else if (take(/\s(?:tomorrow|tmrw|tmr)(?=[\s,.!?])/i)) day = at(now, 1, 0);
  else if (take(/\snext week(?=[\s,.!?])/i)) day = at(now, 7, 0);
  else {
    const today = take(/\s(today|tonight)(?=[\s,.!?])/i);
    const named = today ? null : take(/\s(?:(?:on|by|this|next)\s+)(sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:day)?(?=[\s,.!?])/i) || take(/\s(sun|mon|tues|wednes|thurs|fri|satur)day(?=[\s,.!?])/i);
    if (today) {
      day = at(now, 0, 0);
      if (/tonight/i.test(today[1])) part = PARTS.tonight;
    } else if (named) {
      weekday = true;
      day = at(now, (WEEK.indexOf(named[1].slice(0, 3).toLowerCase()) - now.getDay() + 7) % 7, 0);
    } else {
      const beforeDate = rest;
      const dm = take(new RegExp(`\\s(?:(?:on|by)\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?=[\\s,.!?])`, "i"));
      const md = dm ? null : take(new RegExp(`\\s(?:(?:on|by)\\s+)?${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?=[\\s,.!?])`, "i"));
      const d = Number(dm?.[1] ?? md?.[2]);
      const mo = MONTHS.indexOf((dm?.[2] ?? md?.[1] ?? "").slice(0, 3).toLowerCase());
      if (mo >= 0 && d >= 1 && d <= new Date(2024, mo + 1, 0).getDate()) {
        day = new Date(now.getFullYear(), mo, d);
        if (day < at(now, 0, 0)) day = new Date(now.getFullYear() + 1, mo, d);
      } else rest = beforeDate;
    }
  }
  const named = take(/\s(?:in the |at |this )?(morning|noon|afternoon|evening|night)(?=[\s,.!?])/i);
  if (named) part = PARTS[named[1].toLowerCase()];

  if (!day && hour === null && part === null) return done(null);
  const isToday = !day || day.getTime() === at(now, 0, 0).getTime();
  const base = day || now;

  if (hour === null) {
    if (part !== null) hour = part;
    else if (isToday && !weekday) return done(new Date(Math.max(at(now, 0, 18).getTime(), now.getTime() + HOUR)));
    else hour = 9;
  } else if (vague) {
    // "at 5" with no am or pm: trust the part of day, else the next 5 o'clock, else working hours.
    const early = hour % 12;
    if (part !== null) hour = part >= 12 ? early + 12 : early;
    else if (isToday && at(now, 0, early, minute) > now) hour = early;
    else if (isToday && at(now, 0, early + 12, minute) > now) hour = early + 12;
    else hour = early < 7 ? early + 12 : early;
  }
  let due = at(base, 0, hour, minute);
  if (due <= now) due = at(base, weekday ? 7 : 1, hour, minute);
  return done(due);
}

const ASK = /^(?:(?:hey\s+)?leander[,\s]+)?(?:please\s+|plz\s+|(?:can|could|will)\s+you\s+(?:please\s+)?)?/i;

/** A request the orbit can handle by itself, or null when it is an ordinary message. */
export function reminderRequest(text: string, now = new Date()): Parsed | null {
  const t = text.trim().replace(ASK, "");
  if (!t || t.length > 240 || t.includes("\n")) return null;
  const put = t.match(/^(?:add|put)\s+(.+?)\s+(?:(?:to|in|into|on)\s+(?:my|the)|to)\s+orbit[.!]*$/i);
  const me = put ? null : t.match(/^(?:remind me|set (?:a |me a )?reminder)\b[,\s]*(.+)$/i);
  if (!put && !me) return null;
  const got = parseWhen((put || me)![1].replace(/^for\s+/i, ""), now);
  if (!got.title) return null;
  // "Remind me what audit risk is" is a question, not a reminder.
  if (me && !got.due && !/^to\s/i.test(me[1])) return null;
  return me && /^(?:how|what|why|who|where|which)\b/i.test(me[1]) ? null : got;
}
