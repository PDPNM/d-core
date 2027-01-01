/** Exam plans. Worked out on the device: which topics to study today, and when each should come back. */
export interface Topic {
  name: string;
  /** 0 is new or shaky, 5 is solid. */
  level: number;
  /** The day it was first studied, and the day it comes back (YYYY-MM-DD). */
  started: string | null;
  next: string | null;
  /** Questions answered wrong, to be asked again in other words. */
  missed: string[];
}
export interface Exam {
  id: string;
  name: string;
  day: string;
  topics: Topic[];
  /** The daily study reminder and the exam itself, in the orbit. */
  items: string[];
  updated_at: string;
}
export interface Question { q: string; options: string[]; answer: number; why: string }

export const MAX_TOPICS = 60;
/** More than this in one day is not realistic; the weakest come first and the rest wait. */
const REVIEWS = 5;
const GAPS = [1, 1, 3, 6, 12, 20];

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const noon = (day: string) => new Date(`${day}T12:00:00`);
export const addDays = (day: string, n: number) => {
  const d = noon(day);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};
export const daysLeft = (exam: Exam, today: string) => Math.round((noon(exam.day).getTime() - noon(today).getTime()) / 86400000);

/** One per line, or separated by commas when typed on one line. */
export function readTopics(text: string): string[] {
  const parts = text.includes("\n") ? text.split("\n") : text.split(/[,;]/);
  const seen = new Set<string>();
  return parts
    .map((t) => t.replace(/^[\s\-*•]*(?:\d{1,2}[.)]\s+)?/, "").replace(/[\s,;]+$/, "").slice(0, 100))
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
    .slice(0, MAX_TOPICS);
}

export const newTopic = (name: string): Topic => ({ name, level: 0, started: null, next: null, missed: [] });

/** Reviews that are due come first, weakest first. New topics are spread so the last quarter is left for revision. */
export function topicsToday(exam: Exam, today: string): Topic[] {
  const left = daysLeft(exam, today);
  if (left < 0) return [];
  const reviews = exam.topics.filter((t) => t.next && t.next <= today).sort((a, b) => a.level - b.level || a.next!.localeCompare(b.next!)).slice(0, REVIEWS);
  if (left === 0) return reviews;
  const fresh = exam.topics.filter((t) => !t.started);
  const startedToday = exam.topics.filter((t) => t.started === today).length;
  const perDay = Math.ceil((fresh.length + startedToday) / Math.max(1, Math.ceil(left * 0.75)));
  return [...reviews, ...fresh.slice(0, Math.max(0, perDay - startedToday))];
}

/** Moves a topic on after a quiz. Good answers bring it back later, poor ones tomorrow. */
export function afterQuiz(exam: Exam, name: string, right: number, total: number, wrong: string[], today: string): Exam {
  const share = total ? right / total : 0;
  const topics = exam.topics.map((t, i) => {
    if (t.name !== name) return t;
    const level = share >= 0.8 ? Math.min(5, t.level + 1) : share >= 0.5 ? t.level : Math.max(0, t.level - 1);
    const back = share >= 0.8 ? addDays(today, GAPS[level]) : addDays(today, 1);
    // Nothing is left for after the exam. A topic seen only once gets a last look, spread over the days that remain.
    const left = daysLeft(exam, today) - 1;
    const next = back < exam.day ? back : left > 0 && level < 2 ? addDays(today, 1 + (i % left)) : null;
    const missed = [...wrong, ...(share >= 0.8 ? [] : t.missed)].map((q) => q.slice(0, 300));
    return { ...t, level, started: t.started ?? today, next, missed: [...new Set(missed)].slice(0, 8) };
  });
  return { ...exam, topics };
}

export const levelName = (t: Topic) => (!t.started ? "New" : t.level >= 3 ? "Strong" : t.level >= 1 ? "Getting there" : "Needs work");

export function isExam(x: unknown): x is Exam {
  const e = x as Exam;
  return (
    Boolean(e) && typeof e.id === "string" && typeof e.name === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.day) && Array.isArray(e.topics) && Array.isArray(e.items) &&
    e.topics.every((t) => t && typeof t.name === "string" && typeof t.level === "number" && Array.isArray(t.missed))
  );
}

/** Keeps only questions that are complete: four different options and one answer among them. */
export function readQuestions(data: unknown): Question[] {
  const list = (data as { questions?: unknown })?.questions;
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => {
      const options = Array.isArray(x?.options) ? x.options.map((o: unknown) => String(o).trim().slice(0, 300)) : [];
      return { q: String(x?.q || "").trim().slice(0, 1200), options, answer: Number(x?.answer), why: String(x?.why || "").trim().slice(0, 900) };
    })
    .filter((x) => x.q.length > 7 && x.options.length === 4 && new Set(x.options.map((o: string) => o.toLowerCase())).size === 4 && x.options.every(Boolean) && Number.isInteger(x.answer) && x.answer >= 0 && x.answer < 4);
}

/** Engines like to put the right answer in the same place. */
export function shuffle(q: Question, random = Math.random): Question {
  const order = q.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { ...q, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
}
