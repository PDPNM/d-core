"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  ArrowUp,
  AudioLines,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  FileText,
  Flag,
  FolderPlus,
  Ghost,
  GitBranch,
  Globe,
  History,
  Layers,
  LogOut,
  Mic,
  MicOff,
  Moon,
  MousePointerClick,
  Paperclip,
  Pin,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Volume2,
  X,
  Wrench,
} from "lucide-react";
import DeleteAccount from "@/components/DeleteAccount";
import { BRAND } from "@/lib/brand";
import {
  VOICE_LANGUAGES,
  getVoiceProfile,
  pickBrowserVoiceForProfile,
  type VoiceGender,
} from "@/lib/voices";
import { getSupabaseClient } from "@/lib/supabase";
import { extractMediaIntent } from "@/lib/intentRouter";
import { extractTextFromPdfFile, resizeImageToDataUrl } from "@/lib/pdfExtract";
import { extractArtifactFromContent } from "@/lib/artifactParser";
import { OFFICE_EXT, extractOfficeText } from "@/lib/officeExtract";
import { downloadChatPage, downloadDocx, downloadPptx, downloadXlsx, printAsPdf } from "@/lib/exportReply";
import ToolsPanel from "./ToolsPanel";
import {
  getNativeStatus,
  matchInstantOsCommand,
  nativeCaptureAndroidUiTree,
  nativeCaptureScreen,
  nativeHideToBackground,
  nativeMouseAction,
  nativeOpenApp,
  nativeOpenSettings,
  nativePressKey,
  nativeResetPilotSession,
  nativeScroll,
  nativeSetAutostart,
  nativeStartAndroidBackground,
  nativeSystemAction,
  nativeTypeText,
  subscribeNativeEvents,
  type NativeStatus,
} from "@/lib/nativeBridge";
import type {
  ArtifactItem,
  CanvasCardNode,
  ChatAttachment,
  ChatMessage,
  ChatThread,
  CloudHealth,
  MemoryItem,
  ModelRoute,
  ProjectFile,
  ProjectNode,
  SearchMode,
  ThemeMode,
  VerifyReport,
  WebSource,
  WorkspaceMode,
  WritingStyle,
} from "@/lib/types";
import DoomLogo from "./DoomLogo";
import RichMessageBody from "./RichMessageBody";
import ArtifactPreview from "./ArtifactPreview";
import JarvisVoiceOverlay from "./JarvisVoiceOverlay";
import SpatialCanvas from "./SpatialCanvas";
import PilotWorkspace from "./PilotWorkspace";
import OrbitalCoreBackdrop from "./OrbitalCoreBackdrop";

const EVERYDAY_PROMPTS = [
  "Explain quantum computing simply",
  "Write a sharp email to my client",
  "Plan my study & work week",
  "Build a 3D interactive website",
  "Summarize today's top tech news",
];

const NAV_TABS: Array<{ id: WorkspaceMode; label: string; tipTitle: string; tipDesc: string }> = [
  {
    id: "home",
    label: "Home",
    tipTitle: "Home · Main Workspace",
    tipDesc: "Chat, attach PDFs or screenshots, create images, and get instant answers.",
  },
  {
    id: "canvas",
    label: "Canvas",
    tipTitle: "Canvas · Per-Chat Visual Board",
    tipDesc: "Each chat keeps its own separate draggable board of idea cards and branches.",
  },
  {
    id: "verify",
    label: "Verify",
    tipTitle: "Verify · 3-Mind Fact Check",
    tipDesc: "Drafts, cross-checks claims on the live web, and scores final accuracy.",
  },
  {
    id: "studio",
    label: "Studio",
    tipTitle: "Studio · Auto-Healing 3D & Code",
    tipDesc: "Builds and previews live 3D websites, React apps, and diagrams with 1-click Auto-Heal.",
  },
  {
    id: "pilot",
    label: "Pilot",
    tipTitle: "Pilot · Windows & Android Control",
    tipDesc: "Auto-starts on boot, runs in background, opens apps, and follows voice commands safely.",
  },
];

function toSovereignEngineLabel(raw?: string): string {
  if (!raw) return "DOOM Apex";
  const low = raw.toLowerCase();
  if (low.includes("voice") || low.includes("live")) return "DOOM Voice";
  if (low.includes("pilot")) return "DOOM Pilot";
  if (low.includes("verify")) return "DOOM Verify";
  if (
    low.includes("flux") ||
    low.includes("pollinations") ||
    low.includes("fal") ||
    low.includes("studio") ||
    low.includes("video")
  ) {
    return "DOOM Studio";
  }
  if (low.includes("pro") || low.includes("reasoner")) return "DOOM Pro";
  if (low.includes("vision")) return "DOOM Vision";
  if (low.includes("flash") || low.includes("lpu") || low.includes("fast")) return "DOOM Flash";
  if (low.includes("doom")) return raw;
  return "DOOM Apex";
}

function loadLocalCanvas(threadKey: string): CanvasCardNode[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(`doom_canvas_${threadKey}`);
    return raw ? (JSON.parse(raw) as CanvasCardNode[]) : [];
  } catch {
    return [];
  }
}

function saveLocalCanvas(threadKey: string, nodes: CanvasCardNode[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`doom_canvas_${threadKey}`, JSON.stringify(nodes));
  } catch {
    // ignore quota
  }
}

const PROTECTED_SCREEN = /\b(bank|banking|upi|gpay|phonepe|paytm|bhim|password|1password|bitwarden|keepass|lastpass|authenticator|wallet|checkout|payment|otp)\b/i;

/** Actions that can send, run or delete something are always shown to the user first,
 *  whatever the model says. Text on screen could be trying to steer it. */
function pilotConfirmReason(step: { action: string; text?: string; key?: string }): string {
  if (step.action === "type" && step.text) return `Pilot wants to type: "${step.text.slice(0, 200)}"`;
  if (step.action === "key" && /^(enter|return|delete|win|meta|super|ctrl\+|alt\+)/i.test(step.key || ""))
    return `Pilot wants to press: ${step.key}`;
  return "";
}

/** Facts typed by hand go first, so the server's cap drops learned ones before them. */
function memoriesForChat(items: MemoryItem[]): string[] {
  return [...items.filter((m) => m.category !== "auto"), ...items.filter((m) => m.category === "auto")].map((m) => m.content);
}

