"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Plus, X } from "lucide-react";
import RichMessageBody from "./RichMessageBody";
import { addDays, afterQuiz, dayKey, daysLeft, levelName, newTopic, readTopics, topicsToday, type Exam, type Question, type Topic } from "@/lib/exam";
import { clockOf } from "@/lib/repeat";
import type { Exams } from "@/lib/useExams";
import type { Orbit } from "@/lib/useOrbit";

interface Props {
  exams: Exams;
  orbit: Orbit;
  /** Which exam to open on, or null for the list. */
  openId: string | null;
  authHeaders: () => Promise<Record<string, string>>;
  onAsk: (prompt: string) => void;
  onClose: () => void;
}

const main = "doom-btn h-11 px-5 rounded-[10px] bg-[var(--accent-fill)] text-[var(--on-accent)] text-sm font-semibold disabled:opacity-40";
const sideBase = "doom-btn px-3 rounded-[10px] border border-[var(--border-strong)] text-sm hover:bg-[var(--accent-soft)]";
const side = `${sideBase} h-9`;
const sideTall = `${sideBase} h-11`;
const field = "w-full h-11 px-3 rounded-[10px] bg-[var(--bg-canvas)] border border-[var(--border-strong)] focus:border-[var(--accent)] outline-none text-base";

const leftLabel = (n: number) => (n < 0 ? "Finished" : n === 0 ? "Today" : n === 1 ? "Tomorrow" : `${n} days left`);

function NewExam({ onMake, onBack }: { onMake: (name: string, day: string, time: string, topics: string[]) => string | null; onBack?: () => void }) {
  const [name, setName] = useState("");
  const [day, setDay] = useState("");
  const [time, setTime] = useState("18:00");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const topics = readTopics(text);
  const today = dayKey(new Date());
  return (
    <form
      className="space-y-4"
      onChange={() => setError("")}
      onSubmit={(e) => {
        e.preventDefault();
        setError(!name.trim() ? "Give the exam a name." : !day || day <= today ? "Choose a date after today." : !topics.length ? "Add at least one topic." : onMake(name.trim(), day, time, topics) || "");
      }}
    >
      <label className="block text-sm font-semibold">Exam<input className={`${field} mt-1.5 font-normal`} value={name} maxLength={80} placeholder="Auditing" onChange={(e) => setName(e.target.value)} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-semibold">Date<input type="date" className={`${field} mt-1.5 font-normal`} min={addDays(today, 1)} value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <label className="block text-sm font-semibold">Study time<input type="time" required className={`${field} mt-1.5 font-normal`} value={time} onChange={(e) => setTime(e.target.value)} /></label>
      </div>
      <label className="block text-sm font-semibold">
        Topics
        <textarea className={`${field} mt-1.5 h-36 py-2.5 font-normal resize-none`} value={text} placeholder={"One on each line:\nAudit risk\nInternal control\nVouching"} onChange={(e) => setText(e.target.value)} />
      </label>
      <p role="status" className={`text-sm ${error ? "font-semibold text-[var(--text-main)]" : "text-[var(--text-muted)]"}`}>
        {error || (topics.length ? `${topics.length} ${topics.length === 1 ? "topic" : "topics"}. A daily study reminder and the exam go into your orbit.` : "Copy them from your syllabus if you like.")}
      </p>
      <div className="flex gap-2">
        <button type="submit" className={main}>Make my plan</button>
        {onBack && <button type="button" className={sideTall} onClick={onBack}>Cancel</button>}
      </div>
    </form>
  );
}

