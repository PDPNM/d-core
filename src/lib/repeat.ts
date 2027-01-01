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
const LIST = `${DAY}s?(?:\\s*(?:,|and|&|,\\s*and)\\s*${DAY}s?)*`;
const numbers = (text: string) =>
  [...new Set((text.match(/sun|mon|tue|wed|thu|fri|sat/gi) || []).map((x) => ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(x.toLowerCase())))].sort().join(",");

/**
 * Finds "every Monday" and the like. `rest` is the text without it, `rule` is missing its time,
 * and `dated` means the day still has to come from the rest ("every year on 5 March").
 */
export function readRepeat(text: string, now: Date): { rest: string; rule: string; dated?: boolean } | null {
  const s = ` ${text} `;
  const cut = (m: RegExpMatchArray, put = " tomorrow ") => s.replace(m[0], put);
  let m = s.match(new RegExp(`\\s(?:(?:on\\s+)?(?:every|each|har)|(?:weekly|every week)\\s+on)\\s+(${LIST})${END}`, "i")) || s.match(new RegExp(`\\son\\s+(${DAY}s(?:\\s*(?:,|and|&)\\s*${DAY}s)*)${END}`, "i"));
  // "on thurs" and "on tues" are short for one day, not a series.
  if (m && (/\b(?:every|each|har|weekly)\b/i.test(m[0]) || /days\b/i.test(m[1]))) return { rest: cut(m), rule: `week:${numbers(m[1])}` };
  m = s.match(new RegExp(`\\s(?:every|on)\\s+weekdays?${END}`, "i"));
  if (m) return { rest: cut(m), rule: "week:1,2,3,4,5" };
  m = s.match(new RegExp(`\\s(?:every|on)\\s+weekends?${END}`, "i"));
  if (m) return { rest: cut(m), rule: "week:0,6" };
  m = s.match(new RegExp(`\\s(?:every|each|har)\\s+(morning|afternoon|evening|night)${END}`, "i"));
  if (m) return { rest: cut(m, ` tomorrow ${m[1]} `), rule: "day" };
  m = s.match(new RegExp(`\\s(?:every\\s*day|each day|daily|roz|har (?:din|roz))${END}`, "i"));
  if (m) return { rest: cut(m), rule: "day" };
  m =
    s.match(new RegExp(`\\s(?:every month|monthly)\\s+on\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?${END}`, "i")) ||
    s.match(new RegExp(`\\s(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)\\s+(?:of\\s+)?(?:every|each) month${END}`, "i")) ||
    s.match(new RegExp(`\\severy\\s+(\\d{1,2})(?:st|nd|rd|th)${END}`, "i"));
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 31) return { rest: cut(m), rule: `month:${Number(m[1])}` };
  m = s.match(new RegExp(`\\s(?:every month|monthly)${END}`, "i"));
  if (m) return { rest: cut(m), rule: `month:${now.getDate()}` };
  m = s.match(new RegExp(`\\s(?:every week|weekly)${END}`, "i"));
  if (m) return { rest: cut(m), rule: `week:${now.getDay()}` };
  m = s.match(new RegExp(`\\s(?:every year|yearly|each year)${END}`, "i"));
  if (m) return { rest: cut(m, " "), rule: "year", dated: true };
  return null;
}
