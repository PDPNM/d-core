"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Copy, Link2, UserMinus } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { planName, type PlanId } from "@/lib/plans";

interface Group {
  plan: PlanId; seats: number; until: string; active: boolean; payer: boolean; from: string | null; count: number;
  people: { id: string; email: string | null; you: boolean; used: number }[] | null;
}

/** Who shares this plan. Only the person who pays sees the others, and never what they wrote. */
export default function SharedPlan({ supabase, onChanged }: { supabase: SupabaseClient; onChanged: () => void }) {
  const [group, setGroup] = useState<Group | null>(null);
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  /** The person about to be removed, or "me" when leaving. */
  const [sure, setSure] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("my_group");
    if (!error) setGroup(data?.plan ? (data as Group) : null);
  }, [supabase]);
  useEffect(() => void load(), [load]);

  const call = async (name: string, args?: object) => {
    setBusy(true);
    setNote("");
    const { data, error } = await supabase.rpc(name, args);
    setBusy(false);
    setSure("");
    if (error) setNote(error.code === "P0001" || error.code === "42501" ? error.message : "That did not work. Please try again.");
    return { data, ok: !error };
  };
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNote("Link copied.");
    } catch {
      setNote("Press and hold the link to copy it.");
    }
  };
  const invite = async () => {
    const { data, ok } = await call("invite_to_group");
    if (!ok) return;
    // After the #, so the code never reaches a server's logs.
    const made = `${window.location.origin}/#join=${data}`;
    setLink(made);
    await copy(made);
  };
  const remove = async (id: string) => {
    if ((await call("remove_from_group", { who: id })).ok) {
      setLink("");
      await load();
    }
  };
  const leave = async () => {
    if ((await call("leave_group")).ok) {
      setGroup(null);
      onChanged();
    }
  };

  if (!group) return null;
  const btn = "doom-btn inline-flex items-center gap-2 px-3 py-2 rounded-[10px] text-sm border border-[var(--border-strong)] hover:bg-[var(--accent-soft)] disabled:opacity-40";
  const left = group.seats - group.count;

  return (
    <section aria-label="Your shared plan" className="mt-5 rounded-2xl bg-[var(--accent-soft)] p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-base font-semibold">Your {group.plan === "team" ? "team" : "family"}</h3>
        <span className="text-sm text-[var(--text-muted)] tabular-nums">{group.count} of {group.seats} places taken</span>
      </div>
      {!group.active && <p className="mt-1 text-sm">The {planName(group.plan)} plan has ended, so nobody here can use it now.</p>}
      {group.people ? (
        <>
          <ul className="mt-2 divide-y divide-[var(--border-glass)]">
            {group.people.map((p) => (
              <li key={p.id} className="py-2.5 flex items-center gap-3 text-sm">
                <span className="min-w-0 flex-1 truncate">{p.you ? "You" : p.email || "No email"}</span>
                <span className="shrink-0 text-[var(--text-muted)] tabular-nums">{p.used}% used</span>
                {!p.you && (sure === p.id
                  ? <button type="button" disabled={busy} className="shrink-0 font-medium text-[var(--accent)] py-1" onClick={() => void remove(p.id)}>Remove?</button>
                  : <button type="button" disabled={busy} aria-label={`Remove ${p.email || "this person"}`} title="Remove" className="doom-btn shrink-0 w-8 h-8 grid place-items-center rounded-lg hover:bg-[var(--bg-panel)]" onClick={() => setSure(p.id)}><UserMinus className="w-4 h-4" /></button>)}
              </li>
            ))}
          </ul>
          {group.active && left > 0 && <button type="button" disabled={busy} className={`${btn} mt-2`} onClick={() => void invite()}><Link2 className="w-4 h-4" /> {link ? "Make a new link" : "Invite with a link"}</button>}
          {link && (
            <div className="mt-2 flex items-center gap-2">
              <input readOnly aria-label="Invite link" value={link} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-glass)] px-2.5 py-2 text-sm outline-none" />
              <button type="button" aria-label="Copy link" title="Copy" className={btn} onClick={() => void copy(link)}><Copy className="w-4 h-4" /></button>
            </div>
          )}
          <p className="mt-2 text-sm text-[var(--text-muted)]">{link ? "The link works for 7 days. Anyone who has it can take a free place, so send it only to people you know." : "You see how much each person used in 30 days, never their chats."}</p>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-[var(--text-muted)]">{group.from || "Someone"} pays for it. They see your email and how much you use, never your chats.</p>
          <button type="button" disabled={busy} className={`${btn} mt-3`} onClick={() => (sure === "me" ? void leave() : setSure("me"))}>{sure === "me" ? "Yes, leave this plan" : "Leave this plan"}</button>
        </>
      )}
      {note && <p role="status" className="mt-2 text-sm text-[var(--accent)]">{note}</p>}
    </section>
  );
}
