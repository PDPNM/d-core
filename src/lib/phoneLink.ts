import type { SupabaseClient } from "@supabase/supabase-js";
import { linkReminders, unlinkReminders } from "./nativeBridge";

/**
 * Lets the Android app check the account's reminders by itself, so it knows when one was finished on
 * another device. Its key can only read reminders, and the account only stores the key's fingerprint.
 */
const URL_ = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
const KEY = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();

export async function linkPhone(supabase: SupabaseClient, userId: string): Promise<boolean> {
  try {
    for (let round = 0; round < 2; round++) {
      const fingerprint = linkReminders(URL_, KEY);
      if (!/^[0-9a-f]{64}$/.test(fingerprint)) return false;
      const { data } = await supabase.from("phone_links").select("fingerprint").eq("fingerprint", fingerprint);
      if (data?.length) return true;
      const { error } = await supabase.from("phone_links").insert({ fingerprint, user_id: userId });
      if (!error) return true;
      // Left over from another account on this phone: start again with a new key.
      if (error.code !== "23505") return false;
      unlinkReminders();
    }
  } catch {
    // Offline: the phone still rings what it knows.
  }
  return false;
}

/** Call before signing out, while the account can still remove its own record. */
export async function forgetPhone(supabase: SupabaseClient): Promise<void> {
  try {
    const fingerprint = linkReminders(URL_, KEY);
    if (fingerprint) await supabase.from("phone_links").delete().eq("fingerprint", fingerprint);
  } catch {
    // Records not seen for 90 days are removed by the database.
  }
  unlinkReminders();
}
