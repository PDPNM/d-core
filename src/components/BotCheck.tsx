"use client";

import { useEffect, useRef } from "react";

/** Cloudflare's "are you human" box. Empty means it is not set up, and then nothing is shown or loaded. */
export const BOT_KEY = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "").trim();

interface Turnstile {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
}

let loading: Promise<Turnstile | null> | null = null;
function load(): Promise<Turnstile | null> {
  const ready = () => (window as unknown as { turnstile?: Turnstile }).turnstile ?? null;
  loading ??= new Promise((done) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => done(ready());
    s.onerror = () => {
      loading = null;
      done(null);
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** Each pass works once, so give this a new `key` after every try. */
export default function BotCheck({ theme, onPass, onFail }: { theme: "dark" | "light"; onPass: (pass: string) => void; onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const calls = useRef({ onPass, onFail });
  useEffect(() => {
    calls.current = { onPass, onFail };
  });

  useEffect(() => {
    let id = "";
    let gone = false;
    let api: Turnstile | null = null;
    void load().then((t) => {
      if (gone || !box.current) return;
      if (!t) return calls.current.onFail();
      api = t;
      id = t.render(box.current, {
        sitekey: BOT_KEY,
        theme,
        size: "flexible",
        callback: (pass: string) => calls.current.onPass(pass),
        "expired-callback": () => calls.current.onPass(""),
        "error-callback": () => calls.current.onFail(),
      });
    });
    return () => {
      gone = true;
      if (api && id) api.remove(id);
    };
  }, [theme]);

  return <div ref={box} className="min-h-[65px]" />;
}
