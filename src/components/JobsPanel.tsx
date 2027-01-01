"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Check, ChevronLeft, Download, Eye, FileText, Paperclip, Square, Trash2, X } from "lucide-react";
import { firstPlanWith, has, planName, type PlanState } from "@/lib/plans";
import type { JobView } from "@/lib/jobs";
import RichMessageBody from "./RichMessageBody";

interface Props {
  plan: PlanState;
  authHeaders: () => Promise<Record<string, string>>;
  onPlans: () => void;
}
interface Row { id: string; title: string; open: boolean; created_at: string }
type View = JobView & { id: string; title: string };

const MAX = 4_000_000;
const IDEAS = [
  "Clean this Excel sheet, find mistakes in the totals and give me a chart for each month",
  "Turn my notes into a 10-slide PowerPoint and a one-page summary in Word",
  "Find the bug in this project, fix it, run the tests and give me the fixed files",
];
const size = (n: number) => (n < 1000 ? `${n} B` : n < 1_000_000 ? `${Math.round(n / 1000)} KB` : `${(n / 1_000_000).toFixed(1)} MB`);

export default function JobsPanel({ plan, authHeaders, onPlans }: Props) {
  const allowed = has(plan, "job");
  const [jobs, setJobs] = useState<Row[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [task, setTask] = useState("");
  const [link, setLink] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [model, setModel] = useState<"lumen" | "halo">("lumen");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState<{ name: string; html: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const [round, setRound] = useState(0);

  const call = useCallback(async (path: string, init?: RequestInit) => {
    const res = await fetch(`/api/job${path}`, { ...init, headers: await authHeaders() });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || "Something went wrong. Please try again.");
    return res;
  }, [authHeaders]);

  const loadList = useCallback(() => {
    call("").then((r) => r.json()).then((d) => setJobs(d.jobs)).catch((e) => { setJobs([]); setError(e.message); });
  }, [call]);
  useEffect(() => { loadList(); }, [loadList]);

  // Look in every few seconds while it works. The job itself does not need this page.
  useEffect(() => {
    if (!openId) return;
    let on = true;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      let wait = 4000;
      try {
        const v = (await (await call(`?id=${openId}`)).json()) as View;
        if (!on) return;
        setView(v);
        setError("");
        if (v.done) return loadList();
      } catch (e) {
        if (!on) return;
        setError((e as Error).message);
        wait = 10000;
      }
      if (on) timer = setTimeout(look, wait);
    };
    void look();
    return () => { on = false; clearTimeout(timer); };
  }, [openId, round, call, loadList]);

  const show = (id: string | null) => { setOpenId(id); setView(null); setError(""); setTask(""); setAsking(false); };

  const add = (list: FileList | null) => {
    const next = [...files, ...Array.from(list ?? [])].slice(0, 10);
    if (next.reduce((n, f) => n + f.size, 0) > MAX) return setError("The files are too big. Up to 4 MB in all.");
    setError("");
    setFiles(next);
  };

  const send = async () => {
    if (!task.trim() || busy) return;
    setBusy(true);
    setError("");
    const body = new FormData();
    body.set("task", task.trim());
    if (openId) body.set("id", openId);
    else {
      body.set("model", model);
      if (link.trim()) body.set("link", link.trim());
      files.forEach((f) => body.append("files", f));
    }
    try {
      const { id } = await (await call("", { method: "POST", body })).json();
      setTask("");
      setFiles([]);
      setLink("");
      if (openId) { setView((v) => v && { ...v, done: false, files: [] }); setRound((n) => n + 1); } else show(id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    const body = new FormData();
    body.set("id", openId!);
    body.set("stop", "1");
    await call("", { method: "POST", body }).catch((e) => setError(e.message));
  };

  const remove = async () => {
    setBusy(true);
    try {
      await call(`?id=${openId}`, { method: "DELETE" });
      show(null);
      loadList();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const fetchFile = async (f: { id: string; name: string }, look: boolean) => {
    try {
      const blob = await (await call(`?id=${openId}&file=${encodeURIComponent(f.id)}`)).blob();
      if (look) return setPage({ name: f.name, html: await blob.text() });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = f.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const note = error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>;
  const sendButton = (
    <button type="submit" disabled={!task.trim() || busy} title="Start" aria-label="Start" className="doom-btn w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-xl bg-[var(--accent-fill)] text-[var(--on-accent)] disabled:opacity-40">
      <ArrowUp className="w-5 h-5" />
    </button>
  );
  const submit = (e: React.FormEvent) => { e.preventDefault(); void send(); };

  if (!allowed) {
    const needs = firstPlanWith(plan, "job");
    return (
      <div className="flex-1 overflow-y-auto px-4 sm:px-8">
        <div className="max-w-3xl mx-auto py-8 md:py-16">
          <h1 className="page-title">Hand over a whole job</h1>
          <p className="page-lead">Give Leander files or a GitHub project. It works on a computer of its own, runs code, checks the result and gives you finished files.</p>
          <button type="button" onClick={onPlans} className="doom-btn mt-6 h-11 rounded-xl bg-[var(--accent-fill)] px-5 text-sm font-semibold text-[var(--on-accent)]">{needs ? `Comes with ${planName(needs)}` : "See plans"}</button>
        </div>
      </div>
    );
  }

  if (openId) {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <div className="flex items-center gap-2 px-3 sm:px-6 py-2 border-b border-[var(--border-glass)]">
          <button type="button" onClick={() => show(null)} title="All jobs" aria-label="All jobs" className="doom-btn w-9 h-9 shrink-0 grid place-items-center rounded-[10px] hover:bg-[var(--accent-soft)]"><ChevronLeft className="w-5 h-5" /></button>
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold">{view?.title || "Your job"}</h1>
          {view && !view.done && <button type="button" onClick={() => void stop()} className="doom-btn inline-flex items-center gap-1.5 h-9 rounded-[10px] px-3 text-sm font-medium hover:bg-[var(--accent-soft)]"><Square className="w-3.5 h-3.5" /> Stop</button>}
          {asking ? (
            <button type="button" disabled={busy} onClick={() => void remove()} onBlur={() => setAsking(false)} autoFocus className="doom-btn h-9 rounded-[10px] px-3 text-sm font-semibold text-red-400 hover:bg-[var(--accent-soft)]">{busy ? "Deleting..." : "Delete job and files"}</button>
          ) : (
            <button type="button" onClick={() => setAsking(true)} title="Delete job" aria-label="Delete job" className="doom-btn w-9 h-9 shrink-0 grid place-items-center rounded-[10px] hover:bg-[var(--accent-soft)]"><Trash2 className="w-4 h-4" /></button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto px-4 sm:px-8">
          <div className="max-w-3xl mx-auto py-5" aria-live="polite">
            {view?.steps.map((s) =>
              s.who === "step" ? (
                <p key={s.id} className="flex items-center gap-2 py-0.5 text-sm text-[var(--text-muted)]"><Check className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" /><span className="min-w-0 truncate">{s.text}</span></p>
              ) : s.who === "you" ? (
                <p key={s.id} className="my-4 ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-[var(--accent-soft)] px-4 py-2.5 text-base">{s.text}</p>
              ) : (
                <div key={s.id} className="my-4 text-base"><RichMessageBody content={s.text} /></div>
              ))}
            {!view && !error && <p className="text-sm text-[var(--text-muted)]">Opening...</p>}
            {view && !view.done && <p className="mt-4 text-sm text-[var(--text-muted)]">Working. You can close Leander and come back.</p>}
            {view?.end === "limit" && <p className="mt-4 text-sm">This job reached its limit before the end. What was finished is below. Ask for the rest to go on.</p>}
            {view?.end === "failed" && <p className="mt-4 text-sm">This job stopped because of a problem. Ask again below, or start a new one.</p>}
            {view?.done && view.files.length > 0 && (
              <section className="mt-5">
                <h2 className="text-base font-semibold">Your files</h2>
                <ul className="mt-2 divide-y divide-[var(--border-glass)] border-y border-[var(--border-glass)]">
                  {view.files.map((f) => (
                    <li key={f.id} className="flex items-center gap-2 py-2">
                      <FileText className="w-4 h-4 shrink-0 text-[var(--accent)]" />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{f.name}</span>
                      <span className="text-xs text-[var(--text-muted)] tabular-nums">{size(f.size)}</span>
                      {/\.html?$/i.test(f.name) && f.size < 3_000_000 && <button type="button" onClick={() => void fetchFile(f, true)} title={`Open ${f.name}`} aria-label={`Open ${f.name}`} className="doom-btn w-9 h-9 grid place-items-center rounded-[10px] hover:bg-[var(--accent-soft)]"><Eye className="w-4 h-4" /></button>}
                      <button type="button" onClick={() => void fetchFile(f, false)} title={`Download ${f.name}`} aria-label={`Download ${f.name}`} className="doom-btn w-9 h-9 grid place-items-center rounded-[10px] hover:bg-[var(--accent-soft)]"><Download className="w-4 h-4" /></button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {note}
          </div>
        </div>
        {view?.done && (
          <form onSubmit={submit} className="px-4 sm:px-8 pb-3">
            <div className="max-w-3xl mx-auto flex items-center gap-2 field rounded-2xl p-2 pl-4">
              <input value={task} onChange={(e) => setTask(e.target.value)} aria-label="What to change" placeholder="Ask for a change" className="flex-1 min-w-0 h-10 bg-transparent text-base focus:outline-none" />
              {sendButton}
            </div>
          </form>
        )}
        {page && (
          <div role="dialog" aria-modal="true" aria-label={page.name} className="fixed inset-0 z-50 flex flex-col bg-[var(--bg-panel)]">
            <div className="flex items-center gap-2 px-4 py-2 border-b border-[var(--border-glass)]">
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{page.name}</span>
              <button type="button" autoFocus onClick={() => setPage(null)} title="Close" aria-label="Close" className="doom-btn w-9 h-9 grid place-items-center rounded-[10px] hover:bg-[var(--accent-soft)]"><X className="w-4 h-4" /></button>
            </div>
            {/* Made by a job, so it runs with no access to Leander or the login. */}
            <iframe title={page.name} sandbox="allow-scripts" srcDoc={page.html} className="flex-1 w-full border-0 bg-white" />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 sm:px-8">
      <div className="max-w-3xl mx-auto py-8 md:py-16">
        <h1 className="page-title">Hand over a whole job</h1>
        <p className="page-lead">Leander works on a computer of its own, runs code, checks the result and gives you finished files. You can close the app while it works.</p>
        <form onSubmit={submit} className="mt-6 field rounded-2xl p-2">
          <textarea value={task} onChange={(e) => setTask(e.target.value)} rows={3} maxLength={8000} aria-label="What is the job" placeholder="What should be done, and what do you want back?" className="block w-full resize-none bg-transparent px-2 pt-1.5 text-base focus:outline-none" />
          {files.length > 0 && (
            <ul className="flex flex-wrap gap-1.5 px-1 py-1.5">
              {files.map((f, i) => (
                <li key={i} className="inline-flex max-w-full items-center gap-1 rounded-[10px] bg-[var(--accent-soft)] pl-2.5 text-xs font-medium">
                  <span className="truncate">{f.name}</span>
                  <button type="button" onClick={() => setFiles(files.filter((_, n) => n !== i))} title={`Remove ${f.name}`} aria-label={`Remove ${f.name}`} className="w-7 h-7 shrink-0 grid place-items-center"><X className="w-3.5 h-3.5" /></button>
                </li>
              ))}
            </ul>
          )}
          <input value={link} onChange={(e) => setLink(e.target.value)} aria-label="GitHub project link" placeholder="Public GitHub link (optional)" inputMode="url" className="block w-full h-9 bg-transparent px-2 text-sm focus:outline-none" />
          <div className="mt-1 flex items-center gap-2">
            <button type="button" onClick={() => pick.current?.click()} className="doom-btn inline-flex items-center gap-1.5 h-10 rounded-xl px-2.5 text-sm font-medium hover:bg-[var(--accent-soft)]"><Paperclip className="w-4 h-4" /> Files</button>
            <input ref={pick} type="file" multiple hidden aria-label="Add files" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
            <div role="radiogroup" aria-label="Model" className="ml-auto flex rounded-xl bg-[var(--accent-soft)] p-0.5 text-sm font-medium">
              {(["lumen", "halo"] as const).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={model === m} onClick={() => setModel(m)} className={`doom-btn h-9 rounded-[10px] px-3 ${model === m ? "bg-[var(--accent-fill)] text-[var(--on-accent)]" : "text-[var(--text-muted)]"}`}>{m === "lumen" ? "Lumen" : "Halo"}</button>
              ))}
            </div>
            {sendButton}
          </div>
        </form>
        <p className="mt-2 text-sm text-[var(--text-muted)]">Halo is stronger and uses twice the allowance. Up to 10 files, 4 MB in all.</p>
        {note}
        {jobs && jobs.length > 0 ? (
          <section className="mt-10">
            <h2 className="text-base font-semibold">Your jobs</h2>
            <ul className="mt-2 divide-y divide-[var(--border-glass)] border-y border-[var(--border-glass)]">
              {jobs.map((j) => (
                <li key={j.id}>
                  <button type="button" onClick={() => show(j.id)} className="doom-btn w-full flex items-center gap-3 py-3 text-left">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{j.title}</span>
                    <span className="shrink-0 text-sm text-[var(--text-muted)]">{j.open ? "Look in" : new Date(j.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <section className="mt-10">
            <h2 className="text-sm font-medium text-[var(--text-muted)]">Jobs it is good at</h2>
            <ul className="mt-2 divide-y divide-[var(--border-glass)] border-y border-[var(--border-glass)]">
              {IDEAS.map((t) => <li key={t}><button type="button" onClick={() => setTask(t)} className="doom-btn w-full py-3 text-left text-base">{t}</button></li>)}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
