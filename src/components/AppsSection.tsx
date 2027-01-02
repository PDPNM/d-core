"use client";

import React, { useEffect, useState } from "react";
import { FileText, Search } from "lucide-react";
import { APP_NAMES, type AppId, type AppState, type AppText } from "@/lib/apps";

interface Props {
  apps: AppState[];
  authHeaders: () => Promise<Record<string, string>>;
  onAttach: (files: AppText[]) => void;
  /** Asks again which apps are connected. */
  onChanged: () => Promise<void>;
  btn: string;
  field: string;
}

const HINT: Record<AppId, string> = { notion: "Words in the page title", slack: "What are you looking for?" };
const MAY: Record<AppId, string> = {
  notion: "Leander can only read the pages you choose, and can't change them.",
  slack: "Leander can only read channels you are in. Direct messages are left out.",
};

/** Connect Notion and Slack, and bring what is in them into the chat. */
export default function AppsSection({ apps, authHeaders, onAttach, onChanged, btn, field }: Props) {
  const [text, setText] = useState<Record<AppId, string>>({ notion: "", slack: "" });
  const [pages, setPages] = useState<{ id: string; title: string; edited: string }[] | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const from = new BroadcastChannel("leander-apps");
    from.onmessage = (e) => {
      setNote(e.data === true ? "" : "It was not connected. Please try again.");
      void onChanged();
    };
    return () => from.close();
  }, [onChanged]);

  const ask = async (body: object) => {
    const res = await fetch("/api/apps", { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeaders()) }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (data.ended) void onChanged();
    if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
    return data;
  };
  const run = async (label: string, job: () => Promise<void>) => {
    setBusy(true);
    setNote(`${label}...`);
    try {
      await job();
      setNote("");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const connect = (app: AppId) => {
    // Opened right on the tap, or the browser blocks it.
    const tab = window.open("", "_blank", "width=560,height=760");
    void run(`Opening ${APP_NAMES[app]}`, async () => {
      if (!tab) throw new Error("Your browser blocked the window. Allow pop-ups for Leander and try again.");
      try {
        tab.location.href = (await ask({ app, do: "start" })).url;
      } catch (e) {
        tab.close();
        throw e;
      }
    });
  };
  const leave = (app: AppId) =>
    run("Disconnecting", async () => {
      await fetch(`/api/apps?app=${app}`, { method: "DELETE", headers: await authHeaders() });
      setPages(null);
      await onChanged();
    });
  const search = (app: AppId) =>
    run(`Looking in ${APP_NAMES[app]}`, async () => {
      if (app === "slack") {
        onAttach((await ask({ app, do: "ask", text: text.slack })).files);
        return;
      }
      const found = (await ask({ app, do: "find", text: text.notion })).pages;
      setPages(found);
      if (!found.length) throw new Error("No page found. Use words from its title, and share the page with Leander in Notion.");
    });

  return (
    <section className="space-y-3">
      {apps.map(({ id, connected, name }) => (
        <div key={id} className="space-y-2">
          <h3 className="text-xs font-semibold">{APP_NAMES[id]}{connected && name && <span className="font-normal text-[var(--text-muted)]"> in {name}</span>}</h3>
          {!connected ? (
            <>
              <p className="text-xs text-[var(--text-muted)]">{MAY[id]}</p>
              <button type="button" className={btn} disabled={busy} onClick={() => connect(id)}>Connect {APP_NAMES[id]}</button>
            </>
          ) : (
            <>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void search(id); }}>
                <input className={field} aria-label={`Search ${APP_NAMES[id]}`} placeholder={HINT[id]} value={text[id]} maxLength={200} onChange={(e) => setText({ ...text, [id]: e.target.value })} />
                <button type="submit" className={`${btn} shrink-0`} disabled={busy || !text[id].trim()}><Search className="w-3.5 h-3.5 shrink-0" /> Search</button>
              </form>
              {id === "notion" && pages && pages.length > 0 && (
                <ul aria-label="Notion pages" className="space-y-1">
                  {pages.map((p) => (
                    <li key={p.id}>
                      <button type="button" disabled={busy} className={`${btn} w-full text-left`} onClick={() => void run("Reading the page", async () => onAttach((await ask({ app: "notion", do: "read", id: p.id, title: p.title })).files))}>
                        <FileText className="w-3.5 h-3.5 shrink-0" /><span className="truncate flex-1">{p.title}</span><span className="shrink-0 text-[var(--text-muted)]">{p.edited}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-[var(--text-muted)]">Or just ask in chat: {id === "notion" ? "“What does my Notion say about the trip?”" : "“What was decided in Slack about the launch?”"}</p>
              <button type="button" className={btn} disabled={busy} onClick={() => void leave(id)}>Disconnect</button>
            </>
          )}
        </div>
      ))}
      {note && <p role="status" className="text-xs text-[var(--accent)]">{note}</p>}
    </section>
  );
}
