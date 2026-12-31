"use client";

import { BRAND } from "@/lib/brand";
import { type ThemeMode } from "@/lib/types";
import DoomLogo from "./DoomLogo";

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
}: Props) {
  return (
    <div className="h-dvh-safe relative flex items-center justify-center p-4 bg-[var(--bg-canvas)] overflow-hidden">
        <div className="pointer-events-none fixed inset-0">
          <div className="liquid-aura-orb-1 absolute -left-24 -top-24 h-[480px] w-[480px] rounded-full" />
          <div className="liquid-aura-orb-2 absolute -bottom-28 right-[-8%] h-[500px] w-[500px] rounded-full" />
        </div>

        <div className="relative z-10 w-full max-w-md rounded-3xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] p-8 shadow-2xl space-y-6">
          <div className="flex flex-col items-center text-center gap-3">
            <DoomLogo size={60} thinking theme={theme} />
            <div>
              <h1 className="text-2xl font-serif font-semibold tracking-wider text-[var(--text-main)]">
                {BRAND.name}
              </h1>
              <p className="text-xs text-[var(--text-muted)] mt-1">{BRAND.tagline}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            className="doom-btn w-full py-2.5 px-4 rounded-xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] text-sm font-medium text-[var(--text-main)]"
          >
            Continue with Google
          </button>

          <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
            <div className="h-px flex-1 bg-[var(--border-glass)]" />
            <span>or email</span>
            <div className="h-px flex-1 bg-[var(--border-glass)]" />
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-3">
            <input
              type="email"
              required
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              placeholder="Email address"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] focus:border-[var(--border-strong)] focus:outline-none text-sm"
            />
            <input
              type="password"
              required
              minLength={6}
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              placeholder="Password (min 6 chars)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] focus:border-[var(--border-strong)] focus:outline-none text-sm"
            />
            {authError && <p className="text-xs text-amber-400">{authError}</p>}
            <button
              type="submit"
              disabled={authSubmitting}
              className="doom-btn w-full py-2.5 rounded-xl bg-[var(--accent)] hover:brightness-110 text-[var(--on-accent)] font-semibold text-sm disabled:opacity-50"
            >
              {authSubmitting
                ? "Signing in..."
                : authMode === "signin"
                ? `Sign in to ${BRAND.name}`
                : "Create account"}
            </button>
          </form>

          <a href="/privacy" className="block text-center text-xs text-[var(--text-muted)] underline">Privacy policy</a>
          <p className="text-center text-xs text-[var(--text-muted)]">
            {authMode === "signin" ? "New to DOOM?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === "signin" ? "signup" : "signin");
                setAuthError("");
              }}
              className="text-[var(--accent)] hover:underline font-medium"
            >
              {authMode === "signin" ? "Create an account" : "Sign in"}
            </button>
          </p>
        </div>
      </div>
  );
}
