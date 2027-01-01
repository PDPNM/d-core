"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { setPhoneReminders } from "./nativeBridge";
import { registerDevice } from "./push";
import { TITLE_MAX, type OrbitItem } from "./orbit";
import { linkPhone } from "./phoneLink";
import { AHEAD, comingTimes, isRepeat, nextTime } from "./repeat";

const MAX_ITEMS = 60;
interface Saved { items: OrbitItem[]; /** Not yet saved to the account. */ dirty: string[]; gone: string[] }
const EMPTY: Saved = { items: [], dirty: [], gone: [] };

const keyFor = (userId: string | null) => `doom_orbit_${userId || "guest"}`;
const isItem = (x: unknown): x is OrbitItem => {
  const i = x as OrbitItem;
  return Boolean(i) && typeof i.id === "string" && typeof i.title === "string" && (i.due === null || !Number.isNaN(Date.parse(i.due)));
};

const clean = (i: OrbitItem): OrbitItem => ({ ...i, repeat: i.due && isRepeat(i.repeat) ? i.repeat : null });

function read(key: string): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    if (!v) return EMPTY;
    const list = (x: unknown) => (Array.isArray(x) ? x : []);
    return { items: list(v.items).filter(isItem).map(clean), dirty: list(v.dirty).map(String), gone: list(v.gone).map(String) };
  } catch {
    return EMPTY;
  }
}

/** Removes this account's orbit from the device. Anything not yet saved to the account stays, unless forced. */
export function forgetOrbit(userId: string | null, force = false) {
  const s = read(keyFor(userId));
  if (force || (!s.dirty.length && !s.gone.length)) localStorage.removeItem(keyFor(userId));
}

const later = (i: OrbitItem) => comingTimes(i, Date.now()).map((t) => new Date(t).toISOString());

async function notify({ id, title }: OrbitItem) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try {
    // Phones only allow notifications through the service worker.
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification("Leander reminder", { body: title, icon: "/icon.svg", tag: `orbit-${id}` });
    else new Notification("Leander reminder", { body: title, tag: `orbit-${id}` });
  } catch {
    // The orbit itself still shows it as due.
  }
}

