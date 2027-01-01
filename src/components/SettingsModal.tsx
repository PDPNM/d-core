"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { Download, FolderPlus, LogOut, Radio, Trash2, Volume2, X } from "lucide-react";
import DeleteAccount from "@/components/DeleteAccount";
import { BRAND } from "@/lib/brand";
import { VOICE_LANGUAGES, getVoiceProfile, type VoiceGender } from "@/lib/voices";
import { type CloudHealth, type MemoryItem, type ProjectFile, type ProjectNode, type ThemeMode } from "@/lib/types";
import DoomLogo from "./DoomLogo";

interface Props {
  setSettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  theme: ThemeMode;
  setSettingsTab: React.Dispatch<React.SetStateAction<"core" | "projects" | "memory" | "status">>;
  settingsTab: "core" | "projects" | "memory" | "status";
  previewThinking: boolean;
  setPreviewThinking: React.Dispatch<React.SetStateAction<boolean>>;
  voiceLangCode: string;
  setVoiceLangCode: React.Dispatch<React.SetStateAction<string>>;
  voiceGender: VoiceGender;
  setVoiceGender: React.Dispatch<React.SetStateAction<VoiceGender>>;
  wakeWordOn: boolean;
  setWakeWordOn: React.Dispatch<React.SetStateAction<boolean>>;
  handleCreateProject: (e: React.FormEvent) => Promise<void>;
  newProjName: string;
  setNewProjName: React.Dispatch<React.SetStateAction<string>>;
  newProjDesc: string;
  setNewProjDesc: React.Dispatch<React.SetStateAction<string>>;
  newProjPrompt: string;
  setNewProjPrompt: React.Dispatch<React.SetStateAction<string>>;
  activeProjectId: string | null;
  startNewChat: (projectId?: string | null) => void;
  projects: ProjectNode[];
  projectFiles: Record<string, ProjectFile[]>;
  customInstructions: string;
  updateCustomInstructions: (value: string) => void;
  autoLearn: boolean;
  toggleAutoLearn: (on: boolean) => void;
  replicaVoice: string;
  setReplicaVoice: React.Dispatch<React.SetStateAction<string>>;
  handleSaveReplicaVoice: () => Promise<void>;
  replicaSavedNotice: boolean;
  memories: MemoryItem[];
  newMemoryText: string;
  setNewMemoryText: React.Dispatch<React.SetStateAction<string>>;
  handleAddMemory: () => Promise<void>;
  handleDeleteMemory: (id: string) => Promise<void>;
  supabase: SupabaseClient | null;
  user: User | null;
  handleSignOut: (accountDeleted?: boolean) => Promise<void>;
  health: CloudHealth | null;
  handleExportBackup: () => void;
}

