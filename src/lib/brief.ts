import { whenLabel, type OrbitItem } from "./orbit";
import { repeatLabel } from "./repeat";

/** One thing on today's calendar. No start means all day. */
export interface DayEvent { title: string; start: string | null }

/** Still to come today, without what is already a reminder. */
function eventsLeft(events: DayEvent[] | null, items: OrbitItem[], now: number): DayEvent[] {
  const same = (e: DayEvent, i: OrbitItem) => i.due && e.start && i.title.trim().toLowerCase() === e.title.trim().toLowerCase() && Math.abs(Date.parse(i.due) - Date.parse(e.start)) < 60000;
  const today = new Date(now).toDateString();
  return (events || []).filter((e) => (!e.start || (Date.parse(e.start) > now && new Date(e.start).toDateString() === today)) && !items.some((i) => same(e, i)));
}
const at = (e: DayEvent, now: number) => (e.start ? clockless(whenLabel(e.start, now)).replace(/^In/, "in") : "all day");

const clockless = (label: string) => label.replace(/^Today, /, "");
const short = (title: string) => (title.length > 48 ? `${title.slice(0, 46).trimEnd()}…` : title);
const byTime = (a: OrbitItem, b: OrbitItem) => Date.parse(a.due!) - Date.parse(b.due!);

/** What a day looks like. Worked out on the device: no AI call, and nothing is sent. */
export function dayOf(items: OrbitItem[], now: number) {
  const d = new Date(now);
  const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  const timed = items.filter((i) => i.due).sort(byTime);
  const late = timed.filter((i) => Date.parse(i.due!) <= now);
  const today = timed.filter((i) => Date.parse(i.due!) > now && Date.parse(i.due!) < midnight);
  const next = timed.find((i) => Date.parse(i.due!) >= midnight) ?? null;
  return { late, today, next, first: late[0] ?? today[0] ?? null };
}

/** A few short sentences for Home. Null when there is nothing to say. Events are null until a calendar is added. */
export function briefText(items: OrbitItem[], now: number, events: DayEvent[] | null = null): string | null {
  const own = ownText(items, now);
  if (!events) return own;
  const left = eventsLeft(events, items, now);
  const calendar = left.length
    ? `On your calendar: ${left.slice(0, 2).map((e) => `${short(e.title)}, ${at(e, now)}`).join("; then ")}${left.length > 2 ? `; and ${left.length - 2} more` : ""}.`
    : "Nothing more on your calendar today.";
  return [own, calendar].filter(Boolean).join("\n");
}

function ownText(items: OrbitItem[], now: number): string | null {
  const { late, today, next, first } = dayOf(items, now);
  if (!first) return next ? `Nothing due today. Next is ${short(next.title)}: ${whenLabel(next.due, now)}.` : null;
  const parts: string[] = [];
  if (late.length) parts.push(late.length === 1 ? `${short(late[0].title)} is late.` : `${late.length} things are late.`);
  if (today.length === 1) parts.push(`${late.length ? "Then" : "One thing today:"} ${short(today[0].title)}, ${clockless(whenLabel(today[0].due, now)).replace(/^In/, "in")}.`);
  else if (today.length) parts.push(`${today.length} ${late.length ? "more" : "things"} today, the last at ${clockless(whenLabel(today[today.length - 1].due, now)).replace(/^In/, "in")}.`.replace("at in", "in"));
  if (late.length + today.length > 1) parts.push(`Start with ${short(first.title)}.`);
  return parts.join(" ");
}

const ASKS = /^(?:(?:hey |ok )?leander[, ]+)?(?:please )?(?:brief me(?: on my day)?|(?:give me )?(?:my|the) (?:morning|daily|day'?s?) brief(?:ing)?|morning brief|what(?:'s| is| does) my (?:day|agenda|schedule)(?: look)?(?: like)?(?: today)?|what do i have (?:to do )?today|what(?:'s| is) due today|aaj (?:mera |mujhe )?kya(?: kya)? (?:karna )?hai|aaj ka plan(?: kya hai)?)[?.! ]*$/i;
export const asksForBrief = (text: string) => ASKS.test(text.trim());

/** The longer version, for chat. */
export function briefReply(items: OrbitItem[], now: number, events: DayEvent[] | null = null): string {
  const left = eventsLeft(events, items, now);
  const { late, today, next, first } = dayOf(items, now);
  const row = (i: OrbitItem) => `- **${i.title}**: ${clockless(whenLabel(i.due, now))}`;
  const block = (name: string, list: OrbitItem[]) => (list.length ? `**${name}**\n${list.slice(0, 8).map(row).join("\n")}${list.length > 8 ? `\n- and ${list.length - 8} more` : ""}` : "");
  const anytime = items.filter((i) => !i.due).length;
  const parts = [
    block("Late", late),
    block("Today", today),
    left.length ? `**Calendar**\n${left.slice(0, 10).map((e) => `- **${e.title.replace(/[*_`[\]\n]/g, " ")}**: ${at(e, now)}`).join("\n")}` : "",
    first ? `Start with **${first.title}**.` : left.length ? "No reminders due today." : "Nothing due today.",
    next ? `After that: **${next.title}**, ${whenLabel(next.due, now)}.` : "",
    anytime ? `${anytime} more with no time set.` : "",
  ].filter(Boolean);
  return items.length || left.length ? parts.join("\n\n") : "Your orbit is empty, so the day is yours. Say \"remind me to ...\" to add something.";
}

const ABOUT_TIME = /\b(today|tonight|tomorrow|week|weekend|day|month|morning|evening|remind|reminders?|orbit|schedule|agenda|plan|planning|due|late|overdue|tasks?|to-?do|pending|deadlines?|busy|free time|prioriti[sz]e|forget|forgot|forgetting|next|first|aaj|kal|parso|kaam|yaad)\b|आज|कल|काम|याद/i;

/** Reminders go to the AI only when the message is about time or plans. */
export function agendaFor(text: string, items: OrbitItem[], now: number, events: DayEvent[] | null = null): string[] {
  if (!ABOUT_TIME.test(text)) return [];
  const time = (i: OrbitItem) => (i.due ? Date.parse(i.due) : Infinity);
  return [...items].sort((a, b) => (time(a) === time(b) ? 0 : time(a) - time(b))).slice(0, 20).map((i) => `${i.title}: ${whenLabel(i.due, now)}${i.repeat ? ` (${repeatLabel(i.repeat).toLowerCase()})` : ""}`).concat(eventsLeft(events, items, now).slice(0, 10).map((e) => `Calendar event, ${e.title}: ${e.start ? whenLabel(e.start, now) : "Today, all day"}`));
}
