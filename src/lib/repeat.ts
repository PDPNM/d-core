/**
 * How a reminder repeats, as short text that is also checked by the database:
 * "day@09:00", "week:1,4@18:30", "month:31@10:00", "year:2-29@09:00", each with an optional last day "/2027-03-01".
 * The time is part of it, so putting one off for an hour does not move the whole series.
 */
const SHAPE = /^(?:(day)|week:([0-6](?:,[0-6])*)|month:(\d{1,2})|year:(\d{1,2})-(\d{1,2}))@([01]\d|2[0-3]):([0-5]\d)(?:\/(\d{4})-(\d{2})-(\d{2}))?$/;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** How many coming times are handed to the phone and the database, so they ring without working anything out. */
export const AHEAD = 60;

export const isRepeat = (r: unknown): r is string => typeof r === "string" && SHAPE.test(r);

/** The first time after `after`, or null when the series has ended. */
export function nextTime(repeat: string, after: number): Date | null {
  const m = repeat.match(SHAPE);
  if (!m) return null;
  const [h, min] = [Number(m[6]), Number(m[7])];
  const from = new Date(after);
  const [y, mo, d] = [from.getFullYear(), from.getMonth(), from.getDate()];
  // The 31st in a short month means its last day.
  const inMonth = (year: number, month: number, day: number) => new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()), h, min);
  let found: Date | null = null;
  for (let i = 0; i < 9 && !found; i++) {
    let t: Date;
    if (m[3]) t = inMonth(y, mo + i, Number(m[3]));
    else if (m[4]) t = inMonth(y + i, Number(m[4]) - 1, Number(m[5]));
    else {
      t = new Date(y, mo, d + i, h, min);
      if (m[2] && !m[2].split(",").includes(String(t.getDay()))) continue;
    }
    if (t.getTime() > after) found = t;
  }
  if (found && m[8] && found > new Date(Number(m[8]), Number(m[9]) - 1, Number(m[10]), 23, 59)) return null;
  return found;
}

/** The times after this one, soonest first. */
export function comingTimes(item: { due: string | null; repeat?: string | null }, now: number, count = AHEAD): number[] {
  const out: number[] = [];
  if (!item.repeat) return out;
  let at = Math.max(now, item.due ? Date.parse(item.due) : 0);
  while (out.length < count) {
    const next = nextTime(item.repeat, at);
    if (!next) break;
    out.push((at = next.getTime()));
  }
  return out;
}

const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;

/** "Every Mon and Thu" */
export function repeatLabel(repeat: string): string {
  const m = repeat.match(SHAPE);
  if (!m) return "";
  if (m[1]) return "Every day";
  if (m[3]) return `Every month on the ${nth(Number(m[3]))}`;
  if (m[4]) return `Every year on ${Number(m[5])} ${MONTH_NAMES[Number(m[4]) - 1]}`;
  if (m[2] === "1,2,3,4,5") return "Every weekday";
  const names = m[2].split(",").map((x) => DAYS[Number(x)]);
  return `Every ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]}`;
}

/** What the list offers for something that already has a time. */
export function repeatChoices(due: string): { label: string; value: string }[] {
  const d = new Date(due);
  const t = clockOf(d);
  return [`day@${t}`, `week:1,2,3,4,5@${t}`, `week:${d.getDay()}@${t}`, `month:${d.getDate()}@${t}`].map((value) => ({ label: repeatLabel(value), value }));
}

export const clockOf = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

const DAY = "(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:day)?";
const END = "(?=[\\s,.!?])";
const JOIN = "(?:\\s*(?:,\\s*and\\b|,|/|&|\\band\\b)\\s*|\\s+)";
const LIST = `${DAY}s?(?:${JOIN}${DAY}s?\\b)*`;
/** "daily" in "buy the daily newspaper" only describes something, so these words must end the text or lead into a time. */
const TAIL = "(?=\\s*$|\\s*[,.!?]|\\s+(?:at|on|by|from|after|before|in|to|\\d))";
const HINDI: [RegExp, string][] = [[/\b(?:ravivar|itvar|itwar)\b/gi, "sunday"], [/\bsom(?:v|w)ar\b/gi, "monday"], [/\bmangal(?:v|w)ar\b/gi, "tuesday"], [/\bbudh(?:v|w)ar\b/gi, "wednesday"], [/\bguru(?:v|w)ar\b/gi, "thursday"], [/\bshukra(?:v|w)ar\b/gi, "friday"], [/\bshani(?:v|w)ar\b/gi, "saturday"]];
const MONTHS = "(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*";
/** Kinds of repeat that are not offered. Saying so beats saving the wrong thing. */
export const ODD_REPEAT = /\bevery\s+(?:other|alternate|second|few|couple|half|two|three|four|five|six|\d{1,3}(?=\s*(?:min|hour|hr|day|week|month|year)))\s*(?:of\s+)?[a-z]+|\b(?:hourly|fortnightly|every hour|every minute)\b/i;
const numbers = (text: string) =>
  [...new Set((text.match(/sun|mon|tue|wed|thu|fri|sat/gi) || []).map((x) => ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(x.toLowerCase())))].sort().join(",");

