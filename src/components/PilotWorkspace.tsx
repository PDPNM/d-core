"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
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
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg font-serif font-semibold flex items-center gap-2">
              <MousePointerClick className="w-5 h-5 text-[var(--accent)]" /> Pilot
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Tell DOOM what to do on your Windows PC or Android phone, and it does the steps for you.
            </p>
          </div>
          {!isWebPreview && (
            <button
              type="button"
              onClick={onHideToBackground}
              className="doom-btn self-start shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium text-xs"
            >
              <EyeOff className="w-3.5 h-3.5" /> Hide and keep running
            </button>
          )}
        </div>

        {/* Persistent Background Pedometer-Style Banner */}
        {backgroundHidden && (
          <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--accent-soft)] px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)] animate-pulse" />
              <span>
                <strong>DOOM · Running in Background</strong> — Listening for{" "}
                <strong>&ldquo;Hey DOOM&rdquo;</strong> (Windows: <strong>Alt + Space</strong> · Stop: <strong>Ctrl + Shift + X</strong>)
              </span>
            </div>
            <button
              type="button"
              onClick={onRestoreFromBackground}
              className="px-3 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs font-medium text-[var(--accent)]"
            >
              Bring back
            </button>
          </div>
        )}

        {/* Pilot Command Console + Voice Trigger */}
        <div className="rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-sm font-semibold">What should I do?</h3>
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
              <span>{isNativeAndroid ? "Tap STOP at any time" : "To stop: move the mouse, or press Esc or Ctrl+Shift+X"}</span>
            </div>
          </div>

          {isWebPreview && (
            <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs text-[var(--text-main)] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <span>
                You are using DOOM in a browser tab. Pilot can only control your device from the installed DOOM app for <strong>Windows</strong> or <strong>Android</strong>.
              </span>
            </div>
          )}

          <form onSubmit={handleRun} className="flex flex-col sm:flex-row gap-2">
            <input
              value={pilotInput}
              onChange={(e) => setPilotInput(e.target.value)}
              placeholder="Open Chrome and search the weather"
              aria-label="Command for Pilot"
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
                  className="doom-btn flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] font-semibold text-xs disabled:opacity-40"
                >
                  Run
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
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--accent)]">
              <span>Activity</span>
              <span>{pilotRunning ? pilotStepNote || "Running" : isWebPreview ? "Browser" : "Ready"}</span>
            </div>
            {pilotLogs.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Nothing yet. Pilot stops on banking, payment and password screens.
              </p>
            ) : (
              <ol className="space-y-1 text-xs font-mono text-[var(--text-muted)] max-h-48 overflow-y-auto pl-6 list-decimal">
                {pilotLogs.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ol>
            )}
          </div>
        </div>

        {/* Startup Permissions Wizard (Windows & Android) */}
        <details className="group rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass)]">
          <summary className="flex items-center justify-between gap-3 p-5 rounded-2xl cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-main)]">Permissions and startup</h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">Set these once so DOOM keeps working after a restart.</p>
            </div>
            <ChevronDown className="w-4 h-4 shrink-0 text-[var(--text-muted)] transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-5 pb-5 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="inline-flex rounded-xl p-1 bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs">
              <button
                type="button"
                onClick={() => setOsView("windows")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-medium transition ${
                  osView === "windows"
                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                }`}
              >
                <Laptop className="w-3.5 h-3.5" /> Windows
              </button>
              <button
                type="button"
                onClick={() => setOsView("android")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-medium transition ${
                  osView === "android"
                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" /> Android
              </button>
            </div>
            <button
              type="button"
              onClick={onRefreshStatus}
              className="doom-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs text-[var(--text-muted)] hover:text-[var(--text-main)]"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Check again
            </button>
          </div>

          {osView === "windows" ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* 1. Startup on Boot */}
              <div className="rounded-xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <Power className="w-3.5 h-3.5 text-[var(--accent)]" /> Start with Windows
                    </span>
                    {nativeStatus.permissions.autostart && (
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    Opens DOOM quietly in the system tray when your PC starts.
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleAutostart}
                    disabled={!isNativeWindows}
                    className="flex-1 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--on-accent)] font-semibold text-xs disabled:opacity-40"
                  >
                    {nativeStatus.permissions.autostart ? "Enabled" : "Enable"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSettings("startup")}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border-glass)] text-xs inline-flex items-center gap-1 hover:border-[var(--border-strong)]"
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
                      <EyeOff className="w-3.5 h-3.5 text-[var(--accent)]" /> Run in background
                    </span>
                    {isNativeWindows && <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />}
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    Keeps DOOM in the system tray when you close it. Alt+Space brings it back.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenSettings("background")}
                  className="w-full py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium text-xs inline-flex items-center justify-center gap-1.5"
                >
                  Open background settings <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              {/* 3. Always-On Microphone / Hey DOOM */}
              <div className="rounded-xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <Radio className="w-3.5 h-3.5 text-[var(--accent)]" /> &ldquo;Hey DOOM&rdquo;
                    </span>
                    {wakeWordOn && <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />}
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    Listens for &ldquo;Hey DOOM&rdquo; so you can talk to it hands-free.
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleWakeWord}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold ${
                      wakeWordOn
                        ? "bg-[var(--accent)] text-[var(--on-accent)]"
                        : "bg-[var(--accent-soft)] text-[var(--text-main)]"
                    }`}
                  >
                    {wakeWordOn ? "Listening ON" : "Turn ON"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSettings("microphone")}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border-glass)] text-xs inline-flex items-center gap-1"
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
                    <span>1. Show over other apps</span>
                    {nativeStatus.permissions.overlayPermission && (
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    Lets DOOM show a small button on top of other apps while it runs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenSettings("overlay")}
                  className="w-full py-1.5 rounded-lg bg-[var(--accent)] text-[var(--on-accent)] font-semibold text-xs inline-flex items-center justify-center gap-1.5"
                >
                  Open settings <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              {/* Android 2: Accessibility Pilot Service */}
              <div className="rounded-xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>2. Screen control</span>
                    {nativeStatus.permissions.accessibilityPilot && (
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    Lets DOOM read the screen, tap and scroll for you. It stops on password and banking screens.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenSettings("accessibility")}
                  className="w-full py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium text-xs inline-flex items-center justify-center gap-1.5"
                >
                  Open accessibility settings <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              {/* Android 3: Unrestricted Background Battery */}
              <div className="rounded-xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>3. Stay on in background</span>
                    {nativeStatus.permissions.batteryUnrestricted && (
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    Stops your phone from closing DOOM to save battery.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenSettings("battery")}
                  className="w-full py-1.5 rounded-lg border border-[var(--border-glass)] text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:border-[var(--border-strong)]"
                >
                  Open battery settings <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}
          </div>
        </details>
      </div>
    </div>
  );
}