function Quiz({ exam, topic, authHeaders, onDone, onBack }: { exam: Exam; topic: Topic; authHeaders: Props["authHeaders"]; onDone: (right: number, total: number, wrong: string[]) => void; onBack: () => void }) {
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [checked, setChecked] = useState(true);
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [wrong, setWrong] = useState<string[]>([]);
  const ask = useRef({ exam: exam.name, topic: topic.name, missed: topic.missed, authHeaders });

  useEffect(() => {
    const stop = new AbortController();
    setError("");
    (async () => {
      try {
        const { authHeaders: headers, ...what } = ask.current;
        const res = await fetch("/api/quiz", { method: "POST", signal: stop.signal, headers: { "Content-Type": "application/json", ...(await headers()) }, body: JSON.stringify(what) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.questions?.length) throw new Error(data.error || "Questions could not be made right now.");
        setChecked(data.checked === true);
        setQuestions(data.questions);
      } catch (e) {
        if (!stop.signal.aborted) setError(e instanceof Error ? e.message : "Questions could not be made right now.");
      }
    })();
    return () => stop.abort();
  }, [round]);

  const back = <button type="button" onClick={onBack} className="doom-btn -ml-2 h-9 px-2 inline-flex items-center gap-1.5 rounded-[10px] text-sm text-[var(--text-muted)] hover:text-[var(--text-main)]"><ArrowLeft className="w-4 h-4" /> {topic.name}</button>;

  if (!questions)
    return (
      <div className="space-y-4">
        {back}
        <p role="status" className="text-base">{error || "Writing your questions and checking the answers. This takes up to a minute."}</p>
        {error && <button type="button" className={main} onClick={() => setRound(round + 1)}>Try again</button>}
      </div>
    );

  const q = questions[at];
  if (!q) {
    const right = questions.length - wrong.length;
    return (
      <div className="space-y-4">
        {back}
        <p className="font-display text-2xl font-semibold">{right} of {questions.length} right</p>
        <p className="text-base text-[var(--text-muted)]">{right / questions.length >= 0.8 ? "Good. This topic will come back later to make sure it stays." : "This topic comes back tomorrow, with the questions you missed asked another way."}</p>
        <button type="button" className={main} onClick={() => onDone(right, questions.length, wrong)}>Save and go back</button>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">{back}<span className="shrink-0 text-sm text-[var(--text-muted)]">{at + 1} of {questions.length}</span></div>
      <div className="text-base"><RichMessageBody content={q.q} /></div>
      <div className="space-y-2">
        {q.options.map((o, i) => {
          const shown = picked !== null;
          const right = shown && i === q.answer;
          const miss = shown && i === picked && i !== q.answer;
          return (
            <button key={i} type="button" disabled={shown} onClick={() => { setPicked(i); if (i !== q.answer) setWrong([...wrong, q.q]); }}
              className={`w-full min-h-11 px-3.5 py-2 flex items-center justify-between gap-3 rounded-[10px] border text-left text-base ${right ? "border-[var(--accent)] bg-[var(--accent-soft)] font-semibold" : miss ? "border-dashed border-[var(--border-strong)] text-[var(--text-muted)]" : "border-[var(--border-strong)] enabled:hover:bg-[var(--accent-soft)]"}`}>
              <span className="min-w-0 [&_p]:my-0 [&_p]:leading-snug"><RichMessageBody content={o} /></span>
              {right && <span className="shrink-0 inline-flex items-center gap-1 text-sm text-[var(--accent)]"><Check className="w-4 h-4" /> Right</span>}
              {miss && <span className="shrink-0 inline-flex items-center gap-1 text-sm"><X className="w-4 h-4" /> Your answer</span>}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div role="status" className="space-y-3">
          {q.why && <div className="text-base text-[var(--text-muted)]"><RichMessageBody content={q.why} /></div>}
          <button type="button" autoFocus className={main} onClick={() => { setPicked(null); setAt(at + 1); }}>{at + 1 < questions.length ? "Next" : "See how you did"}</button>
        </div>
      )}
      <p className="text-sm text-[var(--text-muted)]">{checked ? "Made by AI and solved twice. Check anything that looks off with your book." : "Made by AI. The second check was not available, so check answers with your book."}</p>
    </div>
  );
}

export default function ExamPanel({ exams, orbit, openId, authHeaders, onAsk, onClose }: Props) {
  const [id, setId] = useState<string | null>(openId);
  const [adding, setAdding] = useState(false);
  const [quiz, setQuiz] = useState<string | null>(null);
  const [more, setMore] = useState("");
  const [sure, setSure] = useState(false);
  const today = dayKey(new Date());
  const exam = exams.exams.find((e) => e.id === id) ?? null;
  const topic = exam?.topics.find((t) => t.name === quiz) ?? null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const make = (name: string, day: string, time: string, topics: string[]): string | null => {
    if (orbit.items.length > 58) return "Your orbit is full. Finish something first.";
    const [study, sitting] = [crypto.randomUUID(), crypto.randomUUID()];
    const exam: Exam = { id: crypto.randomUUID(), name, day, topics: topics.map(newTopic), items: [study, sitting], updated_at: "" };
    if (!exams.put(exam)) return "You have 10 exams already. Remove one first.";
    const created_at = new Date().toISOString();
    const [h, m] = time.split(":").map(Number);
    const first = new Date();
    first.setHours(h, m, 0, 0);
    if (first.getTime() <= Date.now()) first.setDate(first.getDate() + 1);
    // No daily reminder when the exam is tomorrow and today's time has passed.
    if (dayKey(first) < day) orbit.put({ id: study, title: `Study for ${name}`, due: first.toISOString(), repeat: `day@${clockOf(first)}/${addDays(day, -1)}`, thread_id: null, created_at });
    orbit.put({ id: sitting, title: `${name} exam`, due: new Date(`${day}T08:00:00`).toISOString(), repeat: null, thread_id: null, created_at });
    orbit.askToRing();
    setId(exam.id);
    setAdding(false);
    return null;
  };

  const now = exam ? topicsToday(exam, today) : [];
  const list = !exam && !adding && exams.exams.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Exam mode" onClick={(e) => e.stopPropagation()} className="w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-main)] p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold break-words">{exam ? exam.name : list ? "Your exams" : "Prepare for an exam"}</h2>
            {exam && <p className="text-sm text-[var(--text-muted)]">{leftLabel(daysLeft(exam, today))}, {exam.topics.filter((t) => t.level >= 3).length} of {exam.topics.length} topics strong</p>}
          </div>
          <button type="button" onClick={onClose} title="Close" aria-label="Close" className="doom-btn w-9 h-9 shrink-0 grid place-items-center rounded-[10px] hover:bg-[var(--accent-soft)]"><X className="w-4 h-4" /></button>
        </div>

        {exam && topic ? (
          <Quiz key={topic.name} exam={exam} topic={topic} authHeaders={authHeaders} onBack={() => setQuiz(null)} onDone={(right, total, wrong) => { exams.put(afterQuiz(exam, topic.name, right, total, wrong, today)); setQuiz(null); }} />
        ) : exam ? (
          <div className="space-y-5">
            <section>
              <h3 className="text-base font-semibold">Today</h3>
              {now.length ? (
                <ul className="mt-2 space-y-2">
                  {now.map((t) => (
                    <li key={t.name} className="rounded-[12px] bg-[var(--accent-soft)] px-3.5 py-3">
                      <p className="text-base font-semibold break-words">{t.name}</p>
                      <p className="text-sm text-[var(--text-muted)]">{t.started ? `${levelName(t)}. Time to go over it again.` : "New"}</p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <button type="button" className={main} onClick={() => setQuiz(t.name)}>Quiz me</button>
                        <button type="button" className={sideTall} onClick={() => { onClose(); onAsk(`Teach me "${t.name}" for my ${exam.name} exam. Start from the basics, use one worked example, and finish with the mistakes students make.`); }}>Teach me first</button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-base text-[var(--text-muted)]">{daysLeft(exam, today) < 0 ? "This exam is over. Hope it went well." : "All done for today. You can still quiz yourself on any topic below."}</p>
              )}
            </section>
            <section>
              <h3 className="text-base font-semibold">All topics</h3>
              <ul className="mt-1">
                {exam.topics.map((t) => (
                  <li key={t.name} className="flex items-center justify-between gap-3">
                    <button type="button" onClick={() => setQuiz(t.name)} title="Quiz me on this" className="doom-btn -mx-2 px-2 min-h-11 min-w-0 flex-1 flex items-center justify-between gap-3 rounded-[10px] text-left hover:bg-[var(--accent-soft)]">
                      <span className="min-w-0 truncate text-base">{t.name}</span>
                      <span className={`shrink-0 text-sm ${t.level >= 3 ? "font-semibold text-[var(--accent)]" : "text-[var(--text-muted)]"}`}>{levelName(t)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <form className="mt-2 flex gap-2" onSubmit={(e) => {
                e.preventDefault();
                const have = new Set(exam.topics.map((t) => t.name.toLowerCase()));
                const fresh = readTopics(more).filter((t) => !have.has(t.toLowerCase())).slice(0, 60 - exam.topics.length);
                if (fresh.length) exams.put({ ...exam, topics: [...exam.topics, ...fresh.map(newTopic)] });
                setMore("");
              }}>
                <input className={field} value={more} onChange={(e) => setMore(e.target.value)} placeholder="Add a topic" aria-label="Add a topic" />
                <button type="submit" disabled={!more.trim()} className={`${sideTall} disabled:opacity-40`}>Add</button>
              </form>
            </section>
            <div className="flex flex-wrap gap-2 border-t border-[var(--border-glass)] pt-4">
              <button type="button" className={side} onClick={() => setId(null)}>{exams.exams.length > 1 ? "All exams" : "Another exam"}</button>
              <button type="button" className={side} onClick={() => {
                if (!sure) return setSure(true);
                exam.items.forEach((i) => orbit.items.some((o) => o.id === i) && orbit.remove(i));
                exams.remove(exam.id);
                setId(null);
                setSure(false);
              }}>{sure ? "Remove it and its progress" : "Remove exam"}</button>
              {sure && <button type="button" className={side} onClick={() => setSure(false)}>Keep it</button>}
            </div>
          </div>
        ) : list ? (
          <div className="space-y-2">
            {exams.exams.map((e) => (
              <button key={e.id} type="button" onClick={() => setId(e.id)} className="doom-btn w-full min-h-12 px-3.5 flex items-center justify-between gap-3 rounded-[10px] border border-[var(--border-strong)] text-left hover:bg-[var(--accent-soft)]">
                <span className="min-w-0 truncate text-base font-semibold">{e.name}</span><span className="shrink-0 text-sm text-[var(--text-muted)]">{leftLabel(daysLeft(e, today))}</span>
              </button>
            ))}
            <button type="button" onClick={() => setAdding(true)} className="doom-btn h-11 px-2 inline-flex items-center gap-2 rounded-[10px] text-base text-[var(--text-muted)] hover:text-[var(--text-main)]"><Plus className="w-[18px] h-[18px] text-[var(--accent)]" /> Add an exam</button>
          </div>
        ) : (
          <NewExam onMake={make} onBack={exams.exams.length ? () => setAdding(false) : undefined} />
        )}
      </div>
    </div>
  );
}
