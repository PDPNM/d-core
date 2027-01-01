"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Search } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { isHeavy, moneyOf, rupees, type OwnerReport, type Person } from "@/lib/owner";
import { getSupabaseClient } from "@/lib/supabase";

const rs = (n: number) => `${n < 0 ? "-" : ""}₹${Math.abs(n) < 10 && n !== 0 ? Math.abs(n).toFixed(1) : Math.round(Math.abs(n)).toLocaleString("en-IN")}`;
const num = (n: number) => n.toLocaleString("en-IN");
const planLabel = (p: string) => p.charAt(0).toUpperCase() + p.slice(1);
const dateOf = (t: string) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

type State = "loading" | "signedout" | "no" | "error" | "ready";

/** The database decides who is an owner. This page only shows what it is given. */
export default function OwnerPage() {
  const [state, setState] = useState<State>("loading");
  const [report, setReport] = useState<OwnerReport | null>(null);
  const [find, setFind] = useState("");
  const [busy, setBusy] = useState("");
  const [asking, setAsking] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async (looked: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) return setState("signedout");
    const { data: session } = await supabase.auth.getSession();
    if (!session.session) return setState("signedout");
    setBusy("load");
    const mine = await supabase.rpc("is_owner");
    if (mine.error || mine.data !== true) {
      setBusy("");
      return setState(mine.error ? "error" : "no");
    }
    const { data, error: failed } = await supabase.rpc("owner_report", { find: looked });
    setBusy("");
    if (failed || !data) return setState("error");
    setReport(data as OwnerReport);
    setState("ready");
  }, []);

  useEffect(() => {
    const theme = localStorage.getItem("doom_theme");
    if (theme === "light" || theme === "dark") document.documentElement.setAttribute("data-theme", theme);
    void load("");
  }, [load]);

  const block = async (p: Person) => {
    if (!p.blocked && asking !== p.id) return setAsking(p.id);
    setAsking("");
    setBusy(p.id);
    setError("");
    const { error: failed } = (await getSupabaseClient()?.rpc("owner_block", { who: p.id, block: !p.blocked })) ?? { error: true };
    if (failed) {
      setBusy("");
      return setError("That did not save. Please try again.");
    }
    await load(find.trim());
  };

  if (state !== "ready" || !report) {
    const text = { loading: "Loading...", signedout: "Sign in to Leander first, then open this page again.", no: "There is nothing here for this account.", error: "This page could not load. Please try again in a minute.", ready: "" }[state];
    return (
      <main className="h-screen grid place-items-center px-6 text-center">
        <div>
          <p>{text}</p>
          {state !== "loading" && <a href="/" className="mt-4 inline-block text-[var(--accent)] underline">Back to {BRAND.name}</a>}
        </div>
      </main>
    );
  }

  const money = moneyOf(report);
  const heavy = report.list.filter((p) => isHeavy(p) && !p.blocked && !p.owner);
  const facts: [string, string, string][] = [
    ["People", num(report.people), `${num(report.joined_today)} joined in the last day`],
    ["Used it today", num(report.active_today), `${num(report.active_week)} this week`],
    ["Requests today", num(report.asked_today), report.reports ? `${num(report.reports)} bad answers reported this month` : "No bad answers reported"],
  ];

  return (
    <main className="h-screen overflow-y-auto">
      <div className="max-w-5xl mx-auto px-4 sm:px-8 py-8 space-y-10">
        <header className="flex items-start justify-between gap-4">
          <div>
            <a href="/" className="text-sm text-[var(--text-muted)] underline">Back to {BRAND.name}</a>
            <h1 className="page-title mt-2">How Leander is doing</h1>
          </div>
          <button type="button" onClick={() => void load(find.trim())} disabled={Boolean(busy)} title="Refresh" aria-label="Refresh" className="doom-btn w-11 h-11 shrink-0 grid place-items-center rounded-xl hover:bg-[var(--accent-soft)]">
            {busy === "load" ? <Loader2 className="w-5 h-5 animate-spin" /> : <RefreshCw className="w-5 h-5" />}
          </button>
        </header>

        <section className="grid gap-8 md:grid-cols-2 md:gap-12">
          <div>
            <h2 className="font-display text-lg font-semibold">Money, a month</h2>
            <dl className="mt-3 text-sm">
              {([["Running plans bring in", money.paid], ["GST and payment fee", -money.taken], ["AI, last 30 days", -money.ai]] as [string, number][]).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2.5 border-b border-[var(--border-glass)]"><dt className="text-[var(--text-muted)]">{k}</dt><dd className="tabular-nums">{rs(v)}</dd></div>
              ))}
              <div className="flex justify-between gap-4 py-3 text-base font-semibold"><dt>{money.left < 0 ? "You are losing" : "You keep"}</dt><dd className="tabular-nums">{rs(Math.abs(money.left))}</dd></div>
            </dl>
            <p className="text-xs text-[var(--text-muted)]">An estimate at ₹100 to the dollar. Hosting and other bills are not in it. AI cost today: {rs(rupees(report.ai_today))}.</p>
          </div>
          <div>
            <h2 className="font-display text-lg font-semibold">People</h2>
            <dl className="mt-3 text-sm">
              {facts.map(([k, v, more]) => (
                <div key={k} className="flex justify-between gap-4 py-2.5 border-b border-[var(--border-glass)]"><dt><span>{k}</span><span className="block text-xs text-[var(--text-muted)]">{more}</span></dt><dd className="text-base font-semibold tabular-nums">{v}</dd></div>
              ))}
              <div className="flex justify-between gap-4 py-2.5"><dt>Paying</dt><dd className="tabular-nums">{report.plans.map((p) => `${planLabel(p.plan)} ${num(p.people)}`).join(", ")}</dd></div>
            </dl>
          </div>
        </section>

        {heavy.length > 0 && (
          <p role="status" className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-panel)] px-4 py-3 text-sm">
            {heavy.length === 1 ? "1 account is" : `${heavy.length} accounts are`} asking far more than a person usually does. It may be a script or a shared account. Look for &quot;Very heavy use&quot; below.
          </p>
        )}

        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold">Accounts</h2>
            <form onSubmit={(e) => { e.preventDefault(); void load(find.trim()); }} className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-3 w-4 h-4 text-[var(--text-muted)]" />
              <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find an email" aria-label="Find an email" className="field w-full h-10 pl-9 pr-3 rounded-[10px] text-base" />
            </form>
          </div>
          {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
          {report.list.length === 0 && <p className="mt-6 text-sm text-[var(--text-muted)]">No account matches that.</p>}
          <ul className="mt-3">
            {report.list.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-3 border-b border-[var(--border-glass)]">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="truncate font-medium">{p.email || "No email"}</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {planLabel(p.plan)}. {num(p.asked)} today. AI {rs(rupees(p.spent))} in 30 days. Joined {dateOf(p.joined)}.
                  </p>
                  {(p.blocked || p.owner || isHeavy(p)) && <p className="mt-0.5 text-xs font-semibold text-[var(--accent)]">{p.blocked ? "Blocked" : p.owner ? "Owner" : "Very heavy use"}</p>}
                </div>
                {!p.owner && (
                  <button type="button" disabled={Boolean(busy)} onClick={() => void block(p)} onBlur={() => setAsking((a) => (a === p.id ? "" : a))} className={`doom-btn h-9 shrink-0 rounded-[10px] border border-[var(--border-strong)] px-3 text-sm font-medium hover:bg-[var(--accent-soft)] ${asking === p.id ? "text-red-400" : ""}`}>
                    {busy === p.id ? "Saving..." : p.blocked ? "Unblock" : asking === p.id ? "Yes, block" : "Block"}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-[var(--text-muted)]">Shows up to 50, heaviest use today first. A blocked account gets no more answers, but can still export or delete its own data. You can&apos;t read anyone&apos;s chats here.</p>
        </section>
      </div>
    </main>
  );
}
