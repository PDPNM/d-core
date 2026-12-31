"use client";

import React, { useMemo, useState } from "react";
import {
  AudioLines, Edit3, Moon, MoreHorizontal, PanelLeft, Pin, Plus, Search, Settings, Sun, Trash2, Wrench, X,
} from "lucide-react";
import NavTabs from "./NavTabs";
import { DoomLogo } from "./DoomLogo";
import { BRAND } from "@/lib/brand";
import type { ChatThread, ThemeMode, WorkspaceMode } from "@/lib/types";

interface Props {
  theme: ThemeMode;
  busy: boolean;
  mode: WorkspaceMode;
  counts: Partial<Record<WorkspaceMode, number>>;
  onMode: (mode: WorkspaceMode) => void;
  threads: ChatThread[];
  activeThreadId: string | null;
  search: string;
  onSearch: (value: string) => void;
  onOpenThread: (id: string) => void;
  onNewChat: () => void;
  onPin: (thread: ChatThread) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onVoice: () => void;
  onTools: () => void;
  onSettings: () => void;
  onToggleTheme: () => void;
  /** Phone slide-over: shows chats only, the tabs live in the bottom bar. */
  sheet?: boolean;
  onClose?: () => void;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}

function groupThreads(threads: ChatThread[]): Array<[string, ChatThread[]]> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const week = today.getTime() - 6 * 86400000;
  const groups: Record<string, ChatThread[]> = { Pinned: [], Today: [], "Last 7 days": [], Older: [] };
  for (const t of threads) {
    const at = new Date(t.updated_at || t.created_at).getTime();
    groups[t.starred ? "Pinned" : at >= today.getTime() ? "Today" : at >= week ? "Last 7 days" : "Older"].push(t);
  }
  return Object.entries(groups).filter(([, list]) => list.length > 0);
}

