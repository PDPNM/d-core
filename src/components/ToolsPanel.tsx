"use client";

import React, { useState } from "react";
import AppsSection from "./AppsSection";
import type { AppState } from "@/lib/apps";
import { Bell, Calendar, Download, HardDrive, Mail, Sunrise, X } from "lucide-react";
import {
  addReminder, connectGoogle, disconnectGoogle, driveFile, GOOGLE_CLIENT_ID, googleConnected,
  unreadMail, upcomingEvents,
} from "@/lib/google";

interface Props {
  onClose: () => void;
  /** Attaches Google data to the message box. */
  onAttach: (name: string, text: string) => void;
  onDownloadChat: () => void;
  input: string;
  /** Messages sent today, or null when unknown. */
  countToday: () => Promise<number | null>;
  onInsert: (text: string) => void;
  /** Puts a reminder in the orbit. Returns false when it is full. */
  onRemind: (title: string, due: Date) => boolean;
  ringNote: string;
  /** Called when Google is connected or disconnected. */
  onCalendar: () => Promise<void>;
  apps: AppState[];
  onApps: () => Promise<void>;
  authHeaders: () => Promise<Record<string, string>>;
}

const BUILT_IN = [
  "Translate between Hindi and English: reply only with the translation of whatever I say.",
  "Quiz me on this topic, one question at a time:",
];
const KEY = "doom_shortcuts";

function loadShortcuts(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export default function ToolsPanel({ onClose, onAttach, onDownloadChat, input, onInsert, onRemind, ringNote, onCalendar, countToday, apps, onApps, authHeaders }: Props) {
  const [connected, setConnected] = useState(googleConnected);
  const [note, setNote] = useState("");
  const [fileName, setFileName] = useState("");
  const [used, setUsed] = useState<number | null>(null);

  React.useEffect(() => {
    countToday().then(setUsed).catch(() => setUsed(null));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState("");
  const [shortcuts, setShortcuts] = useState<string[]>(loadShortcuts);

  const run = async (label: string, job: () => Promise<void>) => {
    setNote(`${label}...`);
    try {
      await job();
      setNote("");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Something went wrong.");
    }
  };

  const save = (next: string[]) => {
    setShortcuts(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  };

  const brief = () =>
    run("Preparing your brief", async () => {
      const [events, mail] = await Promise.all([upcomingEvents(1), unreadMail(10)]);
      onAttach("Google: today's calendar", events);
      onAttach("Google: unread mail", mail);
      onInsert("Give me my brief for today: schedule first, then the mail that needs action.");
      onClose();
    });

  const remind = () =>
    run("Saving", async () => {
      const at = new Date(when);
      if (!title.trim() || !(at.getTime() > Date.now())) throw new Error("Enter what, and a time in the future.");
      if (!onRemind(title.trim(), at)) throw new Error("Your orbit is full. Finish something first.");
      const google = googleConnected();
      if (google) await addReminder(title.trim(), at);
      setTitle("");
      throw new Error(google ? "Added to your orbit and Google Calendar. Your phone will notify you." : `Added to your orbit on Home. ${ringNote}`);
    });

  const btn = "doom-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border border-[var(--border-glass)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] disabled:opacity-40";
  const field = "w-full rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-glass)] px-2.5 py-1.5 text-xs outline-none";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div role="dialog" aria-label="Tools" onClick={(e) => e.stopPropagation()} className="w-full max-w-md max-h-[85vh] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-main)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Tools</h2>
          <button type="button" onClick={onClose} title="Close"><X className="w-4 h-4" /></button>
        </div>

        <section className="space-y-2">
          <h3 className="text-xs font-semibold">Gmail &amp; Calendar</h3>
          {!GOOGLE_CLIENT_ID ? (
            <p className="text-xs text-[var(--text-muted)]">Google tools are not available yet.</p>
          ) : !connected ? (
            <>
              <p className="text-xs text-[var(--text-muted)]">Connect to attach your mail, calendar or Drive files to a chat.</p>
              <button type="button" className={btn} onClick={() => run("Connecting", async () => { await connectGoogle(); setConnected(true); void onCalendar().catch(() => {}); })}>Connect Google</button>
            </>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btn} onClick={brief}><Sunrise className="w-3.5 h-3.5" /> Brief me</button>
                <button type="button" className={btn} onClick={() => run("Reading mail", async () => { onAttach("Google: unread mail", await unreadMail()); onClose(); })}><Mail className="w-3.5 h-3.5" /> Unread mail</button>
                <button type="button" className={btn} onClick={() => run("Reading calendar", async () => { onAttach("Google: calendar", await upcomingEvents()); onClose(); })}><Calendar className="w-3.5 h-3.5" /> This week</button>
              </div>
              <div className="flex gap-2">
                <input className={field} placeholder="Drive file name" value={fileName} maxLength={100} onChange={(e) => setFileName(e.target.value)} />
                <button type="button" className={`${btn} shrink-0`} disabled={!fileName.trim()} onClick={() => run("Searching Drive", async () => { const f = await driveFile(fileName.trim()); onAttach(`Google: ${f.name}`, f.text); onClose(); })}><HardDrive className="w-3.5 h-3.5 shrink-0" /> Attach</button>
              </div>
              <button type="button" className={btn} onClick={() => { disconnectGoogle(); setConnected(false); void onCalendar(); }}>Disconnect</button>
            </>
          )}
          {GOOGLE_CLIENT_ID && <p className="text-xs text-[var(--text-muted)]">Mail and files you attach are sent to the AI provider to answer you. Free AI tiers may use them for training, so don&apos;t attach anything private.</p>}
        </section>

        {apps.length > 0 && <AppsSection apps={apps} authHeaders={authHeaders} onChanged={onApps} btn={btn} field={field} onAttach={(files) => { files.forEach((f) => onAttach(f.name, f.text)); onClose(); }} />}

        <section className="space-y-2">
          <h3 className="text-xs font-semibold">Reminder</h3>
          <input className={field} placeholder="What should I remind you about?" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          <input className={field} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          <button type="button" className={btn} onClick={remind}><Bell className="w-3.5 h-3.5" /> Set reminder</button>
        </section>

        <section className="space-y-2">
          <h3 className="text-xs font-semibold">Shortcuts</h3>
          <div className="space-y-1">
            {[...BUILT_IN, ...shortcuts].map((s, i) => (
              <div key={i} className="flex gap-1">
                <button type="button" className={`${btn} flex-1 text-left`} onClick={() => { onInsert(s); onClose(); }}><span className="truncate">{s}</span></button>
                {i >= BUILT_IN.length && <button type="button" title="Delete" onClick={() => save(shortcuts.filter((x) => x !== s))}><X className="w-3.5 h-3.5" /></button>}
              </div>
            ))}
          </div>
          <button type="button" className={btn} disabled={!input.trim()} onClick={() => save([...shortcuts.filter((x) => x !== input.trim()), input.trim()].slice(-20))}>Save typed message as shortcut</button>
        </section>

        <button type="button" className={btn} onClick={onDownloadChat}><Download className="w-3.5 h-3.5" /> Download this chat to share</button>
        {used !== null && <p className="text-xs text-[var(--text-muted)]">Messages sent today: {used}</p>}
        {note && <p role="status" className="text-xs text-[var(--accent)]">{note}</p>}
      </div>
    </div>
  );
}
