"use client";

import React, { useEffect, useMemo, useState } from "react";
import { GraduationCap } from "lucide-react";
import { DoomLogo } from "./DoomLogo";
import OrbitField from "./OrbitField";
import OrbitPanel, { OrbitAdd } from "./OrbitPanel";
import { briefText, dayOf, type DayEvent } from "@/lib/brief";
import { connectGoogle, GOOGLE_CLIENT_ID } from "@/lib/google";
import { dayKey as today, daysLeft, topicsToday } from "@/lib/exam";
import type { Exams } from "@/lib/useExams";
import { detectNativePlatform } from "@/lib/nativeBridge";
import type { OrbitItem } from "@/lib/orbit";
import type { ChatThread, ThemeMode } from "@/lib/types";
import type { Orbit } from "@/lib/useOrbit";

export interface Starter {
  label: string;
  Icon: React.ElementType;
  run: () => void;
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Still up?";
  if (h < 12) return "Good morning.";
  if (h < 17) return "Good afternoon.";
  return "Good evening.";
}

interface Props {
  theme: ThemeMode;
  incognito: boolean;
  starters: Starter[];
  orbit: Orbit;
  calendar: DayEvent[] | null;
  onCalendar: () => Promise<void>;
  threads: ChatThread[];
  onOpenThread: (id: string) => void;
  onAsk: (prompt: string) => void;
  onUnpin: (thread: ChatThread) => void;
  exams: Exams;
  /** Opens exam mode on one exam, or on the list. */
  onExam: (id: string | null) => void;
}

const SHOWN = 6;
const BRIEF_KEY = "doom_brief_day";
/** A day starts at 4am, so a late night still counts as the day before. */
const dayKey = () => new Date(Date.now() - 4 * 3600000).toDateString();