export default function Sidebar(p: Props) {
  const { sheet = false, collapsed = false } = p;
  const [menuId, setMenuId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [rename, setRename] = useState<{ id: string; title: string } | null>(null);
  const groups = useMemo(() => groupThreads(p.threads), [p.threads]);

  const saveRename = () => {
    if (rename) p.onRename(rename.id, rename.title);
    setRename(null);
  };
  const icon = "doom-btn w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--accent-soft)]";
  const small = "inline-flex items-center gap-1.5 h-8 px-2 rounded-lg text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--accent-soft)]";

  const footer = (
    <>
      <button type="button" onClick={p.onTools} title="Tools" className={icon}><Wrench className="w-[18px] h-[18px]" /></button>
      <button type="button" onClick={p.onSettings} title="Settings" className={icon}><Settings className="w-[18px] h-[18px]" /></button>
      <button type="button" onClick={p.onToggleTheme} title={p.theme === "dark" ? "Use light mode" : "Use dark mode"} className={icon}>
        {p.theme === "dark" ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
      </button>
    </>
  );

  if (collapsed && !sheet) {
    return (
      <aside className="hidden md:flex relative z-30 w-[68px] shrink-0 flex-col items-center gap-2 py-4 px-3 bg-[var(--bg-side)] border-r border-[var(--border-glass)]">
        <button type="button" onClick={p.onToggleCollapsed} title="Show sidebar" className={icon}><PanelLeft className="w-[18px] h-[18px]" /></button>
        <button type="button" onClick={p.onNewChat} title="New chat" className={`${icon} border border-[var(--border-strong)]`}><Plus className="w-[18px] h-[18px]" /></button>
        <button type="button" onClick={p.onVoice} title="Voice" className={icon}><AudioLines className="w-[18px] h-[18px]" /></button>
        <div className="w-full pt-2"><NavTabs placement="side" collapsed mode={p.mode} onChange={p.onMode} counts={p.counts} /></div>
        <div className="mt-auto flex flex-col gap-1">{footer}</div>
      </aside>
    );
  }

  return (
    <aside
      aria-label={sheet ? "Your chats" : undefined}
      className={`${sheet ? "enter-sheet flex w-[min(86vw,320px)] h-full" : "hidden md:flex w-[264px]"} relative z-30 shrink-0 flex-col bg-[var(--bg-side)] border-r border-[var(--border-glass)] px-3 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]`}
    >
      <div className="flex items-center gap-2.5 pl-2 pb-4">
        <DoomLogo size={30} bare thinking={p.busy} theme={p.theme} />
        <span className="font-display text-xl font-bold">{BRAND.name}</span>
        <button
          type="button"
          onClick={sheet ? p.onClose : p.onToggleCollapsed}
          title={sheet ? "Close" : "Hide sidebar"}
          className={`${icon} ml-auto`}
        >
          {sheet ? <X className="w-[18px] h-[18px]" /> : <PanelLeft className="w-[18px] h-[18px]" />}
        </button>
      </div>

      <div className="flex gap-2 pb-3">
        <button type="button" onClick={p.onNewChat} className="doom-btn flex-1 h-10 inline-flex items-center justify-center gap-2 rounded-[10px] bg-[var(--accent-fill)] text-[var(--on-accent)] text-sm font-semibold">
          <Plus className="w-4 h-4" /> New chat
        </button>
        {!sheet && (
          <button type="button" onClick={p.onVoice} className="doom-btn h-10 px-3 inline-flex items-center gap-2 rounded-[10px] border border-[var(--border-strong)] text-sm font-medium hover:bg-[var(--accent-soft)]">
            <AudioLines className="w-4 h-4 text-[var(--accent)]" /> Voice
          </button>
        )}
      </div>

      {!sheet && <NavTabs placement="side" mode={p.mode} onChange={p.onMode} counts={p.counts} />}

      <div className={`relative ${sheet ? "" : "mt-4"}`}>
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
        <input
          id={sheet ? undefined : "doom-chat-search"}
          value={p.search}
          onChange={(e) => p.onSearch(e.target.value)}
          placeholder="Search chats"
          aria-label="Search chats"
          className="field w-full h-9 pl-9 pr-3 rounded-[10px] text-sm"
        />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto mt-2 -mx-1 px-1">
        {groups.length === 0 && (
          <p className="px-2 py-4 text-sm text-[var(--text-muted)]">
            {p.search ? "No chats match that search." : "Your chats will be saved here."}
          </p>
        )}
        {groups.map(([name, list]) => (
          <section key={name} className="pt-3">
            <h3 className="px-2 pb-1 text-xs font-medium text-[var(--text-muted)]">{name}</h3>
            {list.map((t) => {
              const active = t.id === p.activeThreadId;
              const open = menuId === t.id;
              return (
                <div key={t.id} className={`group rounded-[10px] ${active || open ? "bg-[var(--accent-soft)]" : "hover:bg-[var(--bg-elevated)]"}`}>
                  {rename?.id === t.id ? (
                    <input
                      autoFocus
                      aria-label="Chat name"
                      value={rename.title}
                      onChange={(e) => setRename({ id: t.id, title: e.target.value })}
                      onBlur={saveRename}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveRename();
                        if (e.key === "Escape") { e.stopPropagation(); setRename(null); }
                      }}
                      className="field w-full h-9 px-2 rounded-[10px] text-sm"
                    />
                  ) : (
                    <div className="flex items-center">
                      <button type="button" onClick={() => p.onOpenThread(t.id)} aria-current={active || undefined} className="flex-1 min-w-0 h-9 px-2 text-left text-sm truncate rounded-[10px]">
                        {t.title}
                      </button>
                      <button
                        type="button"
                        aria-label={`Options for ${t.title}`}
                        aria-expanded={open}
                        onClick={() => { setMenuId(open ? null : t.id); setConfirmId(null); }}
                        className={`w-8 h-9 shrink-0 inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-main)] rounded-[10px] ${open ? "" : "md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100"}`}
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                  {open && (
                    <div className="flex items-center gap-0.5 px-1 pb-1">
                      {confirmId === t.id ? (
                        <>
                          <button type="button" onClick={() => { p.onDelete(t.id); setMenuId(null); }} className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-red-600 text-white">Delete chat</button>
                          <button type="button" onClick={() => setConfirmId(null)} className={small}>Keep it</button>
                        </>
                      ) : (
                        <>
                          <button type="button" onClick={() => { p.onPin(t); setMenuId(null); }} className={small}><Pin className="w-3.5 h-3.5" /> {t.starred ? "Unpin" : "Pin"}</button>
                          <button type="button" onClick={() => { setRename({ id: t.id, title: t.title }); setMenuId(null); }} className={small}><Edit3 className="w-3.5 h-3.5" /> Rename</button>
                          <button type="button" onClick={() => setConfirmId(t.id)} className={small}><Trash2 className="w-3.5 h-3.5" /> Delete</button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        ))}
      </div>

      <div className="flex items-center gap-1 pt-3 mt-2 border-t border-[var(--border-glass)]">{footer}</div>
    </aside>
  );
}
