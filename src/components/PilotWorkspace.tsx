"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  EyeOff,
  Laptop,
  Mic,
  MousePointerClick,
  Power,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Square,
} from "lucide-react";
import type { NativeStatus } from "@/lib/nativeBridge";

interface PilotWorkspaceProps {
  nativeStatus: NativeStatus;
  pilotRunning: boolean;
  pilotStepNote: string;
  pilotLogs: string[];
  wakeWordOn: boolean;
  backgroundHidden: boolean;
  onRefreshStatus: () => void;
  onToggleAutostart: () => void;
  onOpenSettings: (
    section: "startup" | "background" | "microphone" | "overlay" | "accessibility" | "battery"
  ) => void;
  onHideToBackground: () => void;
  onRestoreFromBackground: () => void;
  onToggleWakeWord: () => void;
  onStartPilotCommand: (command: string) => void;
  onStopPilot: () => void;
  onOpenVoice: () => void;
}

export default function PilotWorkspace({
  nativeStatus,
  pilotRunning,
  pilotStepNote,
  pilotLogs,
  wakeWordOn,
  backgroundHidden,
  onRefreshStatus,
  onToggleAutostart,
  onOpenSettings,
  onHideToBackground,
  onRestoreFromBackground,
  onToggleWakeWord,
  onStartPilotCommand,
  onStopPilot,
  onOpenVoice,
}: PilotWorkspaceProps) {
  const [pilotInput, setPilotInput] = useState("");
  const [osView, setOsView] = useState<"windows" | "android">(
    nativeStatus.platform === "android" ? "android" : "windows"
  );

  const isNativeWindows = nativeStatus.platform === "windows";
  const isNativeAndroid = nativeStatus.platform === "android";
  const isWebPreview = nativeStatus.platform === "web";

  const handleRun = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pilotInput.trim();
    if (!clean || pilotRunning) return;
    setPilotInput("");
    onStartPilotCommand(clean);
  };

  return (
    <div className="enter-pilot flex-1 overflow-y-auto px-4 sm:px-6 py-5">
      <div className="max-w-4xl mx-auto space-y-5 pb-8">
        {/* Top Status Header */}
        <div className="rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] backdrop-blur-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <MousePointerClick className="w-5 h-5 text-[var(--accent)]" />
              <h2 className="text-lg font-serif font-semibold">DOOM OS Pilot</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border-strong)]">
                {nativeStatus.platform.toUpperCase()} RUNTIME
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Starts automatically on boot, stays alive in the background like a pedometer even when closed, wakes on <strong>&ldquo;Hey DOOM&rdquo;</strong>, and follows your voice commands safely.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={onRefreshStatus}
              className="doom-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs text-[var(--text-muted)] hover:text-[var(--text-main)]"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
            <button
              type="button"
              onClick={onHideToBackground}
              className="doom-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--accent)] text-slate-950 font-semibold text-xs"
            >
              <EyeOff className="w-3.5 h-3.5" /> Hide &amp; Run in Background
            </button>
          </div>
        </div>

        {/* Persistent Background Pedometer-Style Banner */}
        {backgroundHidden && (
          <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--accent-soft)] px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)] animate-pulse" />
              <span>
                <strong>DOOM · Running in Background</strong> — Listening for{" "}
                <strong>&ldquo;Hey DOOM&rdquo;</strong> (Windows: <strong>Alt + Space</strong> · Kill-switch: <strong>Ctrl + Shift + X</strong>)
              </span>
            </div>
            <button
              type="button"
              onClick={onRestoreFromBackground}
              className="px-3 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs font-medium text-[var(--accent)]"
            >
              Restore Foreground
            </button>
          </div>
        )}

        {/* Startup Permissions Wizard (Windows & Android) */}
        <div className="rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-main)]">
                Startup &amp; Background Permissions Setup
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Grant these OS permissions once so DOOM stays active after restart and when minimized.
              </p>
            </div>

            <div className="inline-flex rounded-xl p-1 bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs">
              <button
                type="button"
                onClick={() => setOsView("windows")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-medium transition ${
                  osView === "windows"
                    ? "bg-[var(--accent)] text-slate-950"
                    : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                }`}
              >
                <Laptop className="w-3.5 h-3.5" /> Windows (.exe)
              </button>
              <button
                type="button"
                onClick={() => setOsView("android")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-medium transition ${
                  osView === "android"
                    ? "bg-[var(--accent)] text-slate-950"
                    : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" /> Android (.apk)
              </button>
            </div>
          </div>

          {osView === "windows" ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* 1. Startup on Boot */}
              <div className="rounded-xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <Power className="w-3.5 h-3.5 text-[var(--accent)]" /> Start on Windows Boot
                    </span>
                    {nativeStatus.permissions.autostart && (
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Auto-launches DOOM silently in System Tray after every PC restart.
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleAutostart}
                    disabled={!isNativeWindows}
                    className="flex-1 py-1.5 rounded-lg bg-[var(--accent)] text-slate-950 font-semibold text-xs disabled:opacity-40"
                  >
                    {nativeStatus.permissions.autostart ? "Enabled" : "Enable"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSettings("startup")}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border-glass)] text-[11px] inline-flex items-center gap-1 hover:border-[var(--border-strong)]"
                  >
                    Settings <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* 2. Background Apps Permission */}
              <div className="rounded-xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <EyeOff className="w-3.5 h-3.5 text-[var(--accent)]" /> Run in Background
                    </span>
                    {isNativeWindows && <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Keeps DOOM running in System Tray when you press X — Alt+Space summons anytime.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenSettings("background")}
                  className="w-full py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium text-xs inline-flex items-center justify-center gap-1.5"
                >
                  Open Windows Background Settings <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              {/* 3. Always-On Microphone / Hey DOOM */}
              <div className="rounded-xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <Radio className="w-3.5 h-3.5 text-[var(--accent)]" /> &ldquo;Hey DOOM&rdquo; Wake
                    </span>
                    {wakeWordOn && <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Allows DOOM to hear &ldquo;Hey DOOM&rdquo; and follow spoken instructions hands-free.
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleWakeWord}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold ${
                      wakeWordOn
                        ? "bg-[var(--accent)] text-slate-950"
                        : "bg-white/10 text-[var(--text-main)]"
                    }`}
                  >
                    {wakeWordOn ? "Listening ON" : "Turn ON"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSettings("microphone")}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border-glass)] text-[11px] inline-flex items-center gap-1"
                  >
                    Mic <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Android 1: Display Over Other Apps */}
              <div className="rounded-xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>1. Display Over Other Apps</span>
                    {nativeStatus.permissions.overlayPermission && (
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Lets DOOM float its compact cobalt HUD pill over other apps while running in the background.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenSettings("overlay")}
                  className="w-full py-1.5 rounded-lg bg-[var(--accent)] text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5"
                >
                  Open Display-Over-Apps Settings <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              {/* Android 2: Accessibility Pilot Service */}
              <div className="rounded-xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>2. DOOM Screen Pilot Service</span>
                    {nativeStatus.permissions.accessibilityPilot && (
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Enables DOOM to read buttons, tap, scroll, and follow voice steps (passwords &amp; banking apps blocked).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenSettings("accessibility")}
                  className="w-full py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium text-xs inline-flex items-center justify-center gap-1.5"
                >
                  Open Accessibility Settings <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              {/* Android 3: Unrestricted Background Battery */}
              <div className="rounded-xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>3. Pedometer Background Mode</span>
                    {nativeStatus.permissions.batteryUnrestricted && (
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Keeps DOOM&apos;s persistent background notification alive after reboot or swipe-close.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenSettings("battery")}
                  className="w-full py-1.5 rounded-lg border border-[var(--border-glass)] text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:border-[var(--border-strong)]"
                >
                  Allow Background Battery <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}

          {isWebPreview && (
            <div className="rounded-xl border border-sky-400/25 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-200 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-sky-400 shrink-0" />
              <span>
                You are currently viewing DOOM in a browser tab. Install <strong>DOOM-Windows-Setup.exe</strong> or <strong>DOOM-Android.apk</strong> (compiled via your repo&apos;s GitHub Actions tab) to execute real OS cursor moves and native Settings deep-links.
              </span>
            </div>
          )}
        </div>

        {/* Pilot Command Console + Voice Trigger */}
        <div className="rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-sm font-semibold">Command DOOM Pilot</h3>
            <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
              <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
              <span>Move mouse, press ESC, or Ctrl+Shift+X to stop instantly</span>
            </div>
          </div>

          <form onSubmit={handleRun} className="flex flex-col sm:flex-row gap-2">
            <input
              value={pilotInput}
              onChange={(e) => setPilotInput(e.target.value)}
              placeholder='Tell Pilot what to do (e.g. "Open Chrome and search weather")...'
              className="flex-1 min-w-0 px-4 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] focus:border-[var(--border-strong)] text-sm focus:outline-none"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenVoice}
                title="Give command by voice"
                className="doom-btn px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] hover:border-[var(--border-strong)] text-[var(--accent)]"
              >
                <Mic className="w-4 h-4" />
              </button>
              {pilotRunning ? (
                <button
                  type="button"
                  onClick={onStopPilot}
                  className="doom-btn flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-red-500 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5"
                >
                  <Square className="w-3.5 h-3.5 fill-current" /> STOP
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!pilotInput.trim()}
                  className="doom-btn flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[var(--accent)] text-slate-950 font-semibold text-xs disabled:opacity-40"
                >
                  Run Pilot
                </button>
              )}
            </div>
          </form>

          {/* Quick Safe Pilot Test Actions */}
          <div className="flex flex-wrap gap-2">
            {[
              "Open Calculator",
              "Open Chrome",
              "Open Notepad",
              "Open Settings",
              "Volume Up",
            ].map((cmd) => (
              <button
                key={cmd}
                type="button"
                disabled={pilotRunning}
                onClick={() => onStartPilotCommand(cmd)}
                className="doom-btn px-3 py-1.5 rounded-xl text-xs bg-[var(--bg-canvas)] border border-[var(--border-glass)] hover:border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              >
                {cmd}
              </button>
            ))}
          </div>

          {/* Live Telemetry & Action Log */}
          <div className="rounded-xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[var(--accent)]">
              <span>Live Execution Log</span>
              <span>{pilotRunning ? pilotStepNote || "RUNNING" : isNativeWindows || isNativeAndroid ? "STANDBY · READY" : "BROWSER PREVIEW"}</span>
            </div>
            {pilotLogs.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                No actions executed yet. Banking apps, UPI PINs, and password fields are strictly blocked by hardware safety guards.
              </p>
            ) : (
              <ol className="space-y-1 text-xs font-mono text-[var(--text-muted)] max-h-48 overflow-y-auto pl-4 list-decimal">
                {pilotLogs.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