/** Saves on the device first, then to the account, so it also works offline. */
export function useOrbit(supabase: SupabaseClient | null, userId: string | null) {
  const [saved, setSaved] = useState<Saved>(EMPTY);
  const [now, setNow] = useState(() => Date.now());
  const ref = useRef<Saved>(EMPTY);
  const keyRef = useRef("");
  const syncing = useRef(false);
  /** True when this device is alerted even with Leander closed. */
  const [ringsClosed, setRingsClosed] = useState(false);
  /** True when other news, such as a finished job, can reach this device too. The phone app only rings reminders. */
  const [newsClosed, setNewsClosed] = useState(false);

  /** The phone app refuses to ring until its notifications are allowed. */
  const [phoneMuted, setPhoneMuted] = useState(false);

  const linked = useRef(false);

  /** The phone may fetch the account's list by itself only when nothing here is still waiting to be saved. */
  const tellPhone = useCallback(() => {
    const { items, dirty, gone } = ref.current;
    return setPhoneReminders(items, linked.current && !dirty.length && !gone.length);
  }, []);

  const register = useCallback(async () => {
    const phone = tellPhone();
    setPhoneMuted(phone === false);
    if (phone !== null) {
      setRingsClosed(phone);
      const key = keyRef.current;
      const done = supabase && userId ? await linkPhone(supabase, userId) : false;
      // Someone may have signed out meanwhile.
      linked.current = done && keyRef.current === key;
      tellPhone();
      return;
    }
    const ok = supabase && userId ? await registerDevice(supabase, userId) : false;
    setRingsClosed(ok);
    setNewsClosed(ok);
  }, [supabase, userId, tellPhone]);

  useEffect(() => {
    // The service worker is still being set up right after opening.
    const t = window.setTimeout(() => void register(), 1500);
    return () => window.clearTimeout(t);
  }, [register]);

  const write = useCallback((next: Saved) => {
    ref.current = next;
    setSaved(next);
    try {
      localStorage.setItem(keyRef.current, JSON.stringify(next));
    } catch {
      // Storage is full or blocked; the account copy still saves.
    }
  }, []);

  const sync = useCallback(async () => {
    if (!supabase || !userId || syncing.current) return;
    syncing.current = true;
    const key = keyRef.current;
    try {
      for (let round = 0; round < 3; round++) {
        const { items, dirty, gone } = ref.current;
        const rows = items.filter((i) => dirty.includes(i.id));
        if (rows.length) {
          const { error } = await supabase.from("orbit_items").upsert(rows.map((i) => ({ id: i.id, title: i.title, due: i.due, repeat: i.repeat ?? null, later: later(i), thread_id: i.thread_id, created_at: i.created_at, user_id: userId })));
          if (error) return;
        }
        if (gone.length) {
          const { error } = await supabase.from("orbit_items").delete().in("id", gone);
          if (error) return;
        }
        const { data, error } = await supabase.from("orbit_items").select("id,title,due,repeat,later,thread_id,created_at").order("created_at").limit(MAX_ITEMS);
        if (error || !data || keyRef.current !== key) return;
        // Changes made while this was running are kept and sent in the next round.
        const cur = ref.current;
        const stillDirty = cur.dirty.filter((id) => !dirty.includes(id) || cur.items.find((i) => i.id === id) !== items.find((i) => i.id === id));
        const stillGone = cur.gone.filter((id) => !gone.includes(id));
        const mine = cur.items.filter((i) => stillDirty.includes(i.id));
        const rowsNow = data as (OrbitItem & { later?: string[] })[];
        // The database only knows the times it was given: top them up long before they run out.
        for (const r of rowsNow) {
          if (isItem(r) && isRepeat(r.repeat) && (r.later?.length ?? 0) < AHEAD / 2) {
            const times = later(r);
            if (times.length > (r.later?.length ?? 0)) await supabase.from("orbit_items").update({ later: times }).eq("id", r.id);
          }
        }
        const theirs = rowsNow
          .filter((i) => isItem(i) && !stillGone.includes(i.id) && !stillDirty.includes(i.id))
          .map(({ id, title, due, repeat, thread_id, created_at }) => clean({ id, title, due, repeat, thread_id, created_at }));
        write({ items: [...theirs, ...mine], dirty: stillDirty, gone: stillGone });
        if (!stillDirty.length && !stillGone.length) return;
      }
    } catch {
      // Offline: it stays on the device and is sent next time.
    } finally {
      syncing.current = false;
    }
  }, [supabase, userId, write]);

  useEffect(() => {
    keyRef.current = keyFor(userId);
    linked.current = false;
    ref.current = read(keyRef.current);
    setSaved(ref.current);
    void sync();
    const onStorage = (e: StorageEvent) => {
      if (e.key !== keyRef.current) return;
      ref.current = read(keyRef.current);
      setSaved(ref.current);
    };
    const onBack = () => {
      if (document.hidden) return;
      setNow(Date.now());
      void register();
      void sync();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", onBack);
    document.addEventListener("visibilitychange", onBack);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", onBack);
      document.removeEventListener("visibilitychange", onBack);
    };
  }, [userId, sync, register]);

  const put = useCallback((item: OrbitItem) => {
    const s = ref.current;
    write({
      items: [...s.items.filter((i) => i.id !== item.id), item],
      dirty: [...s.dirty.filter((x) => x !== item.id), item.id],
      gone: s.gone.filter((x) => x !== item.id),
    });
    setNow(Date.now());
    void sync();
  }, [sync, write]);

  const askToRing = useCallback(() => {
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().then(register).catch(() => {});
  }, [register]);

  /** Returns false when the orbit is full. */
  const add = useCallback((title: string, due: Date | null, threadId: string | null = null, repeat: string | null = null): boolean => {
    const name = title.trim().slice(0, TITLE_MAX);
    if (!name || ref.current.items.length >= MAX_ITEMS) return false;
    put({ id: crypto.randomUUID(), title: name, due: due?.toISOString() ?? null, repeat: due ? repeat : null, thread_id: threadId, created_at: new Date().toISOString() });
    if (due) askToRing();
    return true;
  }, [put, askToRing]);

  const move = useCallback((id: string, due: Date) => {
    const item = ref.current.items.find((i) => i.id === id);
    if (item) put({ ...item, due: due.toISOString() });
  }, [put]);

  const remove = useCallback((id: string) => {
    const s = ref.current;
    write({ items: s.items.filter((i) => i.id !== id), dirty: s.dirty.filter((x) => x !== id), gone: [...s.gone.filter((x) => x !== id), id] });
    void sync();
  }, [sync, write]);

  /** Ticks one off. Something that repeats moves to its next time instead. Returns what is left of it. */
  const finish = useCallback((item: OrbitItem): OrbitItem | null => {
    const next = item.repeat ? nextTime(item.repeat, Math.max(Date.now(), item.due ? Date.parse(item.due) : 0)) : null;
    if (!next) {
      remove(item.id);
      return null;
    }
    const moved = { ...item, due: next.toISOString() };
    put(moved);
    return moved;
  }, [put, remove]);

  // Wake up when the next one is due, and at least once a minute while something has a time.
  const { items } = saved;
  useEffect(() => {
    // Read from the ref: right after opening, the list on screen is still empty.
    const phone = tellPhone();
    if (phone === null) return;
    setRingsClosed(phone);
    setPhoneMuted(!phone);
  }, [saved, tellPhone]);
  useEffect(() => {
    const times = items.filter((i) => i.due).flatMap((i) => [Date.parse(i.due!), ...comingTimes(i, Date.now() - 1000, 1)].map((t) => ({ i, t })));
    if (!times.length) return;
    const from = Date.now();
    const next = Math.min(...times.map((x) => x.t).filter((t) => t > from), from + 60000);
    const timer = window.setTimeout(() => {
      const to = Date.now();
      times.filter((x) => x.t > from && x.t <= to).forEach((x) => void notify(x.i));
      setNow(to);
    }, Math.max(250, next - from + 20));
    return () => window.clearTimeout(timer);
  }, [items, now]);

  /** What to tell someone who just added a reminder with a time. */
  const ringNote = ringsClosed
    ? "I'll alert you on this device, even if Leander is closed."
    : phoneMuted
      ? "To be alerted, allow notifications for this app in your phone's settings."
      : "I can only ring while Leander is open.";

  return useMemo(() => ({ items, now, ringsClosed, newsClosed, ringNote, add, put, move, finish, remove, askToRing }), [items, now, ringsClosed, newsClosed, ringNote, add, put, move, finish, remove, askToRing]);
}

export type Orbit = ReturnType<typeof useOrbit>;
