"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isExam, type Exam } from "./exam";

const MAX_EXAMS = 10;
interface Saved { exams: Exam[]; /** Not yet saved to the account. */ dirty: string[]; gone: string[] }
const EMPTY: Saved = { exams: [], dirty: [], gone: [] };
const keyFor = (userId: string | null) => `doom_exams_${userId || "guest"}`;

function read(key: string): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    const list = (x: unknown) => (Array.isArray(x) ? x : []);
    return v ? { exams: list(v.exams).filter(isExam), dirty: list(v.dirty).map(String), gone: list(v.gone).map(String) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

/** Removes this account's exams from the device. Anything not yet saved to the account stays, unless forced. */
export function forgetExams(userId: string | null, force = false) {
  const s = read(keyFor(userId));
  if (force || (!s.dirty.length && !s.gone.length)) localStorage.removeItem(keyFor(userId));
}

/** Saved on the device first, then to the account. The newest copy of an exam wins. */
export function useExams(supabase: SupabaseClient | null, userId: string | null) {
  const [saved, setSaved] = useState<Saved>(EMPTY);
  const ref = useRef<Saved>(EMPTY);
  const keyRef = useRef("");
  const busy = useRef(false);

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
    if (!supabase || !userId || busy.current) return;
    busy.current = true;
    const key = keyRef.current;
    try {
      for (let round = 0; round < 3; round++) {
        const { dirty, gone } = ref.current;
        if (gone.length) {
          const { error } = await supabase.from("exams").delete().in("id", gone);
          if (error) return;
        }
        const { data, error } = await supabase.from("exams").select("id,name,day,topics,items,updated_at").limit(MAX_EXAMS * 2);
        if (error || !data || keyRef.current !== key) return;
        const theirs = (data as Exam[]).filter((e) => isExam(e) && !ref.current.gone.includes(e.id));
        const newer = (mine: Exam) => !theirs.some((t) => t.id === mine.id && Date.parse(t.updated_at) > Date.parse(mine.updated_at));
        const mine = ref.current.exams.filter((e) => ref.current.dirty.includes(e.id) && newer(e));
        if (mine.length) {
          const saving = await supabase.from("exams").upsert(mine.map(({ id, name, day, topics, items, updated_at }) => ({ id, name, day, topics, items, updated_at, user_id: userId })));
          if (saving.error || keyRef.current !== key) return;
        }
        // Changes made while this was running are kept and sent in the next round.
        const cur = ref.current;
        const changed = cur.exams.filter((e) => cur.dirty.includes(e.id) && !(dirty.includes(e.id) && mine.includes(e)) && newer(e));
        const stillGone = cur.gone.filter((id) => !gone.includes(id));
        const kept = [...changed, ...mine.filter((m) => cur.exams.includes(m))];
        write({
          exams: [...theirs.filter((t) => !kept.some((k) => k.id === t.id) && !stillGone.includes(t.id)), ...kept],
          dirty: changed.map((e) => e.id),
          gone: stillGone,
        });
        if (!changed.length && !stillGone.length) return;
      }
    } catch {
      // Offline: it stays on the device and is sent next time.
    } finally {
      busy.current = false;
    }
  }, [supabase, userId, write]);

  useEffect(() => {
    keyRef.current = keyFor(userId);
    ref.current = read(keyRef.current);
    setSaved(ref.current);
    void sync();
    const onBack = () => void (!document.hidden && sync());
    window.addEventListener("online", onBack);
    document.addEventListener("visibilitychange", onBack);
    return () => {
      window.removeEventListener("online", onBack);
      document.removeEventListener("visibilitychange", onBack);
    };
  }, [userId, sync]);

  /** Returns false when there is no room for another exam. */
  const put = useCallback((exam: Exam): boolean => {
    const s = ref.current;
    if (!s.exams.some((e) => e.id === exam.id) && s.exams.length >= MAX_EXAMS) return false;
    const next = { ...exam, updated_at: new Date().toISOString() };
    write({ exams: [...s.exams.filter((e) => e.id !== exam.id), next], dirty: [...new Set([...s.dirty, exam.id])], gone: s.gone });
    void sync();
    return true;
  }, [sync, write]);

  const remove = useCallback((id: string) => {
    const s = ref.current;
    write({ exams: s.exams.filter((e) => e.id !== id), dirty: s.dirty.filter((x) => x !== id), gone: [...s.gone, id] });
    void sync();
  }, [sync, write]);

  return useMemo(() => ({ exams: [...saved.exams].sort((a, b) => a.day.localeCompare(b.day)), put, remove }), [saved, put, remove]);
}

export type Exams = ReturnType<typeof useExams>;