/** "every day at 8am and 8pm" is two reminders. Everything else comes back as it is. */
export function splitTimes(text: string): string[] {
  const clock = "\\d{1,2}(?:[:.]\\d{2})?\\s*(?:am|pm)";
  const m = text.match(new RegExp(`(${clock}(?:\\s*(?:,\\s*and|,|&|and)\\s*(?:at\\s+)?${clock})+)(?![a-z])`, "i"));
  if (!m) return [text];
  return m[1].match(new RegExp(clock, "gi"))!.slice(0, 4).map((t) => text.replace(m[1], t));
}

/**
 * Finds "every Monday" and the like. `rest` is the text without it, `rule` is missing its time.
 */
export function readRepeat(text: string, now: Date): { rest: string; rule: string } | null {
  const s = HINDI.reduce((t, [from, to]) => (/\bhar\b/i.test(t) ? t.replace(from, to) : t), ` ${text} `);
  if (ODD_REPEAT.test(s)) return null;
  const cut = (m: RegExpMatchArray, put = " tomorrow ") => s.replace(m[0], put);
  let m = s.match(new RegExp(`\\s(?:(?:on\\s+)?(?:every|each|har)|(?:weekly|every week)\\s+on)\\s+(${LIST})${END}`, "i")) || s.match(new RegExp(`\\son\\s+(${DAY}s(?:\\s*(?:,|and|&)\\s*${DAY}s)*)${END}`, "i"));
  // "on thurs" and "on tues" are short for one day, not a series.
  if (m && (/\b(?:every|each|har|weekly)\b/i.test(m[0]) || /days\b/i.test(m[1]))) return { rest: cut(m), rule: `week:${numbers(m[1])}` };
  // Three or more days in a row can only mean a weekly plan.
  m = s.match(new RegExp(`\\s(${DAY}(?:${JOIN}${DAY}\\b){2,})${END}`, "i"));
  if (m) return { rest: cut(m), rule: `week:${numbers(m[1])}` };
  m = s.match(new RegExp(`\\s(?:every|on)\\s+weekdays?${END}`, "i"));
  if (m) return { rest: cut(m), rule: "week:1,2,3,4,5" };
  m = s.match(new RegExp(`\\s(?:every|on)\\s+weekends?${END}`, "i"));
  if (m) return { rest: cut(m), rule: "week:0,6" };
  m = s.match(new RegExp(`\\s(?:every|each|har)\\s+(morning|afternoon|evening|night)${END}`, "i"));
  if (m) return { rest: ` tomorrow ${m[1]} ${cut(m, " ")}`, rule: "day" };
  m = s.match(new RegExp(`\\s(?:every\\s*day${END}|each day${END}|har (?:din|roz)${END}|roz${END}|daily${TAIL})`, "i"));
  if (m) return { rest: cut(m), rule: "day" };
  m =
    s.match(new RegExp(`\\s(?:every month|monthly)\\s+on\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?${END}`, "i")) ||
    s.match(new RegExp(`\\s(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)\\s+(?:of\\s+)?(?:every|each) month${END}`, "i")) ||
    s.match(new RegExp(`\\severy\\s+(\\d{1,2})(?:st|nd|rd|th)${END}`, "i"));
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 31) return { rest: cut(m), rule: `month:${Number(m[1])}` };
  m = s.match(new RegExp(`\\s(?:every month${END}|monthly${TAIL})`, "i"));
  if (m) return { rest: cut(m), rule: `month:${now.getDate()}` };
  m = s.match(new RegExp(`\\s(?:every week${END}|weekly${TAIL})`, "i"));
  if (m) return { rest: cut(m), rule: `week:${now.getDay()}` };
  // "every 5 jan", "every jan 5", "every year on 29 feb"
  const early = s.match(new RegExp(`\\severy\\s+(?=(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTHS}|${MONTHS}\\s+\\d{1,2})\\b)`, "i"));
  m = early || s.match(new RegExp(`\\s(?:every year${END}|each year${END}|yearly${TAIL})`, "i"));
  if (m) {
    const rest = cut(m, " ");
    const dm = rest.match(new RegExp(`\\s(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTHS}${END}`, "i"));
    const md = dm ? null : rest.match(new RegExp(`\\s(?:on\\s+)?${MONTHS}\\s+(\\d{1,2})(?:st|nd|rd|th)?${END}`, "i"));
    const found = dm || md;
    if (!found) return { rest, rule: `year:${now.getMonth() + 1}-${now.getDate()}` };
    const month = MONTH_NAMES.findIndex((x) => x.toLowerCase() === (dm ? dm[2] : md![1]).slice(0, 3).toLowerCase()) + 1;
    const day = Number(dm ? dm[1] : md![2]);
    if (day < 1 || day > new Date(2024, month, 0).getDate()) return null;
    return { rest: rest.replace(found[0], " tomorrow "), rule: `year:${month}-${day}` };
  }
  return null;
}