export default function HomeHero({ theme, incognito, starters, orbit, calendar, onCalendar, threads, onOpenThread, onAsk, onUnpin, exams, onExam }: Props) {
  // Set after mount: the server does not know the visitor's local time.
  const [hello, setHello] = useState("Hello.");
  useEffect(() => setHello(greeting()), []);
  const [briefOpen, setBriefOpen] = useState(false);
  useEffect(() => {
    try {
      setBriefOpen(localStorage.getItem(BRIEF_KEY) !== dayKey());
    } catch {
      // Storage is blocked: skip the brief instead of showing it every time.
    }
  }, []);
  const closeBrief = () => {
    setBriefOpen(false);
    try {
      localStorage.setItem(BRIEF_KEY, dayKey());
    } catch {
      // It shows again next time.
    }
  };
  // Google does not allow its sign-in inside an app's own window.
  const [canAddCalendar, setCanAddCalendar] = useState(false);
  useEffect(() => setCanAddCalendar(Boolean(GOOGLE_CLIENT_ID) && detectNativePlatform() === "web"), []);
  const [calendarNote, setCalendarNote] = useState("");
  const addCalendar = async () => {
    setCalendarNote("Opening Google...");
    try {
      await connectGoogle(true);
      await onCalendar();
      setCalendarNote("");
    } catch (e) {
      setCalendarNote(e instanceof Error ? e.message : "Your calendar could not be read.");
    }
  };
  const [selected, setSelected] = useState<string | null>(null);
  const { items: saved, now } = orbit;

  // Pinned chats float on the outer ring until they are given a time.
  const items = useMemo(() => {
    const linked = new Set(saved.map((i) => i.thread_id));
    const pins: OrbitItem[] = threads
      .filter((t) => t.starred && !linked.has(t.id))
      .map((t) => ({ id: `chat:${t.id}`, title: t.title, due: null, thread_id: t.id, created_at: t.created_at }));
    const time = (i: OrbitItem) => (i.due ? Date.parse(i.due) : Infinity);
    return [...saved.map((i) => (i.thread_id && !threads.some((t) => t.id === i.thread_id) ? { ...i, thread_id: null } : i)), ...pins].sort(
      (a, b) => (time(a) === time(b) ? Number(a.id.startsWith("chat:")) - Number(b.id.startsWith("chat:")) : time(a) - time(b))
    );
  }, [saved, threads]);
  // A fixed order keeps each planet in its place when times change.
  const planets = useMemo(() => items.slice(0, SHOWN).sort((a, b) => a.created_at.localeCompare(b.created_at)), [items]);

  const threadOf = (item: OrbitItem) => threads.find((t) => t.id === item.thread_id);
  const start = (item: OrbitItem) => {
    const exam = exams.exams.find((e) => e.items.includes(item.id));
    if (exam) onExam(exam.id);
    else if (item.thread_id) onOpenThread(item.thread_id);
    else onAsk(`Help me do this now: ${item.title}`);
  };
  const move = (item: OrbitItem, due: Date) => {
    if (item.id.startsWith("chat:")) orbit.add(item.title, due, item.thread_id);
    else orbit.move(item.id, due);
  };
  const done = (item: OrbitItem): OrbitItem | null => {
    if (!item.id.startsWith("chat:")) return orbit.finish(item);
    const t = threadOf(item);
    if (t) onUnpin(t);
    return null;
  };
  const coming = exams.exams.find((e) => daysLeft(e, today(new Date(now))) >= 0);
  const examLabel = coming
    ? `${coming.name}: ${[`${daysLeft(coming, today(new Date(now)))} days left`, topicsToday(coming, today(new Date(now))).length ? `${topicsToday(coming, today(new Date(now))).length} for today` : "done for today"].join(", ")}`.replace(/: 0 days left.*/, ": today").replace(": 1 days", ": 1 day")
    : "Prepare for an exam";

  const open = items.length > 0 && !incognito;
  const brief = !incognito && briefOpen && (open || calendar) ? briefText(saved, now, calendar) : null;
  const first = brief ? dayOf(saved, now).first : null;
  const waiting = items.filter((i) => i.due && Date.parse(i.due) <= now).length;
  const second = incognito
    ? "Nothing is saved."
    : waiting
      ? `${waiting} ${waiting === 1 ? "thing is" : "things are"} due.`
      : open
        ? `${items.length} ${items.length === 1 ? "thing" : "things"} in orbit.`
        : "What needs doing?";

  return (
    <div className="max-w-5xl mx-auto min-h-full flex flex-col justify-center lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center gap-2 lg:gap-6 py-2">
      {open ? (
        <div className="lg:order-2">
          <OrbitField theme={theme} items={planets} now={now} selected={selected} onSelect={(id) => setSelected((was) => (was === id ? null : id))} onStart={start} onMove={move} />
        </div>
      ) : (
        <div className="self-end lg:self-center lg:order-2 mr-2 sm:mr-10 xl:mr-12">
          <div data-orbit-core className="hero-core relative w-[132px] h-[132px] [@media(max-height:700px)]:w-24 [@media(max-height:700px)]:h-24 sm:w-[190px] sm:h-[190px] lg:w-[210px] lg:h-[210px] xl:w-[270px] xl:h-[270px] min-[1400px]:w-[310px] min-[1400px]:h-[310px]">
            <DoomLogo size="100%" bare interactive theme={theme} />
          </div>
        </div>
      )}

      <div className="hero-copy lg:order-1 min-w-0">
        <h1 className={`font-display font-semibold leading-[1.08] ${open ? "text-[1.75rem] sm:text-[2.2rem] lg:text-[1.75rem] xl:text-[2.6rem]" : "text-[2rem] sm:text-[2.6rem] lg:text-[2.3rem] xl:text-[3rem] min-[1400px]:text-[3.6rem] min-[1400px]:leading-[1.04]"}`}>
          {incognito ? "Off the record." : hello}
          {!brief && (
            <>
              <br />
              {second}
            </>
          )}
        </h1>
        {brief && (
          <section aria-label="Your day" className="mt-2 lg:mt-3 lg:max-w-lg">
            <p className="text-base lg:text-lg leading-snug text-pretty whitespace-pre-line">{brief}</p>
            <div className="mt-3 flex flex-wrap gap-2 max-[380px]:gap-1">
              {first && (
                <button type="button" onClick={() => { closeBrief(); start(first); }} className="doom-btn h-9 px-3.5 max-[380px]:px-2.5 rounded-[10px] bg-[var(--accent-fill)] text-[var(--on-accent)] text-sm font-semibold">Start now</button>
              )}
              <button type="button" onClick={() => { closeBrief(); onAsk("Plan my day around my reminders"); }} className="doom-btn h-9 px-3 max-[380px]:px-2 rounded-[10px] border border-[var(--border-strong)] text-sm hover:bg-[var(--accent-soft)]">Plan my day</button>
              {canAddCalendar && !calendar && (
                <button type="button" onClick={() => void addCalendar()} className="doom-btn h-9 px-3 max-[380px]:px-2 rounded-[10px] border border-[var(--border-strong)] text-sm hover:bg-[var(--accent-soft)]">Add calendar</button>
              )}
              <button type="button" onClick={closeBrief} className="doom-btn h-9 px-3 max-[380px]:px-2 rounded-[10px] text-sm text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--accent-soft)]">Got it</button>
            </div>
            {calendarNote && <p role="status" className="mt-2 text-sm text-[var(--text-muted)]">{calendarNote}</p>}
          </section>
        )}
        <div className={`mt-4 [@media(max-height:700px)]:mt-2 -ml-3 ${open ? "lg:mt-5 lg:max-w-lg" : "lg:mt-8 max-w-sm"}`}>
          {open ? (
            <OrbitPanel items={items} now={now} selected={selected} onSelect={setSelected} onStart={start} onMove={move} onDone={done} onRemove={(i) => orbit.remove(i.id)} onRepeat={(i, repeat) => orbit.put({ ...i, repeat })} onUndo={orbit.put} />
          ) : (
            <ul>
              {starters.map(({ label, Icon, run }, i) => (
                <li key={label} className={i === 3 ? "[@media(max-height:700px)]:hidden" : ""}>
                  <button type="button" onClick={run} className="doom-btn w-full flex items-center gap-3 h-11 px-3 rounded-[10px] text-left text-base text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--accent-soft)]">
                    <Icon className="w-[18px] h-[18px] shrink-0 text-[var(--accent)]" /> {label}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!incognito && <OrbitAdd now={now} onAdd={orbit.add} />}
          {!incognito && (
            <button type="button" onClick={() => onExam(coming?.id ?? null)} className="doom-btn w-full flex items-center gap-3 h-11 px-3 rounded-[10px] text-left text-base text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--accent-soft)]">
              <GraduationCap className="w-[18px] h-[18px] shrink-0 text-[var(--accent)]" /> <span className="truncate">{examLabel}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
