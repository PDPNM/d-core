import type { SupabaseClient } from "@supabase/supabase-js";

/** Alerts that arrive when Leander is closed. Each device makes its own signing key, so there is no shared secret to set up. */

const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function subscription(): Promise<{ reg: ServiceWorkerRegistration; sub: PushSubscription | null } | null> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg?.pushManager ? { reg, sub: await reg.pushManager.getSubscription() } : null;
}

/** Returns true only when a closed Leander will really alert this device. */
export async function registerDevice(supabase: SupabaseClient, userId: string): Promise<boolean> {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return false;
    const { data: ready } = await supabase.rpc("reminder_alerts_ready");
    if (ready !== true) return false;
    const found = await subscription();
    if (!found) return false;

    if (found.sub) {
      const { data } = await supabase.from("push_devices").update({ seen_at: new Date().toISOString() }).eq("endpoint", found.sub.endpoint).select("endpoint");
      if (data?.length) return true;
      // Left over from another account or an expired record.
      await found.sub.unsubscribe();
    }

    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    const { d } = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const sub = await found.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
    const keys = sub.toJSON().keys;
    const { error } = await supabase.from("push_devices").insert({
      endpoint: sub.endpoint,
      user_id: userId,
      p256dh: keys?.p256dh,
      auth: keys?.auth,
      public_key: b64url(publicKey),
      private_key: d,
    });
    if (error) await sub.unsubscribe();
    return !error;
  } catch {
    return false;
  }
}

/** Call before signing out, while the account can still remove its own record. */
export async function forgetDevice(supabase: SupabaseClient): Promise<void> {
  try {
    const sub = (await subscription())?.sub;
    if (!sub) return;
    await supabase.from("push_devices").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe();
  } catch {
    // Records not seen for 60 days are removed by the database.
  }
}