export default function SettingsModal({
  setSettingsOpen,
  theme,
  setSettingsTab,
  settingsTab,
  previewThinking,
  setPreviewThinking,
  voiceLangCode,
  setVoiceLangCode,
  voiceGender,
  setVoiceGender,
  wakeWordOn,
  setWakeWordOn,
  handleCreateProject,
  newProjName,
  setNewProjName,
  newProjDesc,
  setNewProjDesc,
  newProjPrompt,
  setNewProjPrompt,
  activeProjectId,
  startNewChat,
  projects,
  projectFiles,
  customInstructions,
  updateCustomInstructions,
  autoLearn,
  toggleAutoLearn,
  replicaVoice,
  setReplicaVoice,
  handleSaveReplicaVoice,
  replicaSavedNotice,
  memories,
  newMemoryText,
  setNewMemoryText,
  handleAddMemory,
  handleDeleteMemory,
  supabase,
  user,
  handleSignOut,
  health,
  handleExportBackup,
}: Props) {
  const [owner, setOwner] = useState(false);
  useEffect(() => {
    setOwner(false);
    if (!supabase || !user) return;
    let gone = false;
    void supabase.rpc("is_owner").then(({ data }) => {
      if (!gone) setOwner(data === true);
    });
    return () => {
      gone = true;
    };
  }, [supabase, user]);

  return (
    <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-panel)] shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[var(--border-glass)] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <DoomLogo size={28} theme={theme} />
                <div>
                  <h3 className="text-base font-display font-semibold">{BRAND.name} Settings</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    {BRAND.identityLine} · Est. {BRAND.foundedDate}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setSettingsOpen(false)} className="p-1.5 rounded-lg hover:bg-[var(--accent-soft)]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 pt-3 flex gap-3 border-b border-[var(--border-glass)] text-xs overflow-x-auto no-scrollbar">
              {(
                [
                  ["core", "General"],
                  ["projects", "Projects"],
                  ["memory", "Memory"],
                  ["status", "Status"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSettingsTab(id)}
                  className={`pb-2.5 px-1 font-medium border-b-2 whitespace-nowrap transition ${
                    settingsTab === id
                      ? "border-[var(--accent)] text-[var(--accent)]"
                      : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {settingsTab === "core" && (
                <>
                  <div className="flex items-center justify-between rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5">
                    <div className="flex items-center gap-3">
                      <DoomLogo size={42} thinking={previewThinking} theme={theme} />
                      <div>
                        <div className="text-xs font-semibold">Logo animation</div>
                        <div className="text-xs text-[var(--text-muted)]">Plays while Leander is thinking</div>
                      </div>
                    </div>
                    <button type="button" onClick={() => setPreviewThinking((v) => !v)} className="px-3 py-1 rounded-lg border border-[var(--border-glass)] text-xs">
                      {previewThinking ? "Pause" : "Play"}
                    </button>
                  </div>

                  {/* Voice Language & 2-Option Female/Male Selector */}
                  <div className="rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <Volume2 className="w-4 h-4 text-[var(--accent)]" />
                        <span>Voice and language</span>
                      </div>
                      <select
                        value={voiceLangCode}
                        onChange={(e) => setVoiceLangCode(e.target.value)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-glass)] border border-[var(--border-glass)] text-xs focus:outline-none"
                      >
                        {VOICE_LANGUAGES.map((l) => (
                          <option key={l.code} value={l.code} className="bg-[var(--bg-panel)]">
                            {l.label} ({l.nativeLabel})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(["female", "male"] as const).map((g) => {
                        const vp = getVoiceProfile(voiceLangCode, g).profile;
                        const active = voiceGender === g;
                        return (
                          <button
                            key={g}
                            type="button"
                            onClick={() => setVoiceGender(g)}
                            className={`p-2.5 rounded-xl border text-left transition ${
                              active
                                ? "border-[var(--border-strong)] bg-[var(--accent-soft)]"
                                : "border-[var(--border-glass)] bg-[var(--bg-glass)] hover:border-[var(--border-strong)]"
                            }`}
                          >
                            <div className="text-xs font-semibold text-[var(--text-main)]">
                              {g === "female" ? "Female" : "Male"} · {vp.displayName}
                            </div>
                            <div className="text-xs text-[var(--text-muted)]">{vp.tagline}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5">
                    <div className="flex items-center gap-2.5">
                      <Radio className={`w-4 h-4 text-[var(--accent)] ${wakeWordOn ? "animate-pulse" : ""}`} />
                      <div>
                        <div className="text-xs font-semibold">Hands-free &ldquo;Hey Leander&rdquo;</div>
                        <div className="text-xs text-[var(--text-muted)]">Say it to open Voice</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWakeWordOn((w) => !w)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                        wakeWordOn ? "bg-[var(--accent-fill)] text-[var(--on-accent)]" : "bg-[var(--accent-soft)]"
                      }`}
                    >
                      {wakeWordOn ? "ON" : "OFF"}
                    </button>
                  </div>
                </>
              )}

              {settingsTab === "projects" && (
                <div className="space-y-4">
                  <form onSubmit={handleCreateProject} className="space-y-2.5 p-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-glass)]">
                    <div className="text-xs font-semibold flex items-center gap-1.5 text-[var(--accent)]">
                      <FolderPlus className="w-4 h-4" /> New project
                    </div>
                    <input
                      required
                      value={newProjName}
                      onChange={(e) => setNewProjName(e.target.value)}
                      placeholder="Project name"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-glass)] border border-[var(--border-glass)] text-xs focus:outline-none"
                    />
                    <input
                      value={newProjDesc}
                      onChange={(e) => setNewProjDesc(e.target.value)}
                      placeholder="Short description (optional)"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-glass)] border border-[var(--border-glass)] text-xs focus:outline-none"
                    />
                    <textarea
                      rows={3}
                      value={newProjPrompt}
                      onChange={(e) => setNewProjPrompt(e.target.value)}
                      placeholder="Custom instructions for this project..."
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-glass)] border border-[var(--border-glass)] text-xs focus:outline-none"
                    />
                    <button type="submit" className="w-full py-2 rounded-xl bg-[var(--accent-fill)] text-[var(--on-accent)] font-semibold text-xs">
                      Create Project
                    </button>
                  </form>

                  <div className="space-y-1.5">
                    {activeProjectId && (
                      <button type="button" onClick={() => { startNewChat(null); setSettingsOpen(false); }} className="w-full text-left px-3 py-2 rounded-xl text-xs text-[var(--text-muted)] hover:bg-[var(--accent-soft)]">
                        ← Switch back to All Conversations
                      </button>
                    )}
                    {projects.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          startNewChat(p.id);
                          setSettingsOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs ${
                          activeProjectId === p.id
                            ? "border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
                            : "border-[var(--border-glass)] bg-[var(--bg-canvas)]"
                        }`}
                      >
                        <span>{p.name}</span>
                        <span className="text-xs opacity-75">{(projectFiles[p.id] || []).length} files</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {settingsTab === "memory" && (
                <div className="space-y-5">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold">Custom Instructions (all chats)</div>
                    <textarea
                      rows={3}
                      value={customInstructions}
                      onChange={(e) => updateCustomInstructions(e.target.value)}
                      placeholder="How should Leander answer you? Saved on this device."
                      className="w-full p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs focus:outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-xs font-semibold">
                      <input type="checkbox" checked={autoLearn} onChange={(e) => toggleAutoLearn(e.target.checked)} />
                      Auto-learn from my chats
                    </label>
                    <div className="text-xs text-[var(--text-muted)]">
                      Leander picks up how you talk and lasting facts about you. Incognito chats are never learned. Edit or delete anything below.
                    </div>
                    <textarea
                      rows={5}
                      value={replicaVoice}
                      onChange={(e) => setReplicaVoice(e.target.value)}
                      placeholder="Fills itself as you chat..."
                      className="w-full p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs focus:outline-none"
                    />
                    <button type="button" onClick={handleSaveReplicaVoice} className="px-4 py-1.5 rounded-xl bg-[var(--accent-fill)] text-[var(--on-accent)] font-semibold text-xs">
                      {replicaSavedNotice ? "Saved!" : "Save"}
                    </button>
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-[var(--border-glass)]">
                    <div className="text-xs font-semibold">Saved memory ({memories.length})</div>
                    <div className="flex gap-2">
                      <input
                        value={newMemoryText}
                        onChange={(e) => setNewMemoryText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleAddMemory();
                        }}
                        placeholder="Add a fact Leander should always remember..."
                        className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs focus:outline-none"
                      />
                      <button type="button" onClick={handleAddMemory} className="px-4 py-2 rounded-xl bg-[var(--accent-fill)] text-[var(--on-accent)] font-semibold text-xs">
                        Add
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {memories.map((m) => (
                        <div key={m.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs">
                          <span className="text-[var(--text-muted)]">{m.content}</span>
                          <button type="button" onClick={() => handleDeleteMemory(m.id)} className="text-[var(--text-muted)] hover:text-red-400 shrink-0">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                  {supabase && user && <DeleteAccount supabase={supabase} onDeleted={() => handleSignOut(true)} />}
                  {owner && <a href="/owner" className="block text-sm text-[var(--accent)] underline">Open the owner page</a>}
                  <a href="/privacy" className="block text-xs text-[var(--text-muted)] underline">Privacy policy</a>
                  <a href="/terms" className="block text-xs text-[var(--text-muted)] underline">Terms of use</a>
                </div>
              )}

              {settingsTab === "status" && !health && (
                <p className="text-xs text-[var(--text-muted)]">Status could not be loaded. Please try again later.</p>
              )}
              {settingsTab === "status" && health && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {[
                    ["Fast answers", health.fast],
                    ["Pro answers and Studio", health.strong],
                    ["Reading images", health.seeing],
                    ["Live voice", health.voice],
                    ["Web search", health.search],
                    ["Creating images", health.pictures],
                    ["Saving images", health.saving],
                  ].map(([label, ok]) => (
                    <div key={String(label)} className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)]">
                      <span>{String(label)}</span>
                      <span className={`inline-flex items-center gap-1.5 text-xs font-mono ${ok ? "text-[var(--accent)]" : "text-[var(--text-muted)]"}`}>
                        <span className={`w-2 h-2 rounded-full ${ok ? "bg-[#8fb2ff]" : "bg-[var(--border-strong)]"}`} />
                        {ok ? "Ready" : "Not available"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-[var(--border-glass)] flex items-center justify-between">
              <button type="button" onClick={handleExportBackup} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs hover:border-[var(--border-strong)]">
                <Download className="w-3.5 h-3.5" /> Export Backup
              </button>
              <div className="flex items-center gap-2">
                {supabase && user && (
                  <button type="button" onClick={() => void handleSignOut()} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-500/15 text-red-400 text-xs">
                    <LogOut className="w-3.5 h-3.5" /> Sign out
                  </button>
                )}
                <button type="button" onClick={() => setSettingsOpen(false)} className="px-4 py-2 rounded-xl bg-[var(--accent-fill)] text-[var(--on-accent)] font-semibold text-xs">
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
  );
}
