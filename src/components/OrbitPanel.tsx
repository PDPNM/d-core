"use client";

import React, { useEffect, useRef, useState } from "react";
import { MessageSquare, Plus, Repeat } from "lucide-react";
import { fullLabel, parseWhen, RING_TARGETS, TITLE_MAX, whenLabel, type OrbitItem } from "@/lib/orbit";
import { ODD_REPEAT, repeatChoices, repeatLabel, splitTimes } from "@/lib/repeat";

const chip = "doom-btn h-9 px-3 rounded-[10px] border border-[var(--border-strong)] text-sm hover:bg-[var(--accent-soft)]";

export function OrbitAdd({ now, onAdd }: { now: number; onAdd: (title: string, due: Date | null, threadId: null, repeat: string | null) => boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [full, setFull] = useState(false);
  const all = text.trim() ? splitTimes(text).map((t) => parseWhen(t)) : [];
  const got = all[0] ?? null;

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="doom-btn w-full flex items-center gap-3 h-11 px-3 rounded-[10px] text-left text-base text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--accent-soft)]">
        <Plus className="w-[18px] h-[18px] shrink-0 text-[var(--accent)]" /> Add a reminder
      </button>
    );

  return (
    <form
      className="px-3 py-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!got?.title) return;
        if (all.map((g) => onAdd(g.title, g.due, null, g.repeat)).every(Boolean)) {
          setText("");
          setOpen(false);
        } else setFull(true);
      }}
    >
      <div className="flex gap-2">
        <input
          autoFocus
          value={text}
          maxLength={TITLE_MAX + 40}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
          aria-label="What to remember, and when"
          placeholder="Gym every Monday at 7am"
          className="min-w-0 flex-1 h-11 px-3 rounded-[10px] bg-[var(--bg-panel)] border border-[var(--border-strong)] focus:border-[var(--accent)] outline-none text-base"
        />
        <button type="submit" disabled={!got?.title} className="doom-btn h-11 px-4 rounded-[10px] bg-[var(--accent-fill)] text-[var(--on-accent)] text-sm font-semibold disabled:opacity-40">Add</button>
      </div>
      <p role="status" className="mt-1.5 h-5 text-sm text-[var(--text-muted)] truncate">
        {full ? "Your orbit is full. Finish something first." : ODD_REPEAT.test(text) ? "It can repeat by day, weekday, month or year. Anything else rings once." : got ? (got.title ? `${got.title}: ${fullLabel({ due: got.due?.toISOString() ?? null, repeat: got.repeat }, now)}${all.slice(1).map((g) => `, and ${whenLabel(g.due?.toISOString() ?? null, now)}`).join("")}` : "Say what to remember too.") : "Type it the way you would say it."}
      </p>
    </form>
  );
}

interface Props {
  /** Soonest first. */
  items: OrbitItem[];
  now: number;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onStart: (item: OrbitItem) => void;
  onMove: (item: OrbitItem, due: Date) => void;
  /** Returns what is left when it repeats, or null when it is finished. */
  onDone: (item: OrbitItem) => OrbitItem | null;
  onRemove: (item: OrbitItem) => void;
  onRepeat: (item: OrbitItem, repeat: string | null) => void;
  onUndo: (item: OrbitItem) => void;
}

/** The same things as the planets, in words. Every planet action also works from here by keyboard. */
export default function OrbitPanel({ items, now, selected, onSelect, onStart, onMove, onDone, onRemove, onRepeat, onUndo }: Props) {
  const [gone, setGone] = useState<{ item: OrbitItem; note: string } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!gone) return;
    const t = window.setTimeout(() => setGone(null), 7000);
    return () => window.clearTimeout(t);
  }, [gone]);

  useEffect(() => {
    if (selected) listRef.current?.querySelector('[aria-expanded="true"]')?.closest("li")?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const finish = (item: OrbitItem) => {
    const left = onDone(item);
    if (!item.id.startsWith("chat:")) setGone({ item, note: left ? `Done. Next: ${whenLabel(left.due, now)}` : `Removed ${item.title}` });
    onSelect(null);
  };
  const remove = (item: OrbitItem) => {
    if (item.id.startsWith("chat:")) return finish(item);
    onRemove(item);
    setGone({ item, note: `Removed ${item.title}` });
    onSelect(null);
  };

  return (
    <>
      <ul ref={listRef} className="lg:max-h-[264px] lg:overflow-y-auto">
        {items.map((item) => {
          const open = selected === item.id;
          const late = Boolean(item.due) && Date.parse(item.due!) <= now;
          const pinned = item.id.startsWith("chat:");
          return (
            <li key={item.id} className={open ? "rounded-[12px] bg-[var(--accent-soft)]" : ""}>
              <div className="flex items-center">
                {item.thread_id ? (
                  <span className="w-11 h-11 shrink-0 grid place-items-center"><MessageSquare className="w-[18px] h-[18px] text-[var(--accent)]" /></span>
                ) : (
                  <button type="button" onClick={() => finish(item)} aria-label={`Done: ${item.title}`} title="Done" className="group w-11 h-11 shrink-0 grid place-items-center">
                    <span className="w-[18px] h-[18px] rounded-full border-2 border-[var(--accent)] group-hover:bg-[var(--accent)]" />
                  </button>
                )}
                <button type="button" aria-expanded={open} onClick={() => onSelect(open ? null : item.id)} className="doom-btn min-w-0 flex-1 min-h-11 pr-3 flex items-center justify-between gap-3 text-left rounded-[10px]">
                  <span className="truncate text-base">{item.title}</span>
                  <span className={`shrink-0 text-sm inline-flex items-center gap-1.5 ${late ? "font-semibold text-[var(--accent)]" : "text-[var(--text-muted)]"}`}>{item.repeat && <Repeat role="img" aria-label={repeatLabel(item.repeat)} className="w-3.5 h-3.5" />}{pinned ? "Pinned chat" : whenLabel(item.due, now)}</span>
                </button>
              </div>
              {open && (
                <div className="flex flex-wrap gap-2 px-3 pb-3">
                  <button type="button" onClick={() => onStart(item)} className="doom-btn h-9 px-3.5 rounded-[10px] bg-[var(--accent-fill)] text-[var(--on-accent)] text-sm font-semibold">{item.thread_id ? "Open chat" : "Start now"}</button>
                  {RING_TARGETS.slice(1).map((r) => (
                    <button key={r.label} type="button" className={chip} onClick={() => { onMove(item, r.due(new Date())); onSelect(null); }}>{r.label}</button>
                  ))}
                  {item.due && !pinned && (
                    <select aria-label="Repeat" value={item.repeat ?? ""} onChange={(e) => onRepeat(item, e.target.value || null)} className={`${chip} max-w-full bg-[var(--bg-panel)]`}>
                      <option value="">{item.repeat ? "Stop repeating" : "Does not repeat"}</option>
                      {item.repeat && !repeatChoices(item.due).some((c) => c.value === item.repeat) && <option value={item.repeat}>{repeatLabel(item.repeat)}</option>}
                      {repeatChoices(item.due).map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                    </select>
                  )}
                  <button type="button" className={chip} onClick={() => remove(item)}>{pinned ? "Unpin" : "Remove"}</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {gone && (
        <p role="status" className="px-3 h-9 flex items-center gap-3 text-sm text-[var(--text-muted)]">
          <span className="truncate">{gone.note}</span>
          <button type="button" onClick={() => { onUndo(gone.item); setGone(null); }} className="shrink-0 font-semibold text-[var(--accent)]">Undo</button>
        </p>
      )}
    </>
  );
}