export default function DoomApp() {
  const supabase = useMemo(() => getSupabaseClient(), []);

  // Auth
  const [authLoading, setAuthLoading] = useState(Boolean(supabase));
  const [user, setUser] = useState<User | null>(null);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Pure Cobalt Morphing OS Mode & Visual History Filmstrip
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [mode, setMode] = useState<WorkspaceMode>("home");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"core" | "memory" | "projects" | "status">("core");
  const [previewThinking, setPreviewThinking] = useState(true);

  // Workspace Data
  const [projects, setProjects] = useState<ProjectNode[]>([]);
  const [projectFiles, setProjectFiles] = useState<Record<string, ProjectFile[]>>({});
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [replicaVoice, setReplicaVoice] = useState("");

  // Per-Chat Separate Canvas Boards
  const [canvasByThread, setCanvasByThread] = useState<Record<string, CanvasCardNode[]>>({});

  // Verify Mode State
  const [verifyInput, setVerifyInput] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyReport, setVerifyReport] = useState<VerifyReport | null>(null);
  const [verifyError, setVerifyError] = useState("");

  // Studio Artifacts
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);
  const [activeArtifactId, setActiveArtifactId] = useState<string | null>(null);

  // Pilot Mode & Background Pedometer State
  const [nativeStatus, setNativeStatus] = useState<NativeStatus>({
    platform: "web",
    pilotReady: false,
    screenWidth: 1920,
    screenHeight: 1080,
    permissions: {
      autostart: false,
      backgroundService: false,
      overlayPermission: false,
      accessibilityPilot: false,
      batteryUnrestricted: false,
    },
  });
  const [pilotRunning, setPilotRunning] = useState(false);
  const [pilotStepNote, setPilotStepNote] = useState("");
  const [pilotLogs, setPilotLogs] = useState<string[]>([]);
  const [backgroundHidden, setBackgroundHidden] = useState(false);
  const [pendingPilotConfirm, setPendingPilotConfirm] = useState<{
    prompt: string;
    resolve: (approved: boolean) => void;
  } | null>(null);
  const pilotAbortRef = useRef(false);

  // Composer & Controls
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [modelRoute, setModelRoute] = useState<ModelRoute>("auto");
  const [searchMode, setSearchMode] = useState<SearchMode>("auto");
  const [writingStyle, setWritingStyle] = useState<WritingStyle>("default");
  const [sending, setSending] = useState(false);
  const [statusLabel, setStatusLabel] = useState("");
  const [errorBanner, setErrorBanner] = useState("");
  const [lastFailedPrompt, setLastFailedPrompt] = useState("");
  const [draggingFiles, setDraggingFiles] = useState(false);

  // Voice, Language & Female/Male Preference
  const [jarvisOpen, setJarvisOpen] = useState(false);
  const [wakeWordOn, setWakeWordOn] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceLangCode, setVoiceLangCode] = useState<string>("en-IN");
  const [voiceGender, setVoiceGender] = useState<VoiceGender>("female");

  // Forms & Helpers
  const [newProjName, setNewProjName] = useState("");
  const [newProjDesc, setNewProjDesc] = useState("");
  const [newProjPrompt, setNewProjPrompt] = useState("");
  const [newMemoryText, setNewMemoryText] = useState("");
  const [replicaSavedNotice, setReplicaSavedNotice] = useState(false);
  const [health, setHealth] = useState<CloudHealth | null>(null);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("Inaccurate or hallucinated answer");
  const [reportSent, setReportSent] = useState(false);

  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [pinnedNoticeId, setPinnedNoticeId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [renamingThreadId, setRenamingThreadId] = useState<string | null>(null);
  const [renamingTitle, setRenamingTitle] = useState("");
  const [incognito, setIncognito] = useState(false);
  const incognitoRef = useRef(false);
  const [customInstructions, setCustomInstructions] = useState("");
  const [contentMatchIds, setContentMatchIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    try {
      setCustomInstructions(localStorage.getItem("doom_custom_instructions") || "");
    } catch {
      // storage unavailable
    }
  }, []);

  const updateCustomInstructions = (value: string) => {
    setCustomInstructions(value);
    try {
      localStorage.setItem("doom_custom_instructions", value);
    } catch {
      // storage unavailable
    }
  };

  // Auto-learning: every few typed or spoken messages, DOOM updates how you talk and what it knows.
  const [autoLearn, setAutoLearn] = useState(true);
  const learnBufferRef = useRef<string[]>([]);
  const learningRef = useRef(false);

  useEffect(() => {
    try {
      setAutoLearn(localStorage.getItem("doom_auto_learn") !== "off");
    } catch {
      // storage unavailable
    }
  }, []);

  // One person's unsent messages must never be learned into another account.
  useEffect(() => {
    learnBufferRef.current = [];
  }, [user?.id]);

  const toggleAutoLearn = (on: boolean) => {
    setAutoLearn(on);
    if (!on) learnBufferRef.current = [];
    try {
      localStorage.setItem("doom_auto_learn", on ? "on" : "off");
    } catch {
      // storage unavailable
    }
  };

  // Refs
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const userScrolledUpRef = useRef(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  const activeThreadKey = activeThreadId || "draft";
  const activeCanvasNodes = useMemo(
    () => canvasByThread[activeThreadKey] || [],
    [canvasByThread, activeThreadKey]
  );

  // Register PWA Service Worker
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  // Theme persistence (Cobalt Dark / Alabaster Ice Light)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedTheme = localStorage.getItem("doom_theme");
    if (savedTheme === "light" || savedTheme === "dark") setTheme(savedTheme);
    const savedLang = localStorage.getItem("doom_voice_lang");
    if (savedLang) setVoiceLangCode(savedLang);
    const savedGender = localStorage.getItem("doom_voice_gender");
    if (savedGender === "female" || savedGender === "male") setVoiceGender(savedGender);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("doom_theme", theme);
  }, [theme]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    localStorage.setItem("doom_voice_lang", voiceLangCode);
    localStorage.setItem("doom_voice_gender", voiceGender);
  }, [voiceLangCode, voiceGender]);

  // Shortcuts: Tab toggles Visual History Filmstrip (when not typing), Escape aborts Pilot
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setHistoryOpen((o) => !o);
      } else if (e.key === "Escape") {
        if (pilotRunning) {
          pilotAbortRef.current = true;
          setPilotRunning(false);
          setPilotStepNote("Pilot stopped immediately by Escape.");
        } else if (historyOpen) {
          setHistoryOpen(false);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pilotRunning, historyOpen]);

  // Refresh native OS status & subscribe to Alt+Space / Ctrl+Shift+X
  const refreshNativeStatus = useCallback(async () => {
    const st = await getNativeStatus();
    setNativeStatus(st);
    if (st.platform === "android") {
      await nativeStartAndroidBackground();
    }
  }, []);

  useEffect(() => {
    refreshNativeStatus();
    let cleanup: (() => void) | null = null;
    subscribeNativeEvents({
      onWake: () => {
        setBackgroundHidden(false);
        setJarvisOpen(true);
      },
      onPilotAbort: () => {
        pilotAbortRef.current = true;
        setPilotRunning(false);
        setPilotStepNote("Pilot halted by emergency shortcut (Ctrl+Shift+X).");
      },
    }).then((unsub) => {
      cleanup = unsub;
    });
    return () => {
      cleanup?.();
    };
  }, [refreshNativeStatus]);

  // Hands-free "Hey DOOM" wake word (active in foreground OR hidden background tab)
  useEffect(() => {
    if (!wakeWordOn || jarvisOpen || listening || typeof window === "undefined") return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;

    let active = true;
    const rec = new SR();
    rec.lang = "en-IN";
    rec.continuous = true;
    rec.interimResults = true;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const heard = String(ev.results[i]?.[0]?.transcript || "").toLowerCase();
        if (/\b(hey doom|okay doom|ok doom|wake up doom)\b/.test(heard)) {
          try {
            rec.stop();
          } catch {
            // ignore
          }
          setBackgroundHidden(false);
          setJarvisOpen(true);
          return;
        }
      }
    };

    rec.onend = () => {
      if (active && wakeWordOn && !jarvisOpen && !listening) {
        try {
          rec.start();
        } catch {
          // ignore
        }
      }
    };

    try {
      rec.start();
    } catch {
      // ignore until gesture
    }

    return () => {
      active = false;
      try {
        rec.stop();
      } catch {
        // ignore
      }
    };
  }, [wakeWordOn, jarvisOpen, listening]);

  // Auth listener
  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setAuthLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAuthLoading(false);
    });

    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    if (!supabase) return {};
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [supabase]);

  // System health diagnostics
  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setHealth(d as CloudHealth);
      })
      .catch(() => {});
  }, []);

  // Load workspace from Supabase
  const loadWorkspaceData = useCallback(async () => {
    if (!supabase || !user) return;
    const [nodesRes, threadsRes, memRes, filesRes, profRes] = await Promise.all([
      supabase.from("nodes").select("*").order("created_at", { ascending: false }),
      supabase.from("threads").select("*").order("updated_at", { ascending: false }).limit(80),
      supabase.from("memories").select("*").order("created_at", { ascending: false }).limit(60),
      supabase.from("node_files").select("*").order("created_at", { ascending: false }),
      supabase.from("user_profiles").select("replica_voice").eq("user_id", user.id).maybeSingle(),
    ]);

    if (nodesRes.data) setProjects(nodesRes.data as ProjectNode[]);
    if (threadsRes.data) {
      const loadedThreads = threadsRes.data as ChatThread[];
      setThreads(loadedThreads);
      const map: Record<string, CanvasCardNode[]> = {};
      for (const t of loadedThreads) {
        if (Array.isArray(t.canvas_nodes) && t.canvas_nodes.length > 0) {
          map[t.id] = t.canvas_nodes;
        } else {
          const local = loadLocalCanvas(t.id);
          if (local.length > 0) map[t.id] = local;
        }
      }
      setCanvasByThread((prev) => ({ ...map, ...prev }));
    }
    if (memRes.data) setMemories(memRes.data as MemoryItem[]);
    if (profRes.data?.replica_voice) setReplicaVoice(profRes.data.replica_voice);
    if (filesRes.data) {
      const grouped: Record<string, ProjectFile[]> = {};
      for (const f of filesRes.data as ProjectFile[]) {
        if (!grouped[f.node_id]) grouped[f.node_id] = [];
        grouped[f.node_id].push(f);
      }
      setProjectFiles(grouped);
    }
  }, [supabase, user]);

  useEffect(() => {
    if (user) loadWorkspaceData();
  }, [user, loadWorkspaceData]);

  // Load messages for active thread
  useEffect(() => {
    if (!activeThreadId) {
      if (incognitoRef.current) return;
      setMessages([]);
      setArtifacts([]);
      setActiveArtifactId(null);
      return;
    }
    if (!supabase || !user) return;

    supabase
      .from("messages")
      .select("*")
      .eq("thread_id", activeThreadId)
      .order("created_at", { ascending: true })
      .then(({ data }) => {
        if (!data) return;
        const loaded = data as ChatMessage[];
        setMessages(loaded);
        const foundArts: ArtifactItem[] = [];
        for (const m of loaded) {
          if (m.forge_artifact) {
            foundArts.push(m.forge_artifact);
          } else if (m.role === "assistant") {
            const { artifact } = extractArtifactFromContent(m.content);
            if (artifact) foundArts.push({ ...artifact, id: `art_${m.id}`, version: foundArts.length + 1 });
          }
        }
        setArtifacts(foundArts);
        if (foundArts.length > 0) setActiveArtifactId(foundArts[foundArts.length - 1].id);
      });
  }, [activeThreadId, supabase, user]);

  // Save per-chat Canvas changes to both localStorage AND Supabase
  const handleUpdateCanvasNodes = useCallback(
    (nextNodes: CanvasCardNode[]) => {
      const key = activeThreadId || "draft";
      setCanvasByThread((prev) => ({ ...prev, [key]: nextNodes }));
      saveLocalCanvas(key, nextNodes);

      if (activeThreadId && supabase && user) {
        supabase
          .from("threads")
          .update({ canvas_nodes: nextNodes, updated_at: new Date().toISOString() })
          .eq("id", activeThreadId)
          .then(() => {});
      }
    },
    [activeThreadId, supabase, user]
  );

  // Pin an assistant reply directly to the ACTIVE chat's separate Canvas board
  const pinMessageToCanvas = (msg: ChatMessage) => {
    const existing = canvasByThread[activeThreadKey] || [];
    const col = existing.length % 3;
    const row = Math.floor(existing.length / 3);
    const firstLine = msg.content.split("\n").find((l) => l.trim().length > 2) || "Pinned Insight";
    const card: CanvasCardNode = {
      id: `cn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      parentId: existing[existing.length - 1]?.id || null,
      title: firstLine.replace(/[#*_`]/g, "").slice(0, 48),
      body: msg.content.replace(/[#*_`]/g, "").slice(0, 280),
      tag: toSovereignEngineLabel(msg.engine),
      x: 36 + col * 310,
      y: 40 + row * 205,
    };
    handleUpdateCanvasNodes([...existing, card]);
    setPinnedNoticeId(msg.id);
    setTimeout(() => setPinnedNoticeId(null), 1800);
  };

  // Smart scroll & textarea auto-grow
  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    userScrolledUpRef.current = el.scrollHeight - el.scrollTop - el.clientHeight > 110;
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || userScrolledUpRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, statusLabel]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  const persistMessage = useCallback(
    async (msg: ChatMessage) => {
      if (!supabase || !user || msg.thread_id === "incognito") return;
      await supabase.from("messages").upsert({
        id: msg.id,
        user_id: user.id,
        thread_id: msg.thread_id,
        role: msg.role,
        content: msg.content,
        reasoning: msg.reasoning || null,
        engine: msg.engine || null,
        model: msg.model || null,
        image_url: msg.image_url || null,
        video_url: msg.video_url || null,
        sources: msg.sources || [],
        search_verified: Boolean(msg.search_verified),
        attachments: (msg.attachments || []).map((a) =>
          a.name.startsWith("Google:") ? { ...a, textContent: undefined } : a
        ),
        forge_artifact: msg.forge_artifact || null,
        created_at: msg.created_at,
      });
    },
    [supabase, user]
  );

  // Auth handlers
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setAuthError("");
    setAuthSubmitting(true);
    try {
      const res =
        authMode === "signin"
          ? await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword })
          : await supabase.auth.signUp({ email: authEmail, password: authPassword });

      if (res.error) setAuthError(res.error.message);
      else if (authMode === "signup" && !res.data.session) {
        setAuthError("Account created! Check your email to confirm and sign in.");
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!supabase) return;
    setAuthError("");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) setAuthError(error.message);
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    // Don't leave this account's boards and instructions on a shared device.
    Object.keys(localStorage)
      .filter((k) => k.startsWith("doom_canvas_") || k === "doom_custom_instructions")
      .forEach((k) => localStorage.removeItem(k));
    setCanvasByThread({});
    setCustomInstructions("");
    setUser(null);
    setThreads([]);
    setMessages([]);
    setProjects([]);
    setSettingsOpen(false);
  };

  // File & image ingestion
  const ingestFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    for (const file of arr) {
      if (file.type.startsWith("image/")) {
        const dataUrl = await resizeImageToDataUrl(file);
        setAttachments((prev) => [
          ...prev,
          { id: `att_${Date.now()}_${Math.random()}`, name: file.name, kind: "image", size: file.size, dataUrl },
        ]);
      } else if (file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf") {
        const extracted = await extractTextFromPdfFile(file);
        setAttachments((prev) => [
          ...prev,
          {
            id: `att_${Date.now()}_${Math.random()}`,
            name: file.name,
            kind: "pdf",
            size: file.size,
            textContent: extracted.text,
            warning: extracted.warning,
          },
        ]);
      } else {
        const text = OFFICE_EXT.test(file.name)
          ? await extractOfficeText(await file.arrayBuffer(), file.name)
          : (await file.text()).slice(0, 80000);
        setAttachments((prev) => [
          ...prev,
          { id: `att_${Date.now()}_${Math.random()}`, name: file.name, kind: "text", size: file.size, textContent: text },
        ]);
      }
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData.items || []);
    const imgs: File[] = [];
    for (const it of items) {
      if (it.type.startsWith("image/")) {
        const f = it.getAsFile();
        if (f) imgs.push(f);
      }
    }
    if (imgs.length > 0) {
      e.preventDefault();
      await ingestFiles(imgs);
    }
  };

  // Projects, Memories, Replica
  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newProjName.trim();
    if (!name) return;
    const item: ProjectNode = {
      id: crypto.randomUUID(),
      name,
      description: newProjDesc.trim(),
      system_prompt: newProjPrompt.trim(),
      created_at: new Date().toISOString(),
    };
    if (supabase && user) {
      const { data } = await supabase
        .from("nodes")
        .insert({
          id: item.id,
          user_id: user.id,
          name: item.name,
          description: item.description,
          system_prompt: item.system_prompt,
        })
        .select()
        .single();
      if (data) setProjects((p) => [data as ProjectNode, ...p]);
    } else {
      setProjects((p) => [item, ...p]);
    }
    setActiveProjectId(item.id);
    setActiveThreadId(null);
    setNewProjName("");
    setNewProjDesc("");
    setNewProjPrompt("");
    setSettingsOpen(false);
  };

  const handleUploadProjectFile = async (projId: string, files: FileList | null) => {
    if (!files?.length) return;
    for (const file of Array.from(files)) {
      const content = file.name.toLowerCase().endsWith(".pdf")
        ? (await extractTextFromPdfFile(file)).text
        : OFFICE_EXT.test(file.name)
          ? await extractOfficeText(await file.arrayBuffer(), file.name)
          : (await file.text()).slice(0, 120000);

      const pf: ProjectFile = {
        id: crypto.randomUUID(),
        node_id: projId,
        name: file.name,
        content,
        size_bytes: file.size,
        created_at: new Date().toISOString(),
      };
      if (supabase && user) {
        await supabase.from("node_files").insert({
          id: pf.id,
          user_id: user.id,
          node_id: projId,
          name: pf.name,
          content: pf.content,
          size_bytes: pf.size_bytes,
        });
      }
      setProjectFiles((prev) => ({ ...prev, [projId]: [pf, ...(prev[projId] || [])] }));
    }
  };

  const handleAddMemory = async () => {
    const content = newMemoryText.trim();
    if (!content) return;
    const item: MemoryItem = {
      id: crypto.randomUUID(),
      content,
      category: "personal",
      created_at: new Date().toISOString(),
    };
    if (supabase && user) {
      await supabase.from("memories").insert({
        id: item.id,
        user_id: user.id,
        content: item.content,
        category: item.category,
      });
    }
    setMemories((m) => [item, ...m]);
    setNewMemoryText("");
  };

  const handleDeleteMemory = async (id: string) => {
    setMemories((m) => m.filter((x) => x.id !== id));
    if (supabase && user) await supabase.from("memories").delete().eq("id", id);
  };

  const handleSaveReplicaVoice = async () => {
    if (supabase && user) {
      await supabase.from("user_profiles").upsert({
        user_id: user.id,
        replica_voice: replicaVoice.trim(),
        updated_at: new Date().toISOString(),
      });
    }
    setReplicaSavedNotice(true);
    setTimeout(() => setReplicaSavedNotice(false), 2000);
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      brand: BRAND.name,
      creator: BRAND.creator,
      projects,
      threads,
      canvasByThread,
      memories,
      replicaVoice,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `doom-backup-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Thread helpers
  const startNewChat = (projectId: string | null = activeProjectId) => {
    abortRef.current?.abort();
    incognitoRef.current = false;
    setIncognito(false);
    setActiveProjectId(projectId);
    setActiveThreadId(null);
    setMessages([]);
    setArtifacts([]);
    setActiveArtifactId(null);
    setErrorBanner("");
    setHistoryOpen(false);
    setMode("home");
  };

  const toggleIncognito = () => {
    const next = !incognito;
    startNewChat(activeProjectId);
    incognitoRef.current = next;
    setIncognito(next);
  };

  const toggleStarThread = async (t: ChatThread) => {
    const next = !t.starred;
    setThreads((prev) => prev.map((x) => (x.id === t.id ? { ...x, starred: next } : x)));
    if (supabase && user) await supabase.from("threads").update({ starred: next }).eq("id", t.id);
  };

  const commitRenameThread = async (id: string) => {
    const clean = renamingTitle.trim();
    setRenamingThreadId(null);
    if (!clean) return;
    setThreads((prev) => prev.map((x) => (x.id === id ? { ...x, title: clean } : x)));
    if (supabase && user) await supabase.from("threads").update({ title: clean }).eq("id", id);
  };

  const deleteThread = async (id: string) => {
    setThreads((prev) => prev.filter((x) => x.id !== id));
    if (activeThreadId === id) startNewChat(activeProjectId);
    if (supabase && user) await supabase.from("threads").delete().eq("id", id);
  };

  // Live composer dictation
  const toggleDictation = () => {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setErrorBanner("Voice dictation requires Chrome, Edge, or Safari.");
      return;
    }
    const baseText = input.trim();
    const { lang: dictLang } = getVoiceProfile(voiceLangCode, voiceGender);
    const rec = new SR();
    rec.lang = dictLang.speechRecLang;
    rec.interimResults = true;
    rec.continuous = true;
    recognitionRef.current = rec;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => {
      let spoken = "";
      for (let i = 0; i < ev.results.length; i++) spoken += ev.results[i][0]?.transcript || "";
      setInput((baseText ? baseText + " " : "") + spoken.trim());
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
    setListening(true);
  };

  const stopSpeaking = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
  };

  const speakMessage = async (msg: ChatMessage) => {
    if (speakingMsgId === msg.id) {
      stopSpeaking();
      return;
    }
    stopSpeaking();
    const clean = msg.content.replace(/```[\s\S]*?```/g, "code block").replace(/[#*_`>|]/g, "").trim().slice(0, 1100);
    if (!clean) return;
    setSpeakingMsgId(msg.id);

    const { lang: vLang, profile: vProf } = getVoiceProfile(voiceLangCode, voiceGender);
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 5600);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/tts", {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          text: clean,
          voice: vProf.orpheusVoice,
          geminiVoice: vProf.geminiVoice,
          languageCode: vLang.bcp47,
          gender: vProf.gender,
        }),
      });
      window.clearTimeout(timer);
      const ct = res.headers.get("content-type") || "";
      if (res.ok && ct.includes("audio/")) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.onended = () => {
          setSpeakingMsgId(null);
          URL.revokeObjectURL(url);
        };
        audio.play();
        return;
      }
    } catch {
      window.clearTimeout(timer);
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = vLang.bcp47;
      const best = pickBrowserVoiceForProfile(vLang, vProf);
      if (best) utter.voice = best;
      utter.pitch = vProf.gender === "female" ? 1.06 : 0.94;
      utter.rate = 1.0;
      utter.onend = () => setSpeakingMsgId(null);
      utter.onerror = () => setSpeakingMsgId(null);
      window.speechSynthesis.speak(utter);
    } else {
      setSpeakingMsgId(null);
    }
  };

  // Report AI output
  const submitReport = async () => {
    if (!reportTargetId) return;
    const headers = await getAuthHeaders();
    await fetch("/api/report", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ messageId: reportTargetId, reason: reportReason }),
    }).catch(() => {});
    setReportSent(true);
    setTimeout(() => {
      setReportSent(false);
      setReportTargetId(null);
    }, 1200);
  };

  // VERIFY MODE (Real 3-Mind Council + Live Web Check)
  const runVerifyCouncil = async (queryText?: string) => {
    const q = (queryText !== undefined ? queryText : verifyInput).trim();
    if (!q || verifying) return;
    setVerifying(true);
    setVerifyError("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      if (!res.ok || !data?.report) throw new Error(data?.error || "Verification failed.");
      setVerifyReport(data.report as VerifyReport);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : "Could not complete verification.");
    } finally {
      setVerifying(false);
    }
  };

  // HARDENED OS PILOT ENGINE (0.1s Fast-Lane + Vision/Accessibility Loop + Safety Guards)
  const executePilotCommand = useCallback(
    async (goalText: string): Promise<string> => {
      const clean = goalText.trim();
      if (!clean || pilotRunning) return "";

      const appendLog = (line: string) => setPilotLogs((prev) => [...prev.slice(-30), line]);

      // 1. Instant 0.1s OS command lane
      const instant = matchInstantOsCommand(clean);
      if (instant.matched && instant.target) {
        if (nativeStatus.platform === "web") {
          const msg = `Browser preview detected. Install DOOM-Windows-Setup.exe or DOOM-Android.apk to execute "${clean}" natively on your OS.`;
          appendLog(msg);
          return msg;
        }
        const res =
          instant.kind === "open_app"
            ? await nativeOpenApp(instant.target)
            : await nativeSystemAction(instant.target);
        const line = res.ok
          ? `Executed instantly on ${nativeStatus.platform.toUpperCase()}: ${res.message}`
          : `Could not run "${clean}": ${res.message}`;
        appendLog(line);
        return line;
      }

      if (nativeStatus.platform === "web") {
        const msg =
          "Cursor & screen control runs inside the installed DOOM Windows (.exe) or Android (.apk) app. Build both installers via your repo's GitHub Actions tab.";
        appendLog(msg);
        return msg;
      }

      if (nativeStatus.platform === "android" && !nativeStatus.permissions.accessibilityPilot) {
        const msg = "Please enable DOOM Screen Pilot in Android Accessibility Settings first.";
        appendLog(msg);
        await nativeOpenSettings("accessibility");
        return msg;
      }

      pilotAbortRef.current = false;
      setPilotRunning(true);
      setPilotStepNote("Starting DOOM Pilot...");
      await nativeResetPilotSession();
      appendLog(`Goal: ${clean}`);

      const authHeaders = await getAuthHeaders();
      const historyLog: string[] = [];
      let lastSignature = "";

      try {
        for (let stepIdx = 0; stepIdx < 10; stepIdx++) {
          if (pilotAbortRef.current) {
            const stopLine = "Stopped immediately by user kill-switch.";
            historyLog.push(stopLine);
            appendLog(stopLine);
            break;
          }

          setPilotStepNote(`Step ${stepIdx + 1}: Reading screen...`);
          const shot =
            nativeStatus.platform === "windows" ? await nativeCaptureScreen(true) : null;
          const androidTree =
            nativeStatus.platform === "android" ? nativeCaptureAndroidUiTree() : null;

          // Never upload a banking or password screen, and never trust the model alone to stop.
          if (PROTECTED_SCREEN.test(shot?.activeWindowTitle || "") || androidTree?.startsWith("PROTECTED_")) {
            appendLog("Pilot stopped: protected banking or password screen.");
            break;
          }

          const res = await fetch("/api/pilot", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders },
            body: JSON.stringify({
              goal: clean,
              screenshotDataUrl: shot?.dataUrl,
              uiTree: androidTree,
              activeWindowTitle: shot?.activeWindowTitle || "",
              history: historyLog,
              platform: nativeStatus.platform,
            }),
          });
          const data = await res.json();
          if (!res.ok || !data?.step) {
            throw new Error(data?.error || "Pilot Vision step failed.");
          }

          const step = data.step as {
            action: string;
            x?: number;
            y?: number;
            text?: string;
            key?: string;
            appName?: string;
            scrollDelta?: number;
            thought: string;
            requiresConfirmation?: boolean;
            confirmationPrompt?: string;
          };

          // Loop guard: abort cleanly if model tries exact same click twice in a row
          const sig = `${step.action}:${step.x ?? ""}:${step.y ?? ""}:${step.key ?? ""}:${step.appName ?? ""}`;
          if (sig === lastSignature && step.action !== "scroll" && step.action !== "done") {
            const loopMsg = `Stopped to avoid repeating ${step.action}: ${step.thought}`;
            historyLog.push(loopMsg);
            appendLog(loopMsg);
            break;
          }
          lastSignature = sig;

          setPilotStepNote(`Step ${stepIdx + 1}: ${step.thought}`);

          const risky = pilotConfirmReason(step);
          if (step.requiresConfirmation || risky) {
            const approved = await new Promise<boolean>((resolve) => {
              setPendingPilotConfirm({
                prompt: risky || step.confirmationPrompt || step.thought,
                resolve,
              });
            });
            setPendingPilotConfirm(null);
            if (!approved || pilotAbortRef.current) {
              const cancelLine = `Cancelled before sensitive action: ${step.thought}`;
              historyLog.push(cancelLine);
              appendLog(cancelLine);
              break;
            }
          }

          if (step.action === "done") {
            const doneLine = `Done: ${step.thought}`;
            historyLog.push(doneLine);
            appendLog(doneLine);
            break;
          } else if (step.action === "open_app" && step.appName) {
            const r = await nativeOpenApp(step.appName);
            const line = `Opened ${step.appName}: ${r.message}`;
            historyLog.push(line);
            appendLog(line);
          } else if (
            (step.action === "click" ||
              step.action === "double_click" ||
              step.action === "right_click") &&
            typeof step.x === "number" &&
            typeof step.y === "number"
          ) {
            const r = await nativeMouseAction({
              action: step.action as "click" | "double_click" | "right_click",
              normX: step.x,
              normY: step.y,
            });
            if (!r.ok) {
              const abortMsg = r.error || "Pilot halted by physical mouse override.";
              historyLog.push(abortMsg);
              appendLog(abortMsg);
              break;
            }
            const line = `${step.action} at (${step.x}, ${step.y}) — ${step.thought}`;
            historyLog.push(line);
            appendLog(line);
          } else if (step.action === "type" && step.text) {
            const r = await nativeTypeText(step.text);
            if (!r.ok) {
              appendLog(r.error || "Typing blocked on protected field.");
              break;
            }
            const line = `Typed "${step.text.slice(0, 40)}" — ${step.thought}`;
            historyLog.push(line);
            appendLog(line);
          } else if (step.action === "key" && step.key) {
            await nativePressKey(step.key);
            const line = `Pressed ${step.key} — ${step.thought}`;
            historyLog.push(line);
            appendLog(line);
          } else if (step.action === "scroll") {
            await nativeScroll(step.scrollDelta ?? -4);
            const line = `Scrolled (${step.scrollDelta ?? -4}) — ${step.thought}`;
            historyLog.push(line);
            appendLog(line);
          }

          await new Promise((r) => setTimeout(r, 650));
        }

        return historyLog[historyLog.length - 1] || "Pilot sequence finished.";
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Pilot sequence stopped.";
        appendLog(`Error: ${msg}`);
        return msg;
      } finally {
        setPilotRunning(false);
        setPilotStepNote("");
      }
    },
    [getAuthHeaders, nativeStatus.permissions.accessibilityPilot, nativeStatus.platform, pilotRunning]
  );

  // Voice turn commit & sub-second fast voice turn (also executes OS commands!)
  const learnFromMessage = useCallback(
    async (text: string) => {
      if (!autoLearn || incognito || !supabase || !user || !text.trim()) return;
      learnBufferRef.current = [...learnBufferRef.current, text.slice(0, 600)].slice(-12);
      const asked = /\b(remember|yaad (rakh|rakhna))\b/i.test(text);
      if (learningRef.current || (learnBufferRef.current.length < 4 && !asked)) return;

      learningRef.current = true;
      const samples = learnBufferRef.current;
      learnBufferRef.current = [];
      try {
        const res = await fetch("/api/learn", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(await getAuthHeaders()) },
          body: JSON.stringify({ samples, style: replicaVoice, facts: memories.map((m) => m.content) }),
        });
        if (!res.ok) throw new Error("learn failed");
        const data = (await res.json()) as { style?: string; facts?: string[] };

        if (data.style) {
          setReplicaVoice(data.style);
          await supabase.from("user_profiles").upsert({
            user_id: user.id,
            replica_voice: data.style,
            updated_at: new Date().toISOString(),
          });
        }

        const known = new Set(memories.map((m) => m.content.toLowerCase()));
        const fresh: MemoryItem[] = (data.facts || [])
          .filter((f) => !known.has(f.toLowerCase()))
          .map((content) => ({
            id: crypto.randomUUID(),
            content,
            category: "auto",
            created_at: new Date().toISOString(),
          }));
        if (fresh.length === 0) return;
        const { error } = await supabase
          .from("memories")
          .insert(fresh.map((m) => ({ id: m.id, user_id: user.id, content: m.content, category: m.category })));
        if (error) return;

        // Keep only the 30 newest learned facts so they never crowd out the ones typed by hand.
        const old = [...fresh, ...memories.filter((m) => m.category === "auto")].slice(30).map((m) => m.id);
        if (old.length > 0) await supabase.from("memories").delete().in("id", old);
        setMemories((prev) => [...fresh, ...prev.filter((m) => !old.includes(m.id))]);
      } catch {
        // keep the messages and try again after the next one
        learnBufferRef.current = [...samples, ...learnBufferRef.current].slice(-12);
      } finally {
        learningRef.current = false;
      }
    },
    [autoLearn, incognito, supabase, user, getAuthHeaders, replicaVoice, memories]
  );

  const commitVoiceTurn = useCallback(
    async (userText: string, assistantText: string, engineLabel: string) => {
      let threadId = incognito ? "incognito" : activeThreadId;
      if (!threadId) {
        threadId = crypto.randomUUID();
        const newThread: ChatThread = {
          id: threadId,
          node_id: activeProjectId,
          title: userText.slice(0, 44) || "Voice Conversation",
          starred: false,
          canvas_nodes: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        setThreads((prev) => [newThread, ...prev]);
        setActiveThreadId(threadId);
        if (supabase && user) {
          await supabase.from("threads").insert({
            id: newThread.id,
            user_id: user.id,
            node_id: newThread.node_id,
            title: newThread.title,
          });
        }
      }

      const uMsg: ChatMessage = {
        id: crypto.randomUUID(),
        thread_id: threadId,
        role: "user",
        content: userText,
        created_at: new Date().toISOString(),
      };
      const aMsg: ChatMessage = {
        id: crypto.randomUUID(),
        thread_id: threadId,
        role: "assistant",
        content: assistantText,
        engine: toSovereignEngineLabel(engineLabel),
        created_at: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, uMsg, aMsg]);
      persistMessage(uMsg);
      persistMessage(aMsg);
      if (engineLabel !== "DOOM Pilot") void learnFromMessage(userText);
    },
    [activeProjectId, activeThreadId, incognito, learnFromMessage, persistMessage, supabase, user]
  );

  const runFastVoiceTurn = useCallback(
    async (spokenText: string, voiceLanguageRule = ""): Promise<string> => {
      const clean = spokenText.trim();
      if (!clean) return "";

      // Follow spoken OS commands directly from Voice mode!
      const instant = matchInstantOsCommand(clean);
      if (instant.matched && instant.target && nativeStatus.platform !== "web") {
        const reply = await executePilotCommand(clean);
        await commitVoiceTurn(clean, reply, "DOOM Pilot");
        return reply;
      }

      // If user explicitly says "pilot ..." or "click ..." on native OS, hand to Pilot!
      if (
        nativeStatus.platform !== "web" &&
        /^(?:pilot|click|tap|scroll|type)\b/i.test(clean)
      ) {
        const reply = await executePilotCommand(clean);
        await commitVoiceTurn(clean, reply, "DOOM Pilot");
        return reply;
      }

      const authHeaders = await getAuthHeaders();
      const activeProject = projects.find((p) => p.id === activeProjectId) || null;
      const activeProjFiles = activeProjectId ? projectFiles[activeProjectId] || [] : [];

      const wireMessages = [
        ...messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        { role: "user" as const, content: clean },
      ];

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          messages: wireMessages,
          route: "fast",
          style: "concise",
          searchMode: "auto",
          fastVoice: true,
          voiceLanguageRule,
          systemPrompt: activeProject?.system_prompt || "",
          files: activeProjFiles.map((f) => ({ name: f.name, content: f.content })),
          memories: incognito ? [] : memoriesForChat(memories),
          replicaVoice: incognito ? "" : replicaVoice,
          customInstructions,
        }),
      });

      if (!res.ok || !res.body) throw new Error("Voice connection failed.");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let acc = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const events = buf.split("\n\n");
        buf = events.pop() || "";
        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith("data:")) continue;
          try {
            const parsed = JSON.parse(line.slice(5).trim());
            if (parsed.type === "token" && parsed.text) acc += parsed.text;
          } catch {
            // ignore
          }
        }
      }

      const finalReply = acc.trim() || "I'm listening — could you say that again?";
      await commitVoiceTurn(clean, finalReply, "DOOM Voice");
      return finalReply;
    },
    [
      activeProjectId,
      commitVoiceTurn,
      replicaVoice,
      customInstructions,
      incognito,
      executePilotCommand,
      getAuthHeaders,
      memories,
      messages,
      nativeStatus.platform,
      projectFiles,
      projects,
    ]
  );

  // MAIN CHAT / STUDIO / MEDIA SEND ENGINE
  const sendMessage = async (
    overridePrompt?: string,
    baseHistory?: ChatMessage[],
    forceForge = false
  ): Promise<string> => {
    const rawPrompt = (overridePrompt !== undefined ? overridePrompt : input).trim();
    if ((!rawPrompt && attachments.length === 0) || sending) return "";

    setErrorBanner("");
    userScrolledUpRef.current = false;
    if (mode !== "home" && mode !== "studio") setMode("home");

    const currentAttachments = overridePrompt === undefined ? [...attachments] : [];
    if (overridePrompt === undefined) {
      setInput("");
      setAttachments([]);
    }

    let threadId = incognito ? "incognito" : activeThreadId;
    const isBrandNewThread = !threadId;
    if (!threadId) {
      threadId = crypto.randomUUID();
      const initialTitle = rawPrompt.slice(0, 46) || currentAttachments[0]?.name || "New Chat";
      const draftCanvas = canvasByThread["draft"] || [];
      const newThread: ChatThread = {
        id: threadId,
        node_id: activeProjectId,
        title: initialTitle,
        starred: false,
        canvas_nodes: draftCanvas,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      setThreads((prev) => [newThread, ...prev]);
      setActiveThreadId(threadId);
      if (draftCanvas.length > 0) {
        setCanvasByThread((prev) => ({ ...prev, [threadId!]: draftCanvas, draft: [] }));
        saveLocalCanvas(threadId, draftCanvas);
        saveLocalCanvas("draft", []);
      }
      if (supabase && user) {
        await supabase.from("threads").insert({
          id: newThread.id,
          user_id: user.id,
          node_id: newThread.node_id,
          title: newThread.title,
          canvas_nodes: draftCanvas,
        });
      }
    }

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      thread_id: threadId,
      role: "user",
      content:
        rawPrompt || `Analyze attached file(s): ${currentAttachments.map((a) => a.name).join(", ")}`,
      attachments: currentAttachments.map((a) => ({
        name: a.name,
        kind: a.kind,
        dataUrl: a.dataUrl,
      })),
      created_at: new Date().toISOString(),
    };

    const assistantId = crypto.randomUUID();
    const placeholder: ChatMessage = {
      id: assistantId,
      thread_id: threadId,
      role: "assistant",
      content: "",
      reasoning: "",
      sources: [],
      search_verified: false,
      created_at: new Date().toISOString(),
    };

    const historyBefore = baseHistory !== undefined ? baseHistory : messages;
    setMessages([...historyBefore, userMsg, placeholder]);
    setSending(true);
    setStatusLabel("Thinking...");
    persistMessage(userMsg);
    if (overridePrompt === undefined) void learnFromMessage(rawPrompt);

    const authHeaders = await getAuthHeaders();

    // Instant 0.1s Native OS Commands right from Home chat!
    const instantCmd = matchInstantOsCommand(rawPrompt);
    if (instantCmd.matched && instantCmd.target && nativeStatus.platform !== "web") {
      const reply = await executePilotCommand(rawPrompt);
      const doneMsg: ChatMessage = {
        ...placeholder,
        content: reply,
        engine: "DOOM Pilot",
        model: "DOOM Pilot",
      };
      setMessages((prev) => prev.map((m) => (m.id === assistantId ? doneMsg : m)));
      persistMessage(doneMsg);
      setSending(false);
      setStatusLabel("");
      return reply;
    }

    // Natural Image / Video Generation
    const mediaIntent = extractMediaIntent(rawPrompt);
    if (mediaIntent.kind === "image" && currentAttachments.length === 0) {
      setStatusLabel("Creating visual in DOOM Studio...");
      try {
        const res = await fetch("/api/image", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders },
          body: JSON.stringify({ prompt: mediaIntent.prompt }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Image generation failed.");

        const doneMsg: ChatMessage = {
          ...placeholder,
          content: `Created visual for **${data.promptUsed || mediaIntent.prompt}**`,
          image_url: data.imageUrl,
          engine: "DOOM Studio",
          model: "DOOM Studio",
        };
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? doneMsg : m)));
        persistMessage(doneMsg);
        return doneMsg.content;
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : "Image generation failed.");
        setLastFailedPrompt(rawPrompt);
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        return "";
      } finally {
        setSending(false);
        setStatusLabel("");
      }
    }

    if (mediaIntent.kind === "video" && currentAttachments.length === 0) {
      setStatusLabel("Rendering video in DOOM Studio...");
      try {
        const res = await fetch("/api/video", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders },
          body: JSON.stringify({ prompt: mediaIntent.prompt }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Video generation failed.");

        const doneMsg: ChatMessage = {
          ...placeholder,
          content: `Rendered video for **${data.promptUsed || mediaIntent.prompt}**`,
          video_url: data.videoUrl,
          engine: "DOOM Studio",
          model: "DOOM Studio",
        };
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? doneMsg : m)));
        persistMessage(doneMsg);
        return doneMsg.content;
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : "Video generation failed.");
        setLastFailedPrompt(rawPrompt);
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        return "";
      } finally {
        setSending(false);
        setStatusLabel("");
      }
    }

    // Zero-Lag Streaming Chat
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const activeProject = projects.find((p) => p.id === activeProjectId) || null;
    const activeProjFiles = activeProjectId ? projectFiles[activeProjectId] || [] : [];
    const currentForge = artifacts.find((a) => a.id === activeArtifactId) || null;
    const isForge = forceForge || mode === "studio";

    let accText = "";
    let accReasoning = "";
    let metaEngine = "DOOM Apex";
    let metaSources: WebSource[] = [];
    let metaVerified = false;
    let rafPending = false;

    const flushUI = () => {
      rafPending = false;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: accText,
                reasoning: accReasoning || null,
                engine: metaEngine,
                model: metaEngine,
                sources: metaSources,
                search_verified: metaVerified,
              }
            : m
        )
      );
    };

    const scheduleFlush = () => {
      if (!rafPending) {
        rafPending = true;
        requestAnimationFrame(flushUI);
      }
    };

    try {
      const wireMessages = [...historyBefore, userMsg].map((m, idx, arr) => ({
        role: m.role,
        content: m.content,
        attachments:
          idx === arr.length - 1
            ? currentAttachments.map((a) => ({
                name: a.name,
                kind: a.kind,
                dataUrl: a.dataUrl,
                textContent: a.textContent,
              }))
            : m.attachments,
      }));

      setStatusLabel(isForge ? "Building in DOOM Studio..." : "Thinking...");

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        signal: ctrl.signal,
        body: JSON.stringify({
          messages: wireMessages,
          route: modelRoute,
          style: writingStyle,
          searchMode,
          forgeMode: isForge,
          systemPrompt: activeProject?.system_prompt || "",
          replicaVoice: incognito ? "" : replicaVoice,
          customInstructions,
          files: activeProjFiles.map((f) => ({ name: f.name, content: f.content })),
          memories: incognito ? [] : memoriesForChat(memories),
          existingForge: currentForge
            ? {
                title: currentForge.title,
                type: currentForge.type,
                content: currentForge.content,
                version: currentForge.version,
              }
            : null,
        }),
      });

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Server error (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const events = buf.split("\n\n");
        buf = events.pop() || "";

        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith("data:")) continue;
          try {
            const parsed = JSON.parse(line.slice(5).trim());
            if (parsed.type === "sources" && Array.isArray(parsed.sources)) {
              metaSources = parsed.sources;
              metaVerified = metaSources.length > 0;
              setStatusLabel("Verified live sources · Writing...");
              scheduleFlush();
            } else if (parsed.type === "meta") {
              metaEngine = toSovereignEngineLabel(parsed.engine);
              if (typeof parsed.searchVerified === "boolean") metaVerified = parsed.searchVerified;
              setStatusLabel("");
              scheduleFlush();
            } else if (parsed.type === "reasoning" && parsed.text) {
              accReasoning += parsed.text;
              scheduleFlush();
            } else if (parsed.type === "token" && parsed.text) {
              accText += parsed.text;
              scheduleFlush();
            } else if (parsed.type === "error") {
              throw new Error(parsed.error || "Stream failed.");
            }
          } catch (inner) {
            if (inner instanceof Error && !inner.message.includes("JSON")) throw inner;
          }
        }
      }

      const { cleanText, artifact } = extractArtifactFromContent(accText);
      const finalContent = cleanText || "No response received. Click Regenerate to try again.";

      let savedArt: ArtifactItem | null = null;
      if (artifact) {
        savedArt = { ...artifact, id: `art_${assistantId}`, version: artifacts.length + 1 };
        setArtifacts((prev) => [...prev, savedArt!]);
        setActiveArtifactId(savedArt.id);
        setMode("studio");
      }

      const finalMsg: ChatMessage = {
        ...placeholder,
        content: finalContent,
        reasoning: accReasoning || null,
        engine: metaEngine,
        model: metaEngine,
        sources: metaSources,
        search_verified: metaVerified,
        forge_artifact: savedArt,
      };

      setMessages((prev) => prev.map((m) => (m.id === assistantId ? finalMsg : m)));
      persistMessage(finalMsg);

      if (supabase && user && !incognito) {
        supabase
          .from("threads")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", threadId)
          .then(() => {});
      }

      if (isBrandNewThread && rawPrompt.length >= 4) {
        fetch("/api/title", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders },
          body: JSON.stringify({ prompt: rawPrompt }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (!d?.title) return;
            setThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, title: d.title } : t)));
            if (supabase && user) {
              supabase.from("threads").update({ title: d.title }).eq("id", threadId);
            }
          })
          .catch(() => {});
      }

      return finalContent;
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        if (accText.trim()) {
          const partialMsg: ChatMessage = {
            ...placeholder,
            content: accText,
            reasoning: accReasoning || null,
            engine: metaEngine,
            model: metaEngine,
            sources: metaSources,
            search_verified: metaVerified,
          };
          setMessages((prev) => prev.map((m) => (m.id === assistantId ? partialMsg : m)));
          persistMessage(partialMsg);
        }
        return accText;
      }

      setErrorBanner(err instanceof Error ? err.message : "Request failed.");
      setLastFailedPrompt(rawPrompt);
      // Keep whatever had already arrived instead of wiping it.
      if (accText.trim()) {
        const partialMsg: ChatMessage = {
          ...placeholder,
          content: `${accText}\n\n_Reply was cut off. Click Regenerate to try again._`,
          reasoning: accReasoning || null,
          engine: metaEngine,
          model: metaEngine,
          sources: metaSources,
          search_verified: metaVerified,
        };
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? partialMsg : m)));
        persistMessage(partialMsg);
        return accText;
      }
      setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      return "";
    } finally {
      abortRef.current = null;
      setSending(false);
      setStatusLabel("");
      textareaRef.current?.focus();
    }
  };

  const handleRegenerate = () => {
    if (sending || messages.length === 0) return;
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === "user");
    if (lastUserIdx === -1) return;
    const realIdx = messages.length - 1 - lastUserIdx;
    sendMessage(messages[realIdx].content, messages.slice(0, realIdx));
  };

  const handleCommitEdit = (msgId: string) => {
    const idx = messages.findIndex((m) => m.id === msgId);
    if (idx === -1) return;
    const clean = editingText.trim();
    setEditingMsgId(null);
    if (!clean) return;
    sendMessage(clean, messages.slice(0, idx));
  };

  const handleUpdateArtifactCode = (artId: string, newCode: string) => {
    setArtifacts((prev) => prev.map((a) => (a.id === artId ? { ...a, content: newCode } : a)));
  };

  const activeArtifact = artifacts.find((a) => a.id === activeArtifactId) || null;
  const activeProject = projects.find((p) => p.id === activeProjectId) || null;
  const activeProjFiles = activeProjectId ? projectFiles[activeProjectId] || [] : [];
  const activeThreadObj = threads.find((t) => t.id === activeThreadId) || null;

  useEffect(() => {
    const q = historySearch.trim();
    setContentMatchIds(new Set());
    if (!supabase || !user || q.length < 3) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
      const { data } = await supabase.from("messages").select("thread_id").ilike("content", pattern).limit(200);
      if (!cancelled && data) setContentMatchIds(new Set(data.map((r) => r.thread_id as string)));
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [historySearch, supabase, user]);

  const filteredThreads = useMemo(() => {
    let list = activeProjectId ? threads.filter((t) => t.node_id === activeProjectId) : threads;
    const q = historySearch.toLowerCase().trim();
    if (q) list = list.filter((t) => t.title.toLowerCase().includes(q) || contentMatchIds.has(t.id));
    return [...list].sort((a, b) => Number(b.starred) - Number(a.starred));
  }, [threads, activeProjectId, historySearch, contentMatchIds]);

  // 1. Boot Screen
  if (authLoading) {
    return (
      <div className="h-dvh-safe flex flex-col items-center justify-center gap-4 bg-[var(--bg-canvas)]">
        <DoomLogo size={56} thinking theme={theme} />
        <p className="text-xs font-mono tracking-[0.24em] uppercase text-[var(--text-muted)]">
          STARTING {BRAND.name}...
        </p>
      </div>
    );
  }

  // 2. Auth Gate (Pure Electric Cobalt Blue)
  if (supabase && !user) {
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
              className="doom-btn w-full py-2.5 rounded-xl bg-[var(--accent)] hover:brightness-110 text-slate-950 font-semibold text-sm disabled:opacity-50"
            >
              {authSubmitting
                ? "Signing in..."
                : authMode === "signin"
                ? `Sign in to ${BRAND.name}`
                : "Create account"}
            </button>
          </form>

          <a href="/privacy" className="block text-center text-[11px] text-[var(--text-muted)] underline">Privacy policy</a>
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

  // 3. Main Cobalt Spatial AI OS
  return (
    <div
      className="h-dvh-safe relative flex flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-main)]"
      onDragOver={(e) => {
        e.preventDefault();
        setDraggingFiles(true);
      }}
      onDragLeave={() => setDraggingFiles(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDraggingFiles(false);
        if (e.dataTransfer.files?.length) ingestFiles(e.dataTransfer.files);
      }}
    >
      {/* Ambient Cobalt Plasma Orbs + 60fps Interactive Moving Spheres & Elliptical Orbital Paths */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden opacity-85">
        <div className="liquid-aura-orb-1 absolute -left-32 -top-32 h-[520px] w-[520px] rounded-full" />
        <div className="liquid-aura-orb-2 absolute -bottom-40 right-[-10%] h-[540px] w-[540px] rounded-full" />
      </div>
      <OrbitalCoreBackdrop
        theme={theme}
        active={sending || verifying || pilotRunning || jarvisOpen}
        subtle={mode !== "home" || messages.length > 0}
        paused={mode === "studio" || mode === "canvas" || jarvisOpen}
      />

      {/* Drag & Drop Glass Overlay */}
      {draggingFiles && (
        <div className="fixed inset-4 z-50 flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-[var(--accent)] bg-[#040710]/85 pointer-events-none">
          <Paperclip className="w-10 h-10 text-[var(--accent)]" />
          <p className="text-lg font-serif font-semibold">Drop PDFs, screenshots, or code into {BRAND.name}</p>
        </div>
      )}

      {/* Responsive Top Command Bar: 1 Clean Row on Laptop (md+), 2 Zero-Overflow Rows on Mobile */}
      <header className="relative z-30 px-2.5 sm:px-5 pt-[max(0.6rem,env(safe-area-inset-top))] pb-1.5 sm:pb-2 shrink-0 w-full">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-2 px-2.5 sm:px-3.5 py-2 rounded-2xl bg-[var(--bg-glass)] border border-[var(--border-glass)] shadow-lg">
          {/* Row 1 (Mobile: Brand + History on left, Utilities on right; Desktop: splits left & right seamlessly via md:contents) */}
          <div className="flex items-center justify-between gap-2 w-full md:contents">
            {/* Left: Brand + History Filmstrip */}
            <div className="flex items-center gap-2 shrink-0 md:order-1">
              <button
                type="button"
                onClick={() => startNewChat(activeProjectId)}
                className="doom-btn flex items-center gap-2 pr-1 rounded-xl"
                title="Start new conversation"
              >
                <DoomLogo size={26} thinking={sending || verifying || pilotRunning} theme={theme} />
                <span className="font-serif font-semibold tracking-[0.14em] text-sm">
                  {BRAND.name}
                </span>
              </button>

              <div className="doom-tip-wrap">
                <button
                  type="button"
                  onClick={() => setHistoryOpen((o) => !o)}
                  className={`doom-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border ${
                    historyOpen
                      ? "bg-[var(--accent-soft)] border-[var(--border-strong)] text-[var(--accent)]"
                      : "bg-[var(--bg-canvas)]/70 border-[var(--border-glass)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">History</span>
                  <span className="text-[10px] font-mono opacity-75">{threads.length}</span>
                </button>
                <div className="doom-tip-box hidden md:block">
                  <div className="text-[11px] font-semibold text-[var(--accent)]">Visual History Gallery</div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                    Browse saved chats as clean cards — each chat opens with its own Canvas board.
                  </p>
                </div>
              </div>
            </div>

            {/* Right: Theme + Settings + Voice */}
            <div className="flex items-center gap-1.5 shrink-0 md:order-3">
              <button
                type="button"
                onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
                title="Toggle Cobalt Dark / Alabaster Ice Light"
                className="doom-btn p-2 rounded-xl bg-[var(--bg-canvas)]/70 border border-[var(--border-glass)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              >
                {theme === "dark" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => setToolsOpen(true)}
                title="Tools: Gmail, Calendar, reminders, shortcuts"
                className="doom-btn p-2 rounded-xl bg-[var(--bg-canvas)]/70 border border-[var(--border-glass)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              >
                <Wrench className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setSettingsTab("core");
                  setSettingsOpen(true);
                }}
                title="Settings, Projects & Memory"
                className="doom-btn p-2 rounded-xl bg-[var(--bg-canvas)]/70 border border-[var(--border-glass)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>

              <div className="doom-tip-wrap">
                <button
                  type="button"
                  onClick={() => setJarvisOpen(true)}
                  className="doom-btn inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-[var(--accent)] text-slate-950 font-semibold text-xs"
                >
                  <AudioLines className="w-3.5 h-3.5" />
                  <span>Voice</span>
                </button>
                <div className="doom-tip-box hidden md:block" style={{ left: "auto", right: 0, transform: "none" }}>
                  <div className="text-[11px] font-semibold text-[var(--accent)]">DOOM Voice</div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                    Sub-second real-time voice conversation &amp; hands-free spoken commands.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Center / Mobile Row 2: Full-Width 5-Column Grid on Mobile, Centered Pill on Laptop */}
          <nav className="grid grid-cols-5 md:flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-canvas)]/75 border border-[var(--border-glass)] overflow-visible w-full md:w-auto md:order-2">
            {NAV_TABS.map((t) => {
              const active = mode === t.id;
              return (
                <div key={t.id} className="doom-tip-wrap min-w-0 md:shrink-0">
                  <button
                    type="button"
                    onClick={() => setMode(t.id)}
                    className={`doom-btn w-full md:w-auto px-1.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-medium whitespace-nowrap text-center ${
                      active
                        ? "bg-[var(--accent)] text-slate-950 font-semibold shadow-sm shadow-sky-400/30"
                        : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-white/5"
                    }`}
                  >
                    {t.label}
                    {t.id === "canvas" && activeCanvasNodes.length > 0 && (
                      <span className={`ml-0.5 sm:ml-1 text-[9px] sm:text-[10px] font-mono ${active ? "text-slate-950/75" : "text-[var(--accent)]"}`}>
                        {activeCanvasNodes.length}
                      </span>
                    )}
                    {t.id === "studio" && artifacts.length > 0 && (
                      <span className={`ml-0.5 sm:ml-1 text-[9px] sm:text-[10px] font-mono ${active ? "text-slate-950/75" : "text-[var(--accent)]"}`}>
                        {artifacts.length}
                      </span>
                    )}
                  </button>
                  <div className="doom-tip-box hidden md:block">
                    <div className="text-[11px] font-semibold text-[var(--accent)]">{t.tipTitle}</div>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">{t.tipDesc}</p>
                  </div>
                </div>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Active Project Strip */}
      {activeProject && (
        <div className="relative z-20 px-4 pb-1 shrink-0">
          <div className="max-w-4xl mx-auto px-3 py-1.5 rounded-xl bg-[var(--bg-glass)] border border-[var(--border-glass)] flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <BookOpen className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
              <span className="font-semibold text-[var(--accent)] shrink-0">{activeProject.name}</span>
              {activeProjFiles.map((f) => (
                <span key={f.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-glass)] shrink-0">
                  <FileText className="w-3 h-3 text-[var(--accent)]" />
                  {f.name}
                </span>
              ))}
            </div>
            <label className="shrink-0 cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] font-medium">
              <Plus className="w-3 h-3" /> Add PDF
              <input
                type="file"
                multiple
                accept=".pdf,.docx,.xlsx,.pptx,.txt,.md,.json,.ts,.tsx,.js,.py,.csv"
                className="hidden"
                onChange={(e) => handleUploadProjectFile(activeProject.id, e.target.files)}
              />
            </label>
          </div>
        </div>
      )}

      {/* MORPHING WORKSPACE VIEWPORT */}
      <div className="relative z-10 flex-1 flex flex-col min-h-0 overflow-hidden">
        {/* MODE 1: HOME (Core + Live Streaming Chat) */}
        {mode === "home" && (
          <div className="enter-home flex-1 flex flex-col min-h-0">
            <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto no-scrollbar px-3.5 sm:px-6 py-3 sm:py-4">
              {messages.length === 0 ? (
                <div className="max-w-2xl mx-auto min-h-full flex flex-col items-center justify-center text-center gap-3.5 sm:gap-5 py-3 sm:py-6">
                  <button
                    type="button"
                    onClick={() => setJarvisOpen(true)}
                    title="Tap Core to speak with DOOM"
                    className="relative group focus:outline-none"
                  >
                    <span
                      className="absolute -inset-5 sm:-inset-6 rounded-full opacity-75 group-hover:opacity-100 transition"
                      style={{ background: "radial-gradient(circle, var(--accent-glow) 0%, transparent 72%)" }}
                    />
                    <span className="sm:hidden relative z-10 inline-flex">
                      <DoomLogo size={54} thinking={sending || jarvisOpen} theme={theme} />
                    </span>
                    <span className="hidden sm:inline-flex relative z-10">
                      <DoomLogo size={72} thinking={sending || jarvisOpen} theme={theme} />
                    </span>
                  </button>

                  <div className="space-y-1.5 px-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-mono uppercase tracking-[0.18em] bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border-strong)]">
                      {BRAND.name} · {BRAND.subtitle} READY
                    </span>
                    <h1 className="text-2xl sm:text-4xl font-serif font-semibold tracking-tight pt-0.5 leading-tight">
                      What can <span className="text-[var(--accent)]">{BRAND.name}</span> help with today?
                    </h1>
                    <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
                      Ask anything, pin insights to this chat&apos;s Canvas, verify facts live, build 3D apps in Studio, or steer your OS with Pilot.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="max-w-3xl mx-auto space-y-6 pb-4">
                  {messages.map((msg, index) => {
                    const isUser = msg.role === "user";
                    const isLastAssistant = !isUser && index === messages.length - 1;
                    const thinkOpen = Boolean(expandedThinking[msg.id]);

                    return (
                      <div key={msg.id} className={`flex gap-3.5 ${isUser ? "justify-end" : "justify-start"}`}>
                        {!isUser && (
                          <div className="mt-0.5">
                            <DoomLogo size={26} thinking={isLastAssistant && sending} theme={theme} />
                          </div>
                        )}

                        <div
                          className={`min-w-0 ${
                            isUser
                              ? "max-w-[85%] rounded-2xl px-4 py-2.5 bg-[var(--bg-user-pill)] border border-[var(--border-glass)]"
                              : "flex-1"
                          }`}
                        >
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-2 mb-2">
                              {msg.attachments.map((att, ai) =>
                                att.kind === "image" && att.dataUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img key={ai} src={att.dataUrl} alt={att.name} className="max-h-44 rounded-xl border border-[var(--border-glass)]" />
                                ) : (
                                  <span key={ai} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-xs text-[var(--accent)] border border-[var(--border-strong)]">
                                    <FileText className="w-3.5 h-3.5" /> {att.name}
                                  </span>
                                )
                              )}
                            </div>
                          )}

                          {isUser && editingMsgId === msg.id ? (
                            <div className="space-y-2">
                              <textarea
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                rows={3}
                                className="w-full p-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-sm focus:outline-none"
                              />
                              <div className="flex justify-end gap-2">
                                <button type="button" onClick={() => setEditingMsgId(null)} className="px-2.5 py-1 text-xs rounded-lg bg-white/5">Cancel</button>
                                <button type="button" onClick={() => handleCommitEdit(msg.id)} className="px-3 py-1 text-xs rounded-lg bg-[var(--accent)] text-slate-950 font-semibold">Resend</button>
                              </div>
                            </div>
                          ) : isUser ? (
                            <div className="group">
                              <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                              <div className="mt-1 flex justify-end opacity-0 group-hover:opacity-100 transition">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsgId(msg.id);
                                    setEditingText(msg.content);
                                  }}
                                  className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)]"
                                >
                                  <Edit3 className="w-3 h-3" /> Edit
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              {msg.reasoning && (
                                <div className="rounded-xl border border-[var(--border-glass)] bg-[var(--bg-glass)] overflow-hidden">
                                  <button
                                    type="button"
                                    onClick={() => setExpandedThinking((p) => ({ ...p, [msg.id]: !p[msg.id] }))}
                                    className="w-full px-3 py-2 flex items-center gap-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-main)]"
                                  >
                                    {thinkOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                    <Brain className="w-3.5 h-3.5 text-[var(--accent)]" />
                                    <span>Thought process</span>
                                  </button>
                                  {thinkOpen && (
                                    <div className="px-3.5 pb-3 pt-1 text-xs font-mono text-[var(--text-muted)] whitespace-pre-wrap border-t border-[var(--border-glass)] max-h-64 overflow-y-auto">
                                      {msg.reasoning}
                                    </div>
                                  )}
                                </div>
                              )}

                              {msg.sources && msg.sources.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {msg.sources.slice(0, 6).map((s, si) => (
                                    <a
                                      key={si}
                                      href={s.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] bg-[var(--accent-soft)] hover:brightness-110 text-[var(--accent)] border border-[var(--border-strong)] max-w-[230px]"
                                    >
                                      <Globe className="w-3 h-3 shrink-0" />
                                      <span className="truncate">{s.title}</span>
                                    </a>
                                  ))}
                                </div>
                              )}

                              {msg.image_url && (
                                <div className="relative inline-block rounded-2xl overflow-hidden border border-[var(--border-glass)] bg-black/40">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={msg.image_url} alt="DOOM Studio visual" className="max-w-full max-h-[460px] object-contain" />
                                  <a
                                    href={msg.image_url}
                                    download={`doom-studio-${Date.now()}.jpg`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/75 hover:bg-black text-white text-xs font-medium backdrop-blur"
                                  >
                                    <Download className="w-3.5 h-3.5" /> Save
                                  </a>
                                </div>
                              )}

                              {msg.video_url && (
                                <div className="rounded-2xl overflow-hidden border border-[var(--border-glass)] bg-black/50 max-w-xl">
                                  <video src={msg.video_url} controls autoPlay loop muted playsInline className="w-full max-h-[420px]" />
                                </div>
                              )}

                              {msg.content ? (
                                <RichMessageBody content={msg.content} />
                              ) : isLastAssistant && sending ? (
                                <p className="text-xs font-mono text-[var(--accent)] animate-pulse">
                                  {statusLabel || "Thinking..."}
                                </p>
                              ) : null}

                              {msg.forge_artifact && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveArtifactId(msg.forge_artifact!.id);
                                    setMode("studio");
                                  }}
                                  className="doom-btn w-full sm:w-auto flex items-center gap-3 px-4 py-3 rounded-xl bg-[var(--accent-soft)] hover:brightness-110 border border-[var(--border-strong)] text-left"
                                >
                                  <Layers className="w-5 h-5 text-[var(--accent)] shrink-0" />
                                  <div>
                                    <div className="text-sm font-semibold">{msg.forge_artifact.title}</div>
                                    <div className="text-[11px] text-[var(--accent)]">
                                      Open live {msg.forge_artifact.type.toUpperCase()} preview in Studio
                                    </div>
                                  </div>
                                </button>
                              )}

                              {!(isLastAssistant && sending) && msg.content && (
                                <div className="flex flex-wrap items-center gap-2.5 pt-1 text-[11px] text-[var(--text-muted)]">
                                  <span className="font-mono px-2 py-0.5 rounded-md bg-[var(--bg-glass)] border border-[var(--border-glass)]">
                                    {toSovereignEngineLabel(msg.engine)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await navigator.clipboard.writeText(msg.content).catch(() => {});
                                      setCopiedMsgId(msg.id);
                                      setTimeout(() => setCopiedMsgId(null), 1600);
                                    }}
                                    className="inline-flex items-center gap-1 hover:text-[var(--text-main)]"
                                  >
                                    {copiedMsgId === msg.id ? <Check className="w-3.5 h-3.5 text-[var(--accent)]" /> : <Copy className="w-3.5 h-3.5" />}
                                    {copiedMsgId === msg.id ? "Copied" : "Copy"}
                                  </button>
                                  {!incognito && (
                                    <button
                                      type="button"
                                      onClick={() => pinMessageToCanvas(msg)}
                                      className="inline-flex items-center gap-1 hover:text-[var(--accent)]"
                                    >
                                      <GitBranch className="w-3.5 h-3.5" />
                                      {pinnedNoticeId === msg.id ? "Pinned to Canvas!" : "+ Pin to Canvas"}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => speakMessage(msg)}
                                    className="inline-flex items-center gap-1 hover:text-[var(--text-main)]"
                                  >
                                    <Volume2 className={`w-3.5 h-3.5 ${speakingMsgId === msg.id ? "text-[var(--accent)]" : ""}`} />
                                    {speakingMsgId === msg.id ? "Stop" : "Listen"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => downloadDocx(msg.content)}
                                    className="inline-flex items-center gap-1 hover:text-[var(--text-main)]"
                                  >
                                    <Download className="w-3.5 h-3.5" /> Word
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!printAsPdf(msg.content)) setErrorBanner("Allow pop-ups to save this reply as PDF.");
                                    }}
                                    className="inline-flex items-center gap-1 hover:text-[var(--text-main)]"
                                  >
                                    <FileText className="w-3.5 h-3.5" /> PDF
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => downloadPptx(msg.content)}
                                    className="inline-flex items-center gap-1 hover:text-[var(--text-main)]"
                                  >
                                    <Download className="w-3.5 h-3.5" /> Slides
                                  </button>
                                  {/^\s*\|.*\|\s*$/m.test(msg.content) && (
                                    <button
                                      type="button"
                                      onClick={() => downloadXlsx(msg.content)}
                                      className="inline-flex items-center gap-1 hover:text-[var(--text-main)]"
                                    >
                                      <Download className="w-3.5 h-3.5" /> Excel
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const idx = messages.findIndex((m) => m.id === msg.id);
                                      const question = messages.slice(0, idx).reverse().find((m) => m.role === "user")?.content || "";
                                      const claim = `Fact-check this answer. Question: ${question.slice(0, 300)}\nAnswer: ${msg.content.slice(0, 850)}`;
                                      setVerifyInput(claim);
                                      setVerifyReport(null);
                                      setMode("verify");
                                      runVerifyCouncil(claim);
                                    }}
                                    className="inline-flex items-center gap-1 hover:text-[var(--accent)]"
                                  >
                                    <ShieldCheck className="w-3.5 h-3.5" /> Double-check
                                  </button>
                                  {isLastAssistant && (
                                    <button type="button" onClick={handleRegenerate} className="inline-flex items-center gap-1 hover:text-[var(--text-main)]">
                                      <RefreshCw className="w-3.5 h-3.5" /> Regenerate
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setReportTargetId(msg.id)}
                                    className="inline-flex items-center gap-1 hover:text-amber-400 ml-auto"
                                  >
                                    <Flag className="w-3 h-3" /> Report
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Error Banner */}
            {errorBanner && (
              <div className="mx-4 sm:mx-auto sm:max-w-3xl w-auto mb-2 px-3.5 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center justify-between gap-3">
                <span>{errorBanner}</span>
                <div className="flex items-center gap-2 shrink-0">
                  {lastFailedPrompt && (
                    <button type="button" onClick={() => { setInput(lastFailedPrompt); setErrorBanner(""); }} className="underline text-[var(--accent)]">
                      Restore prompt
                    </button>
                  )}
                  <button type="button" onClick={() => setErrorBanner("")}><X className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            )}

            {/* Common Everyday Suggestion Chips + Sleek Cobalt Command Dock */}
            <div className="px-3 sm:px-5 pt-1 pb-[max(0.9rem,env(safe-area-inset-bottom))] shrink-0">
              {messages.length === 0 && (
                <div className="max-w-3xl mx-auto mb-2 sm:mb-2.5 flex items-center justify-start sm:justify-center flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar gap-1.5 px-0.5">
                  {EVERYDAY_PROMPTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => sendMessage(p)}
                      className="doom-btn shrink-0 whitespace-nowrap px-3 py-1.5 rounded-full text-[11.5px] sm:text-xs bg-[var(--bg-glass)] border border-[var(--border-glass)] hover:border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}

              <div className="max-w-3xl mx-auto rounded-2xl border border-[var(--border-glass)] focus-within:border-[var(--border-strong)] bg-[var(--bg-glass-strong)] shadow-xl transition">
                {attachments.length > 0 && (
                  <div className="px-3.5 pt-3 flex flex-wrap gap-2">
                    {attachments.map((att) => (
                      <div key={att.id} className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-glass)] text-xs">
                        {att.kind === "image" && att.dataUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={att.dataUrl} alt={att.name} className="w-6 h-6 rounded object-cover" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 text-[var(--accent)]" />
                        )}
                        <span className="max-w-[140px] truncate">{att.name}</span>
                        <button type="button" onClick={() => setAttachments((p) => p.filter((x) => x.id !== att.id))} className="text-[var(--text-muted)] hover:text-red-400">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onPaste={handlePaste}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage();
                    }
                  }}
                  placeholder={`Ask ${BRAND.name} anything...`}
                  className="w-full resize-none bg-transparent px-4 pt-3 pb-2 text-[15px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:outline-none max-h-[180px]"
                />

                <div className="px-3 pb-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/*,.pdf,.docx,.xlsx,.pptx,.txt,.md,.json,.ts,.tsx,.js,.py,.csv"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.length) ingestFiles(e.target.files);
                        e.target.value = "";
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Attach PDF, Word, Excel, PowerPoint, image or code file"
                      className="doom-btn p-2 rounded-xl hover:bg-white/5 text-[var(--text-muted)] hover:text-[var(--text-main)]"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>

                    <select
                      value={modelRoute}
                      onChange={(e) => setModelRoute(e.target.value as ModelRoute)}
                      className="text-[11px] font-medium rounded-xl px-2 py-1 bg-transparent border border-[var(--border-glass)] text-[var(--text-muted)] focus:outline-none"
                    >
                      <option value="auto" className="bg-[#081020]">DOOM Apex</option>
                      <option value="fast" className="bg-[#081020]">DOOM Flash</option>
                      <option value="pro" className="bg-[#081020]">DOOM Pro</option>
                      <option value="vision" className="bg-[#081020]">DOOM Vision</option>
                    </select>

                    <button
                      type="button"
                      onClick={() =>
                        setSearchMode((m) => (m === "auto" ? "always" : m === "always" ? "research" : m === "research" ? "off" : "auto"))
                      }
                      className={`doom-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] border ${
                        searchMode === "off"
                          ? "border-transparent text-[var(--text-muted)] hover:bg-white/5"
                          : "border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Web: {searchMode}</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleIncognito}
                      title="Incognito: chat is not saved and memory is not used. Starts a new chat."
                      aria-pressed={incognito}
                      className={`doom-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] border ${
                        incognito
                          ? "border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-transparent text-[var(--text-muted)] hover:bg-white/5"
                      }`}
                    >
                      <Ghost className="w-3.5 h-3.5" />
                      <span className={incognito ? "" : "hidden sm:inline"}>{incognito ? "Incognito ON" : "Incognito"}</span>
                    </button>

                    <select
                      value={writingStyle}
                      onChange={(e) => setWritingStyle(e.target.value as WritingStyle)}
                      className="hidden sm:block text-[11px] rounded-xl px-2 py-1 bg-transparent border border-[var(--border-glass)] text-[var(--text-muted)] focus:outline-none"
                    >
                      <option value="default" className="bg-[#081020]">Default</option>
                      <option value="concise" className="bg-[#081020]">Concise</option>
                      <option value="explanatory" className="bg-[#081020]">Explanatory</option>
                      <option value="formal" className="bg-[#081020]">Formal</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={toggleDictation}
                      title="Voice dictation"
                      className={`doom-btn p-2 rounded-xl ${
                        listening
                          ? "bg-red-500/20 text-red-400 animate-pulse"
                          : "hover:bg-white/5 text-[var(--text-muted)] hover:text-[var(--text-main)]"
                      }`}
                    >
                      {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>

                    {sending ? (
                      <button
                        type="button"
                        onClick={() => abortRef.current?.abort()}
                        className="doom-btn p-2 rounded-xl bg-red-500 hover:bg-red-400 text-white"
                        title="Stop generating"
                      >
                        <Square className="w-4 h-4 fill-current" />
                      </button>
                    ) : input.trim() || attachments.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => sendMessage()}
                        className="doom-btn p-2 rounded-xl bg-[var(--accent)] hover:brightness-110 text-slate-950"
                        title="Send"
                      >
                        <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setJarvisOpen(true)}
                        className="doom-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent)] text-slate-950 font-semibold text-xs"
                        title="Open DOOM Voice"
                      >
                        <AudioLines className="w-3.5 h-3.5" />
                        <span>Voice</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* MODE 2: PER-CHAT SPATIAL CANVAS */}
        {mode === "canvas" && (
          <SpatialCanvas
            threadTitle={activeThreadObj?.title || "Current Chat"}
            nodes={activeCanvasNodes}
            onChangeNodes={handleUpdateCanvasNodes}
            onAskFromNode={(prompt) => {
              setMode("home");
              sendMessage(prompt);
            }}
          />
        )}

        {/* MODE 3: 3-MIND FACT VERIFY COUNCIL */}
        {mode === "verify" && (
          <div className="enter-verify relative flex-1 overflow-y-auto px-4 sm:px-6 py-6">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-sky-400 to-transparent verify-radar-line" />
            <div className="max-w-4xl mx-auto space-y-5">
              <div className="rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h2 className="text-lg font-serif font-semibold flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-[var(--accent)]" /> DOOM Verify Council
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      Cross-checks any claim, news item, or research question across 3 reasoning passes and live web sources.
                    </p>
                  </div>
                  {verifyReport && (
                    <div className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-strong)] text-xs font-mono font-bold text-[var(--accent)]">
                      CONFIDENCE: {verifyReport.confidence}%
                    </div>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runVerifyCouncil();
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    value={verifyInput}
                    onChange={(e) => setVerifyInput(e.target.value)}
                    placeholder="Enter a claim, stat, or live news question to verify..."
                    className="flex-1 min-w-0 px-4 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] focus:border-[var(--border-strong)] text-sm focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={verifying || !verifyInput.trim()}
                    className="doom-btn px-5 py-2.5 rounded-xl bg-[var(--accent)] text-slate-950 font-semibold text-xs disabled:opacity-45 shrink-0"
                  >
                    {verifying ? "Auditing..." : "Verify Now"}
                  </button>
                </form>

                {verifyError && <p className="text-xs text-red-400">{verifyError}</p>}
              </div>

              {verifyReport && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div className="rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass)] p-4 space-y-2">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-sky-400">
                        1 · Architect Draft
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--text-main)]">{verifyReport.architect}</p>
                    </div>
                    <div className="rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass)] p-4 space-y-2">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-indigo-400">
                        2 · Skeptic Audit
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--text-main)]">{verifyReport.skeptic}</p>
                    </div>
                    <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--accent-soft)] p-4 space-y-2">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent)]">
                        3 · Verified Verdict ({verifyReport.confidence}%)
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--text-main)] font-medium">
                        {verifyReport.verdict}
                      </p>
                    </div>
                  </div>

                  {verifyReport.sources.length > 0 && (
                    <div className="rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass)] p-4 space-y-2">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent)]">
                        Corroborating Live Web Sources ({verifyReport.sources.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {verifyReport.sources.map((s, idx) => (
                          <a
                            key={idx}
                            href={s.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] hover:border-[var(--border-strong)] transition"
                          >
                            <div className="text-xs font-semibold text-[var(--accent)] truncate">{s.title}</div>
                            <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 mt-0.5">{s.snippet}</p>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* MODE 4: AUTO-HEALING 3D & CODE STUDIO */}
        {mode === "studio" && (
          <div className="enter-studio flex-1 flex flex-col min-h-0">
            {activeArtifact ? (
              <ArtifactPreview
                artifact={activeArtifact}
                artifacts={artifacts}
                onSelectArtifact={setActiveArtifactId}
                onUpdateArtifactCode={handleUpdateArtifactCode}
                getAuthHeaders={getAuthHeaders}
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 gap-4">
                <div className="w-14 h-14 rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--accent)]">
                  <Layers className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-xl font-serif font-semibold">DOOM Auto-Healing Studio</h2>
                  <p className="text-xs text-[var(--text-muted)] max-w-md">
                    Build live 3D Three.js worlds, interactive React apps, calculators, or SVG diagrams. Any runtime error is caught and fixed in 1 click.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {[
                    "Build a 3D Cobalt Blue orbital crystal core in Three.js with OrbitControls and speed slider",
                    "Build an interactive monthly budget & savings calculator in React",
                    "Create an animated SVG system architecture diagram for an AI OS",
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendMessage(prompt, undefined, true)}
                      className="doom-btn px-3.5 py-2 rounded-xl text-xs bg-[var(--bg-glass)] border border-[var(--border-glass)] hover:border-[var(--border-strong)] text-[var(--text-main)]"
                    >
                      <Sparkles className="w-3.5 h-3.5 inline mr-1.5 text-[var(--accent)]" />
                      {prompt.slice(0, 48)}...
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* MODE 5: HARDENED WINDOWS & ANDROID OS PILOT */}
        {mode === "pilot" && (
          <PilotWorkspace
            nativeStatus={nativeStatus}
            pilotRunning={pilotRunning}
            pilotStepNote={pilotStepNote}
            pilotLogs={pilotLogs}
            wakeWordOn={wakeWordOn}
            backgroundHidden={backgroundHidden}
            onRefreshStatus={refreshNativeStatus}
            onToggleAutostart={async () => {
              const next = !nativeStatus.permissions.autostart;
              const ok = await nativeSetAutostart(next);
              if (ok) {
                setNativeStatus((s) => ({
                  ...s,
                  permissions: { ...s.permissions, autostart: next },
                }));
              }
            }}
            onOpenSettings={(section) => {
              nativeOpenSettings(section);
            }}
            onHideToBackground={async () => {
              setBackgroundHidden(true);
              setWakeWordOn(true);
              await nativeHideToBackground();
            }}
            onRestoreFromBackground={() => setBackgroundHidden(false)}
            onToggleWakeWord={() => setWakeWordOn((w) => !w)}
            onStartPilotCommand={(cmd) => {
              executePilotCommand(cmd);
            }}
            onStopPilot={() => {
              pilotAbortRef.current = true;
              setPilotRunning(false);
            }}
            onOpenVoice={() => setJarvisOpen(true)}
          />
        )}
      </div>

      {/* VISION-OS STYLE VISUAL HISTORY FILMSTRIP DRAWER */}
      {historyOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 flex items-end justify-center p-3 sm:p-5"
          onClick={() => setHistoryOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="enter-drawer w-full max-w-5xl rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-glass-strong)] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[var(--accent)]" />
                <h3 className="text-sm font-semibold">Visual Chat History</h3>
                <span className="text-xs text-[var(--text-muted)]">
                  · Every chat saves its own messages &amp; Canvas board
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[var(--text-muted)]" />
                  <input
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search chats and messages..."
                    className="pl-8 pr-3 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs focus:outline-none focus:border-[var(--border-strong)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => startNewChat(activeProjectId)}
                  className="doom-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--accent)] text-slate-950 font-semibold text-xs"
                >
                  <Plus className="w-3.5 h-3.5" /> New Chat
                </button>
                <button type="button" onClick={() => setHistoryOpen(false)} className="p-1.5 rounded-xl hover:bg-white/10">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {filteredThreads.length === 0 ? (
              <p className="text-xs text-center text-[var(--text-muted)] py-8">
                No saved conversations yet. Start chatting to build your visual filmstrip.
              </p>
            ) : (
              <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
                {filteredThreads.map((t) => {
                  const isActive = activeThreadId === t.id;
                  const cardCount = (canvasByThread[t.id] || t.canvas_nodes || []).length;
                  return (
                    <div
                      key={t.id}
                      onClick={() => {
                        abortRef.current?.abort();
                        incognitoRef.current = false;
                        setIncognito(false);
                        setActiveThreadId(t.id);
                        setHistoryOpen(false);
                      }}
                      className={`shrink-0 w-[235px] rounded-2xl border p-3.5 cursor-pointer transition flex flex-col justify-between gap-3 ${
                        isActive
                          ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                          : "border-[var(--border-glass)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-mono text-[var(--accent)]">
                            {cardCount} canvas {cardCount === 1 ? "card" : "cards"}
                          </span>
                          <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                            <button type="button" onClick={() => toggleStarThread(t)} className="p-1 rounded hover:bg-white/10" title="Pin">
                              <Pin className={`w-3 h-3 ${t.starred ? "text-[var(--accent)]" : "text-[var(--text-muted)]"}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingThreadId(t.id);
                                setRenamingTitle(t.title);
                              }}
                              className="p-1 rounded hover:bg-white/10 text-[var(--text-muted)]"
                              title="Rename"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button type="button" onClick={() => deleteThread(t.id)} className="p-1 rounded hover:bg-red-500/20 text-[var(--text-muted)] hover:text-red-400" title="Delete">
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {renamingThreadId === t.id ? (
                          <input
                            autoFocus
                            value={renamingTitle}
                            onChange={(e) => setRenamingTitle(e.target.value)}
                            onBlur={() => commitRenameThread(t.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitRenameThread(t.id);
                              if (e.key === "Escape") setRenamingThreadId(null);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="w-full px-2 py-1 rounded-lg bg-[var(--bg-glass-strong)] border border-[var(--border-strong)] text-xs focus:outline-none"
                          />
                        ) : (
                          <h4 className="text-sm font-semibold line-clamp-2 text-[var(--text-main)]">{t.title}</h4>
                        )}
                      </div>

                      <div className="text-[10px] text-[var(--text-muted)] flex items-center justify-between">
                        <span>{new Date(t.updated_at || t.created_at).toLocaleDateString()}</span>
                        {isActive && <span className="text-[var(--accent)] font-semibold">Active</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-SECOND DOOM VOICE OVERLAY */}
      <JarvisVoiceOverlay
        open={jarvisOpen}
        theme={theme}
        voiceLangCode={voiceLangCode}
        voiceGender={voiceGender}
        onChangeVoiceLang={setVoiceLangCode}
        onChangeVoiceGender={setVoiceGender}
        memories={incognito ? [] : memories.map((m) => m.content)}
        projectContext={
          activeProject
            ? `${activeProject.name}: ${activeProject.system_prompt}\n${activeProjFiles
                .map((f) => `[${f.name}] ${f.content.slice(0, 1500)}`)
                .join("\n")}`
            : ""
        }
        recentTranscript={messages
          .slice(-6)
          .map((m) => `${m.role === "user" ? "User" : BRAND.name}: ${m.content.slice(0, 400)}`)
          .join("\n")}
        onClose={() => setJarvisOpen(false)}
        onCommitTurn={commitVoiceTurn}
        onFastVoiceTurn={runFastVoiceTurn}
        getAuthHeaders={getAuthHeaders}
      />

      {/* SETTINGS, PROJECTS, MEMORY & SOVEREIGN STATUS MODAL */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-3xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[var(--border-glass)] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <DoomLogo size={28} theme={theme} />
                <div>
                  <h3 className="text-base font-serif font-semibold">{BRAND.name} Settings</h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {BRAND.identityLine} · Est. {BRAND.foundedDate}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setSettingsOpen(false)} className="p-1.5 rounded-lg hover:bg-white/5">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 pt-3 flex gap-3 border-b border-[var(--border-glass)] text-xs overflow-x-auto no-scrollbar">
              {(
                [
                  ["core", "Core & Voice"],
                  ["projects", "Projects"],
                  ["memory", "Memory & Learning"],
                  ["status", "System Status"],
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
                        <div className="text-xs font-semibold">DOOM Cipher Animation</div>
                        <div className="text-[11px] text-[var(--text-muted)]">Cobalt Dual-D rotation while thinking</div>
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
                        <span>DOOM Voice &amp; Language</span>
                      </div>
                      <select
                        value={voiceLangCode}
                        onChange={(e) => setVoiceLangCode(e.target.value)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-glass)] border border-[var(--border-glass)] text-xs focus:outline-none"
                      >
                        {VOICE_LANGUAGES.map((l) => (
                          <option key={l.code} value={l.code} className="bg-[#081020]">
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
                            <div className="text-[11px] text-[var(--text-muted)]">{vp.tagline}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5">
                    <div className="flex items-center gap-2.5">
                      <Radio className={`w-4 h-4 text-[var(--accent)] ${wakeWordOn ? "animate-pulse" : ""}`} />
                      <div>
                        <div className="text-xs font-semibold">Hands-Free &ldquo;Hey DOOM&rdquo;</div>
                        <div className="text-[11px] text-[var(--text-muted)]">Wakes DOOM Voice automatically</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWakeWordOn((w) => !w)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                        wakeWordOn ? "bg-[var(--accent)] text-slate-950" : "bg-white/10"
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
                      <FolderPlus className="w-4 h-4" /> Create Project Vault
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
                    <button type="submit" className="w-full py-2 rounded-xl bg-[var(--accent)] text-slate-950 font-semibold text-xs">
                      Create Project
                    </button>
                  </form>

                  <div className="space-y-1.5">
                    {activeProjectId && (
                      <button type="button" onClick={() => { startNewChat(null); setSettingsOpen(false); }} className="w-full text-left px-3 py-2 rounded-xl text-xs text-[var(--text-muted)] hover:bg-white/5">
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
                        <span className="text-[11px] opacity-75">{(projectFiles[p.id] || []).length} files</span>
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
                      placeholder="How should DOOM answer you? Saved on this device."
                      className="w-full p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs focus:outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-xs font-semibold">
                      <input type="checkbox" checked={autoLearn} onChange={(e) => toggleAutoLearn(e.target.checked)} />
                      Auto-learn from my chats
                    </label>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      DOOM picks up how you talk and lasting facts about you. Incognito chats are never learned. Edit or delete anything below.
                    </div>
                    <textarea
                      rows={5}
                      value={replicaVoice}
                      onChange={(e) => setReplicaVoice(e.target.value)}
                      placeholder="Fills itself as you chat..."
                      className="w-full p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs focus:outline-none"
                    />
                    <button type="button" onClick={handleSaveReplicaVoice} className="px-4 py-1.5 rounded-xl bg-[var(--accent)] text-slate-950 font-semibold text-xs">
                      {replicaSavedNotice ? "Saved!" : "Save"}
                    </button>
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-[var(--border-glass)]">
                    <div className="text-xs font-semibold">Persistent Memory ({memories.length})</div>
                    <div className="flex gap-2">
                      <input
                        value={newMemoryText}
                        onChange={(e) => setNewMemoryText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleAddMemory();
                        }}
                        placeholder="Add a fact DOOM should always remember..."
                        className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs focus:outline-none"
                      />
                      <button type="button" onClick={handleAddMemory} className="px-4 py-2 rounded-xl bg-[var(--accent)] text-slate-950 font-semibold text-xs">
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
                  {supabase && user && <DeleteAccount supabase={supabase} onDeleted={handleSignOut} />}
                  <a href="/privacy" className="block text-[11px] text-[var(--text-muted)] underline">Privacy policy</a>
                </div>
              )}

              {settingsTab === "status" && health && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {[
                    ["DOOM Flash Engine", health.providers.groq || health.providers.deepseek],
                    ["DOOM Pro & Studio Engine", health.providers.gemini || health.providers.deepseek],
                    ["DOOM Vision Core", health.providers.gemini || health.providers.openrouter],
                    ["DOOM Real-Time Voice", health.voice.geminiLive || health.voice.groqVoice],
                    ["DOOM Live Web Index", health.search.serper || health.search.tavily || health.search.firecrawl],
                    ["DOOM Visual Studio", health.media.cloudflareFlux || health.media.fal || health.media.pollinations],
                    ["DOOM Media Vault", health.media.r2Storage],
                    ["DOOM Security Shield", health.security.supabaseAuth],
                  ].map(([label, ok]) => (
                    <div key={String(label)} className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)]">
                      <span>{String(label)}</span>
                      <span className={`inline-flex items-center gap-1.5 text-[10px] font-mono ${ok ? "text-sky-400" : "text-[var(--text-muted)]"}`}>
                        <span className={`w-2 h-2 rounded-full ${ok ? "bg-sky-400" : "bg-white/20"}`} />
                        {ok ? "ONLINE" : "STANDBY"}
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
                  <button type="button" onClick={handleSignOut} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-500/15 text-red-400 text-xs">
                    <LogOut className="w-3.5 h-3.5" /> Sign out
                  </button>
                )}
                <button type="button" onClick={() => setSettingsOpen(false)} className="px-4 py-2 rounded-xl bg-[var(--accent)] text-slate-950 font-semibold text-xs">
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LIVE FLOATING OS PILOT KILL-SWITCH BANNER */}
      {pilotRunning && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-sky-400 text-slate-950 shadow-2xl border border-sky-200">
          <MousePointerClick className="w-4 h-4 animate-bounce shrink-0" />
          <span className="text-xs font-semibold max-w-[300px] truncate">
            {pilotStepNote || "DOOM Pilot active..."}
          </span>
          <button
            type="button"
            onClick={() => {
              pilotAbortRef.current = true;
              setPilotRunning(false);
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-950 text-sky-300 text-[11px] font-bold hover:bg-slate-900"
          >
            STOP (ESC)
          </button>
        </div>
      )}

      {/* RISKY ACTION CONFIRMATION MODAL FOR PILOT */}
      {pendingPilotConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="w-full max-w-sm rounded-2xl border border-sky-400/50 bg-[var(--bg-glass-strong)] p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-semibold text-[var(--accent)]">Confirm Pilot Action</h3>
            <p className="text-xs text-[var(--text-main)] leading-relaxed">{pendingPilotConfirm.prompt}</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => pendingPilotConfirm.resolve(false)} className="px-3.5 py-1.5 rounded-xl text-xs bg-white/10">
                Cancel &amp; Stop
              </button>
              <button type="button" onClick={() => pendingPilotConfirm.resolve(true)} className="px-4 py-1.5 rounded-xl text-xs bg-[var(--accent)] text-slate-950 font-semibold">
                Approve Step
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REPORT AI CONTENT MODAL */}
      {reportTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65" onClick={() => setReportTargetId(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-semibold">Report Output</h3>
            <select value={reportReason} onChange={(e) => setReportReason(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs">
              <option>Inaccurate or hallucinated answer</option>
              <option>Harmful or unsafe content</option>
              <option>Broken or malicious code output</option>
              <option>Privacy concern</option>
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReportTargetId(null)} className="px-3 py-1.5 rounded-lg text-xs bg-white/5">Cancel</button>
              <button type="button" onClick={submitReport} className="px-3.5 py-1.5 rounded-lg text-xs bg-[var(--accent)] text-slate-950 font-semibold">
                {reportSent ? "Reported!" : "Submit Report"}
              </button>
            </div>
          </div>
        </div>
      )}
      {toolsOpen && (
        <ToolsPanel
          onClose={() => setToolsOpen(false)}
          input={input}
          onInsert={setInput}
          countToday={async () => {
            if (!supabase || !user) return null;
            const since = new Date();
            since.setHours(0, 0, 0, 0);
            const { count, error } = await supabase
              .from("messages")
              .select("id", { count: "exact", head: true })
              .eq("role", "user")
              .gte("created_at", since.toISOString());
            return error ? null : count;
          }}
          onDownloadChat={() => downloadChatPage(messages)}
          onAttach={(name, text) =>
            setAttachments((prev) => [
              ...prev.filter((a) => a.name !== name),
              { id: `att_${Date.now()}_${Math.random()}`, name, kind: "text", size: text.length, textContent: text },
            ])
          }
        />
      )}
    </div>
  );
}
