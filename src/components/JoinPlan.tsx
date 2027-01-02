"use client";

import React, { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { planName, type PlanId } from "@/lib/plans";

interface Invite { from: string | null; plan: PlanId; full: boolean; in: boolean }
const KEY = "leander_join";

/** Opens when someone follows an invite link. Nothing happens until they say yes. */
export default function JoinPlan({ supabase, onJoined }: { supabase: SupabaseClient; onJoined: () => void }) {
  const [code, setCode] = useState("");
  const [invite, setInvite] = useState<Invite | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const got = readInvite();
    if (!got) return;
    setCode(got);
    void supabase.rpc("group_invite", { code: got }).then(({ data, error }) => {
      if (data?.plan) setInvite(data as Invite);
      else setNote(error ? "Could not open the invite. Please try the link again." : "This invite does not work any more. Ask for a new one.");
    });
  }, [supabase]);

  const close = () => {
    sessionStorage.removeItem(KEY);
    setCode("");
  };
  const join = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("join_group", { code });
    setBusy(false);
    if (error) return setNote(error.code === "P0001" || error.code === "42501" ? error.message : "That did not work. Please try again.");
    onJoined();
    close();
  };

  if (!code || (!invite && !note)) return null;
  const can = invite && !invite.full && !invite.in && !note;
  const btn = "doom-btn px-4 py-2.5 rounded-[10px] text-sm font-medium disabled:opacity-40";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div role="dialog" aria-modal="true" aria-label="Plan invite" className="w-full max-w-sm rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-main)] p-5">
        <h2 className="font-display text-xl font-semibold">{invite ? `Join a ${planName(invite.plan)} plan` : "Plan invite"}</h2>
        {note ? <p role="status" className="mt-2 text-sm">{note}</p>
          : invite!.in ? <p className="mt-2 text-sm">You are already on this plan.</p>
          : invite!.full ? <p className="mt-2 text-sm">This plan is full. Ask {invite!.from || "the person who invited you"} to free a place.</p>
          : (
            <>
              <p className="mt-2 text-sm break-words"><strong className="font-semibold">{invite!.from || "Someone"}</strong> invites you to share their plan. It costs you nothing.</p>
              <p className="mt-2 text-sm text-[var(--text-muted)]">They will see your email and how much you use, never your chats. You can leave at any time.</p>
            </>
          )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={`${btn} border border-[var(--border-strong)] hover:bg-[var(--accent-soft)]`} onClick={close}>{can ? "Not now" : "Close"}</button>
          {can && <button type="button" disabled={busy} className={`${btn} bg-[var(--accent-fill)] text-[var(--on-accent)]`} onClick={() => void join()}>Join</button>}
        </div>
      </div>
    </div>
  );
}

/** Takes the code out of the address, and keeps it in this tab while the person signs in. */
export function readInvite(): string {
  const got = /^#join=([0-9a-f]{64})$/.exec(window.location.hash)?.[1];
  if (got) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    try { sessionStorage.setItem(KEY, got); } catch { /* the link can be opened again */ }
    return got;
  }
  try { return sessionStorage.getItem(KEY) || ""; } catch { return ""; }
}
