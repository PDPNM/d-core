"use client";

import { useEffect, useState } from "react";
import { BRAND } from "@/lib/brand";
import { type ThemeMode } from "@/lib/types";
import BotCheck, { BOT_KEY } from "./BotCheck";
import DoomLogo from "./DoomLogo";
import { readInvite } from "./JoinPlan";
import OrbitalCoreBackdrop from "./OrbitalCoreBackdrop";

interface Props {
  theme: ThemeMode;
  handleGoogleSignIn: () => Promise<void>;
  handleAuthSubmit: (e: React.FormEvent) => Promise<void>;
  authEmail: string;
  setAuthEmail: React.Dispatch<React.SetStateAction<string>>;
  authPassword: string;
  setAuthPassword: React.Dispatch<React.SetStateAction<string>>;
  authError: string;
  authSubmitting: boolean;
  authMode: "signin" | "signup";
  setAuthMode: React.Dispatch<React.SetStateAction<"signin" | "signup">>;
  setAuthError: React.Dispatch<React.SetStateAction<string>>;
  botPass: string;
  setBotPass: React.Dispatch<React.SetStateAction<string>>;
  tries: number;
}

export default function AuthScreen({
  theme,
  handleGoogleSignIn,
  handleAuthSubmit,
  authEmail,
  setAuthEmail,
  authPassword,
  setAuthPassword,
  authError,
  authSubmitting,
  authMode,
  setAuthMode,
  setAuthError,
  botPass,
  setBotPass,
  tries,
}: Props) {
  const signingIn = authMode === "signin";
  // Kept now, because signing in with Google leaves this page.
  const [invited, setInvited] = useState(false);
  useEffect(() => setInvited(Boolean(readInvite())), []);
  return (
    <div className="h-dvh-safe relative overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-main)]">
      <OrbitalCoreBackdrop theme={theme} />
      <main className="relative z-10 min-h-full max-w-6xl mx-auto px-5 sm:px-10 py-8 flex flex-col justify-center gap-8 md:grid md:grid-cols-[minmax(0,1fr)_380px] md:items-center md:gap-12">
        <div className="flex items-center gap-5 md:block">
          <div data-orbit-core className="hero-core w-20 h-20 md:w-56 md:h-56 lg:w-72 lg:h-72 md:ml-10 shrink-0">
            <DoomLogo size="100%" bare interactive theme={theme} />
          </div>
          <div className="md:mt-12">
            <h1 className="font-display font-bold text-4xl md:text-6xl">{BRAND.name}</h1>
            <p className="mt-1 md:mt-3 text-base text-[var(--text-muted)] max-w-md">{BRAND.tagline}</p>
          </div>
        </div>

        <div className="w-full max-w-md md:max-w-none rounded-[20px] bg-[var(--bg-panel)] border border-[var(--border-glass)] p-6 sm:p-8 space-y-5">
          <h2 className="font-display text-2xl font-semibold">{signingIn ? "Welcome back" : "Create your account"}</h2>
          {invited && <p className="text-sm text-[var(--accent)]">Sign in or create an account to open your plan invite.</p>}

          <button type="button" onClick={handleGoogleSignIn} className="doom-btn w-full h-11 rounded-[10px] border border-[var(--border-strong)] hover:bg-[var(--accent-soft)] text-sm font-medium">
            Continue with Google
          </button>

          <form onSubmit={handleAuthSubmit} className="space-y-4 pt-5 border-t border-[var(--border-glass)]">
            <label className="block text-sm font-medium">
              Email
              <input
                type="email"
                required
                autoComplete="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                className="field mt-1.5 w-full h-11 px-3.5 rounded-[10px] text-base font-normal"
              />
            </label>
            <label className="block text-sm font-medium">
              Password
              <input
                type="password"
                required
                minLength={signingIn ? 6 : 10}
                autoComplete={signingIn ? "current-password" : "new-password"}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                className="field mt-1.5 w-full h-11 px-3.5 rounded-[10px] text-base font-normal"
              />
              {!signingIn && <span className="block mt-1.5 text-xs font-normal text-[var(--text-muted)]">At least 10 characters</span>}
            </label>
            {BOT_KEY && <BotCheck key={tries} theme={theme} onPass={setBotPass} onFail={() => setAuthError("The check that you are human could not load. Turn off any ad blocker for this page, or continue with Google.")} />}
            {authError && <p role="alert" className={`text-sm ${theme === "dark" ? "text-amber-300" : "text-amber-800"}`}>{authError}</p>}
            <button type="submit" disabled={authSubmitting || Boolean(BOT_KEY && !botPass)} className="doom-btn w-full h-11 rounded-[10px] bg-[var(--accent-fill)] text-[var(--on-accent)] font-semibold text-sm disabled:opacity-50">
              {authSubmitting ? "One moment..." : signingIn ? "Sign in" : "Create account"}
            </button>
          </form>

          <p className="text-sm text-[var(--text-muted)]">
            {signingIn ? "New to Leander?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => {
                setAuthMode(signingIn ? "signup" : "signin");
                setAuthError("");
              }}
              className="text-[var(--accent)] hover:underline font-medium"
            >
              {signingIn ? "Create an account" : "Sign in"}
            </button>
          </p>
          <a href="/privacy" className="inline-block text-sm text-[var(--text-muted)] underline">Privacy policy</a>
          <a href="/terms" className="inline-block ml-4 text-sm text-[var(--text-muted)] underline">Terms of use</a>
        </div>
      </main>
    </div>
  );
}
