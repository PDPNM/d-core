"use client";

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

export default function DeleteAccount({ supabase, onDeleted }: { supabase: SupabaseClient; onDeleted: () => Promise<void> }) {
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${data.session?.access_token || ""}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Could not delete the account.");
      if (body.mediaLeft) alert("Your account is deleted, but some generated media could not be removed. Please contact the owner.");
      else alert("Your account and its data are deleted.");
      await onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete the account.");
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 pt-3 border-t border-[var(--border-glass)]">
      <div className="text-xs font-semibold text-red-400">Delete account</div>
      <div className="text-[11px] text-[var(--text-muted)]">
        Permanently removes your login, chats, projects, files and memory. This cannot be undone. Type DELETE to confirm.
      </div>
      <div className="flex gap-2">
        <input
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="DELETE"
          aria-label="Type DELETE to confirm"
          className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs focus:outline-none"
        />
        <button
          type="button"
          disabled={busy || confirm !== "DELETE"}
          onClick={remove}
          className="px-4 py-2 rounded-xl bg-red-500/15 text-red-400 text-xs font-semibold disabled:opacity-40"
        >
          {busy ? "Deleting..." : "Delete"}
        </button>
      </div>
      {error && <div className="text-[11px] text-red-400">{error}</div>}
    </div>
  );
}
