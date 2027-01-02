"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  CalendarDays,
  Menu,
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
  Ghost,
  GitBranch,
  Globe,
  Layers,
  Mic,
  MicOff,
  MousePointerClick,
  Paperclip,
  Plus,
  RefreshCw,
  ShieldCheck,
  Square,
  Volume2,
  X,
  Wand2,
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
import { agendaFor, asksForBrief, briefReply, type DayEvent } from "@/lib/brief";
import { calendarConnected, forgetGoogle, todaysEvents } from "@/lib/google";
import { fullLabel, reminderRequest, whenLabel } from "@/lib/orbit";
import { ODD_REPEAT, splitTimes } from "@/lib/repeat";
import { forgetPhone } from "@/lib/phoneLink";
import { forgetExams, useExams } from "@/lib/useExams";
import { forgetDevice } from "@/lib/push";
import { forgetOrbit, useOrbit } from "@/lib/useOrbit";
import { extractTextFromPdfFile, resizeImageToDataUrl } from "@/lib/pdfExtract";
import { extractArtifactFromContent } from "@/lib/artifactParser";
import { OFFICE_EXT, extractOfficeText } from "@/lib/officeExtract";
import { downloadChatPage, downloadDocx, downloadPptx, downloadXlsx, printAsPdf } from "@/lib/exportReply";
import ExamPanel from "./ExamPanel";
import ModelPicker from "./ModelPicker";
import PlanPanel from "./PlanPanel";
import JoinPlan from "./JoinPlan";
import { APP_NAMES, askedApp, fromApp, keepOut, type AppState, type AppText } from "@/lib/apps";
import { firstPlanWith, type PlanState } from "@/lib/plans";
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
  detectNativePlatform,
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
  PersistedAttachment,
} from "@/lib/types";
import DoomLogo from "./DoomLogo";
import RichMessageBody from "./RichMessageBody";
import ArtifactPreview from "./ArtifactPreview";
import JarvisVoiceOverlay from "./JarvisVoiceOverlay";
import NavTabs from "./NavTabs";
import Sidebar from "./Sidebar";
import HomeHero, { type Starter } from "./HomeHero";
import StudioStart from "./StudioStart";
import JobsPanel from "./JobsPanel";
import { isPhotoEdit, onlyPhotos, readyPhotos } from "@/lib/photoEdit";
import { asks, pickFiles } from "@/lib/projectFiles";
import VerifyIntro from "./VerifyIntro";
import SpatialCanvas from "./SpatialCanvas";
import PilotWorkspace from "./PilotWorkspace";
import OrbitalCoreBackdrop from "./OrbitalCoreBackdrop";
import SettingsModal from "@/components/SettingsModal";
import AuthScreen from "@/components/AuthScreen";

const SEARCH_LABEL = { auto: "Web", always: "Web always", research: "Research", off: "Web off" } as const;

function toSovereignEngineLabel(raw?: string): string {
  if (!raw) return "Leander Apex";
  const low = raw.toLowerCase();
  if (low.includes("voice") || low.includes("live")) return "Leander Voice";
  if (low.includes("pilot")) return "Leander Pilot";
  if (low.includes("verify")) return "Leander Verify";
  if (
    low.includes("flux") ||
    low.includes("pollinations") ||
    low.includes("fal") ||
    low.includes("studio") ||
    low.includes("video")
  ) {
    return "Leander Studio";
  }
  if (/\b(spark|beam|lumen|prism|halo|zenith)\b/.test(low)) return raw;
  if (low.includes("pro") || low.includes("reasoner")) return "Leander Pro";
  if (low.includes("vision")) return "Leander Vision";
  if (low.includes("flash") || low.includes("lpu") || low.includes("fast")) return "Leander Flash";
  if (low.includes("leander")) return raw;
  return "Leander Apex";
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
  // Read from the build settings, not the client, so server and browser render the same first screen.
  const [authLoading, setAuthLoading] = useState(
    Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
        (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
    )
  );
  const [user, setUser] = useState<User | null>(null);
  const orbit = useOrbit(supabase, user?.id ?? null);
  const addToOrbit = orbit.add;
  const exams = useExams(supabase, user?.id ?? null);
  const [planState, setPlanState] = useState<PlanState | null>(null);
  // Shown when any plan has it, so people can find it. The server decides who may use it.
  const canEditPhotos = Boolean(planState && firstPlanWith(planState, "image"));
  const [plansOpen, setPlansOpen] = useState(false);
  /** Notion and Slack: the ones on offer, and whether they are connected on this device. */
  const [apps, setApps] = useState<AppState[]>([]);
  const [jobsOpen, setJobsOpen] = useState(false);
  const closePlans = useCallback(() => setPlansOpen(false), []);
  /** Undefined is closed; null opens the list. */
  const [examOpen, setExamOpen] = useState<string | null | undefined>(undefined);
  const orbitItems = orbit.items;
  const orbitRingNote = orbit.ringNote;
  /** Today's calendar, only after it was added on this page. Never saved. */
  const [calendar, setCalendar] = useState<DayEvent[] | null>(null);
  const loadCalendar = useCallback(async () => setCalendar(calendarConnected() ? await todaysEvents() : null), []);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [botPass, setBotPass] = useState("");
  const [authTries, setAuthTries] = useState(0);
  const [authError, setAuthError] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Pure Cobalt Morphing OS Mode & Visual History Filmstrip
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [mode, setMode] = useState<WorkspaceMode>("home");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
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
  const [editPhoto, setEditPhoto] = useState(false);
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
  const [moreActionsId, setMoreActionsId] = useState<string | null>(null);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("Inaccurate or hallucinated answer");
  const [reportSent, setReportSent] = useState(false);

  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [pinnedNoticeId, setPinnedNoticeId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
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

  // Auto-learning: every few typed or spoken messages, Leander updates how you talk and what it knows.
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
    setSidebarCollapsed(localStorage.getItem("doom_sidebar") === "closed");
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
        const box = document.getElementById("doom-chat-search");
        if (box?.offsetParent) box.focus();
        else if (window.innerWidth >= 768) {
          setSidebarCollapsed(false);
          window.setTimeout(() => document.getElementById("doom-chat-search")?.focus(), 60);
        } else setHistoryOpen((o) => !o);
      } else if (e.key === "Escape") {
        if (pilotRunning) {
          pilotAbortRef.current = true;
          setPilotRunning(false);
          setPilotStepNote("Pilot stopped immediately by Escape.");
        } else if (historyOpen) {
          setHistoryOpen(false);
        } else {
          setToolsOpen(false);
          setSettingsOpen(false);
          setReportTargetId(null);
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

  // Hands-free "Hey Leander" wake word (active in foreground OR hidden background tab)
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
        if (/\b(?:hey|okay|ok|wake up) (?:leander|leandre|leanda|liander|lee ander|doom)\b/.test(heard)) {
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
    if (!user) return;
    getAuthHeaders()
      .then((headers) => fetch("/api/health", { headers }))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setHealth(d as CloudHealth);
      })
      .catch(() => {});
  }, [user, getAuthHeaders]);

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
    let left = false;

    supabase
      .from("messages")
      .select("*")
      .eq("thread_id", activeThreadId)
      .order("created_at", { ascending: true })
      .then(({ data }) => {
        if (!data || left) return;
        const loaded = data as ChatMessage[];
        // A brand-new chat can be loaded before its first messages are saved: what is on screen wins.
        setMessages((prev) => {
          const here = new Map(prev.filter((m) => m.thread_id === activeThreadId).map((m) => [m.id, m]));
          const merged = loaded.map((m) => here.get(m.id) ?? m);
          const saved = new Set(loaded.map((m) => m.id));
          return [...merged, ...[...here.values()].filter((m) => !saved.has(m.id))];
        });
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
    return () => {
      left = true;
    };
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
    // Home starts at the top, even when it is taller than a small screen.
    if (messages.length === 0) return;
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
          ({ ...a, textContent: keepOut(a.name) ? undefined : a.textContent?.slice(0, 40000) })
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
    const options = botPass ? { captchaToken: botPass } : undefined;
    try {
      const res =
        authMode === "signin"
          ? await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword, options })
          : await supabase.auth.signUp({ email: authEmail, password: authPassword, options });

      if (res.error) setAuthError(res.error.message);
      else if (authMode === "signup" && !res.data.session) {
        setAuthError("Account created! Check your email to confirm and sign in.");
      }
    } finally {
      setAuthSubmitting(false);
      // A pass works once.
      setBotPass("");
      setAuthTries((n) => n + 1);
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

  const handleSignOut = async (accountDeleted = false) => {
    if (!supabase) return;
    const leaving = user?.id ?? null;
    await forgetDevice(supabase);
    await forgetPhone(supabase);
    forgetGoogle();
    setApps([]);
    void fetch("/api/apps", { method: "DELETE" }).catch(() => {});
    setCalendar(null);
    await supabase.auth.signOut();
    forgetOrbit(leaving, accountDeleted);
    forgetExams(leaving, accountDeleted);
    setExamOpen(undefined);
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
          : (await file.text()).slice(0, 400000);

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

  const toggleSidebar = () => {
    localStorage.setItem("doom_sidebar", sidebarCollapsed ? "open" : "closed");
    setSidebarCollapsed((c) => !c);
  };

  const commitRenameThread = async (id: string, title: string) => {
    const clean = title.trim();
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
          const msg = `This needs the Leander app for Windows or Android. A browser cannot do "${clean}" on your device.`;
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
          "Cursor and screen control only works in the installed Leander app for Windows or Android, not in a browser tab.";
        appendLog(msg);
        return msg;
      }

      if (nativeStatus.platform === "android" && !nativeStatus.permissions.accessibilityPilot) {
        const msg = "Please turn on Leander Screen Pilot in Android Accessibility Settings first.";
        appendLog(msg);
        await nativeOpenSettings("accessibility");
        return msg;
      }

      pilotAbortRef.current = false;
      setPilotRunning(true);
      setPilotStepNote("Starting Leander Pilot...");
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
      if (engineLabel !== "Leander Pilot") void learnFromMessage(userText);
    },
    [activeProjectId, activeThreadId, incognito, learnFromMessage, persistMessage, supabase, user]
  );

  /** Answers "remind me to ..." and "brief me" without an AI call. Returns null for any other message. */
  const answerReminder = useCallback(
    (text: string): string | null => {
      if (asksForBrief(text)) return incognito ? "You're off the record, so I left your reminders closed. Leave incognito and ask me again." : briefReply(orbitItems, Date.now(), calendar);
      if (ODD_REPEAT.test(text) && /^\W*(?:(?:hey\s+)?leander\W+)?(?:please\s+)?remind me\b/i.test(text)) return "I can repeat a reminder by day, weekday, month or year, but not like that yet, so I saved nothing. You could ask for a few fixed times instead, such as \"every day at 9am, 1pm and 5pm\".";
      const all = splitTimes(text).map((t) => reminderRequest(t));
      const ask = all[0];
      if (!ask) return null;
      if (incognito) return "You're off the record, so I didn't save that. Leave incognito and ask me again.";
      if (!all.every((a) => !a || addToOrbit(a.title, a.due, null, a.repeat))) return "Your orbit is full. Finish something on Home first, then ask me again.";
      return ask.due
        ? `Done. **${ask.title}** is in your orbit: ${fullLabel({ due: ask.due.toISOString(), repeat: ask.repeat }, Date.now())}${all.slice(1).map((a) => (a?.due ? `, and ${whenLabel(a.due.toISOString(), Date.now())}` : "")).join("")}. ${orbitRingNote}`
        : `Done. **${ask.title}** is in your orbit with no time set. Drag it closer on Home to set one.`;
    },
    [addToOrbit, calendar, incognito, orbitItems, orbitRingNote]
  );

  const runFastVoiceTurn = useCallback(
    async (spokenText: string, voiceLanguageRule = ""): Promise<string> => {
      const clean = spokenText.trim();
      if (!clean) return "";

      // Follow spoken OS commands directly from Voice mode!
      const instant = matchInstantOsCommand(clean);
      if (instant.matched && instant.target && nativeStatus.platform !== "web") {
        const reply = await executePilotCommand(clean);
        await commitVoiceTurn(clean, reply, "Leander Pilot");
        return reply;
      }

      const reminder = answerReminder(clean);
      if (reminder) {
        await commitVoiceTurn(clean, reminder, "Leander Voice");
        return reminder.replace(/\*\*|^- /gm, "");
      }

      // If user explicitly says "pilot ..." or "click ..." on native OS, hand to Pilot!
      if (
        nativeStatus.platform !== "web" &&
        /^(?:pilot|click|tap|scroll|type)\b/i.test(clean)
      ) {
        const reply = await executePilotCommand(clean);
        await commitVoiceTurn(clean, reply, "Leander Pilot");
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
          route: "spark",
          style: "concise",
          searchMode: "auto",
          fastVoice: true,
          voiceLanguageRule,
          systemPrompt: activeProject?.system_prompt || "",
          files: pickFiles(activeProjFiles, asks(wireMessages)),
          memories: incognito ? [] : memoriesForChat(memories),
          agenda: incognito ? [] : agendaFor(clean, orbitItems, Date.now(), calendar),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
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
      await commitVoiceTurn(clean, finalReply, "Leander Voice");
      return finalReply;
    },
    [
      activeProjectId,
      answerReminder,
      calendar,
      commitVoiceTurn,
      replicaVoice,
      customInstructions,
      incognito,
      executePilotCommand,
      getAuthHeaders,
      memories,
      messages,
      nativeStatus.platform,
      orbitItems,
      projectFiles,
      projects,
    ]
  );

  // MAIN CHAT / STUDIO / MEDIA SEND ENGINE
  const sendMessage = async (
    overridePrompt?: string,
    baseHistory?: ChatMessage[],
    forceForge = false,
    keepAttachments: PersistedAttachment[] = [],
    editAgain = false
  ): Promise<string> => {
    const rawPrompt = (overridePrompt !== undefined ? overridePrompt : input).trim();
    if ((!rawPrompt && attachments.length === 0) || sending) return "";
    const typed = overridePrompt === undefined;
    const editing = canEditPhotos && !forceForge && mode !== "studio" && onlyPhotos(typed ? attachments : keepAttachments) && ((typed && editPhoto) || editAgain || isPhotoEdit(rawPrompt));
    if (editing && !rawPrompt) {
      setErrorBanner("Say what to change in the photo.");
      return "";
    }

    setErrorBanner("");
    userScrolledUpRef.current = false;
    if (mode !== "home" && mode !== "studio") setMode("home");

    const currentAttachments: PersistedAttachment[] = overridePrompt === undefined ? [...attachments] : keepAttachments;
    if (overridePrompt === undefined) {
      setInput("");
      setAttachments([]);
      setEditPhoto(false);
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
        // Kept so later questions, and Regenerate, can still see the file.
        textContent: a.textContent?.slice(0, 90000),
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
        engine: "Leander Pilot",
        model: "Leander Pilot",
      };
      setMessages((prev) => prev.map((m) => (m.id === assistantId ? doneMsg : m)));
      persistMessage(doneMsg);
      setSending(false);
      setStatusLabel("");
      return reply;
    }

    const reminder = currentAttachments.length === 0 ? answerReminder(rawPrompt) : null;
    if (reminder) {
      const doneMsg: ChatMessage = { ...placeholder, content: reminder, engine: "Leander Orbit", model: "Leander Orbit" };
      setMessages((prev) => prev.map((m) => (m.id === assistantId ? doneMsg : m)));
      persistMessage(doneMsg);
      setSending(false);
      setStatusLabel("");
      return reminder;
    }

    if (editing) {
      setStatusLabel("Changing your photo...");
      try {
        const res = await fetch("/api/image", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders },
          body: JSON.stringify({ prompt: rawPrompt, ...(await readyPhotos(currentAttachments.map((a) => a.dataUrl!))) }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not change the photo. Please try again.");
        const doneMsg: ChatMessage = { ...placeholder, content: "Here is the changed photo.", image_url: data.imageUrl, engine: "Leander Studio", model: "Leander Studio" };
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? doneMsg : m)));
        persistMessage(doneMsg);
        return doneMsg.content;
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : "Could not change the photo. Please try again.");
        setLastFailedPrompt(rawPrompt);
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        return "";
      } finally {
        setSending(false);
        setStatusLabel("");
      }
    }

    // Natural Image / Video Generation
    const mediaIntent = extractMediaIntent(rawPrompt);
    if (mediaIntent.kind === "image" && currentAttachments.length === 0) {
      setStatusLabel("Creating visual in Leander Studio...");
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
          engine: "Leander Studio",
          model: "Leander Studio",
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
      setStatusLabel("Rendering video in Leander Studio...");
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
          engine: "Leander Studio",
          model: "Leander Studio",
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

    // "What does my Notion say about ...": look there first. A repeat of the question keeps what was read before.
    const app = isForge ? null : askedApp(rawPrompt);
    if (app && apps.some((a) => a.id === app && a.connected) && !currentAttachments.some((a) => fromApp(a.name) && a.textContent)) {
      setStatusLabel(`Looking in ${APP_NAMES[app]}...`);
      let files: AppText[];
      try {
        const res = await fetch("/api/apps", { method: "POST", signal: ctrl.signal, headers: { "Content-Type": "application/json", ...authHeaders }, body: JSON.stringify({ app, do: "ask", text: rawPrompt }) });
        const data = await res.json().catch(() => ({}));
        if (data.ended) void loadApps();
        files = res.ok ? data.files : [{ name: `${APP_NAMES[app]}: could not look`, text: `Leander could not look in ${APP_NAMES[app]}. Tell the user this reason: ${data.error || "it did not answer."}` }];
      } catch {
        files = [{ name: `${APP_NAMES[app]}: could not look`, text: `Leander could not look in ${APP_NAMES[app]}. Say so, and do not guess what is in it.` }];
      }
      userMsg.attachments = [...(userMsg.attachments || []).filter((a) => !fromApp(a.name)), ...files.map((f) => ({ name: f.name, kind: "text" as const, textContent: f.text }))];
      setMessages((prev) => prev.map((m) => (m.id === userMsg.id ? { ...userMsg } : m)));
      persistMessage(userMsg);
      if (!ctrl.signal.aborted) setStatusLabel("Thinking...");
    }

    let accText = "";
    let accReasoning = "";
    let metaEngine = "Leander Apex";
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
      const wireMessages = [...historyBefore, userMsg].map((m) => ({ role: m.role, content: m.content, attachments: m.attachments }));

      setStatusLabel(isForge ? "Building in Leander Studio..." : "Thinking...");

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
          files: pickFiles(activeProjFiles, asks(wireMessages)),
          memories: incognito ? [] : memoriesForChat(memories),
          agenda: incognito ? [] : agendaFor(rawPrompt, orbitItems, Date.now(), calendar),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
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
              setStatusLabel("Found web sources · Writing...");
              scheduleFlush();
            } else if (parsed.type === "status" && parsed.text) {
              setStatusLabel(String(parsed.text));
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

  const userId = user?.id;
  const loadApps = useCallback(async () => {
    const res = await fetch("/api/apps", { headers: await getAuthHeaders() }).catch(() => null);
    const data = res?.ok ? await res.json().catch(() => null) : null;
    if (Array.isArray(data?.apps)) setApps(data.apps);
  }, [getAuthHeaders]);
  const plansRunning = Boolean(planState);
  // The apps' own sign-in pages do not work inside the phone and Windows apps.
  useEffect(() => {
    if (userId && plansRunning && detectNativePlatform() === "web") void loadApps();
  }, [userId, plansRunning, loadApps]);

  // What is left today: on opening, and after each reply.
  const [planTick, setPlanTick] = useState(0);
  useEffect(() => {
    if (!userId) return setPlanState(null);
    if (sending) return;
    let current = true;
    void (async () => {
      const res = await fetch("/api/plan", { headers: await getAuthHeaders() }).catch(() => null);
      const data = res?.ok ? await res.json().catch(() => null) : null;
      if (current && data) setPlanState(data.state ?? null);
    })();
    return () => { current = false; };
  }, [userId, sending, planTick, getAuthHeaders]);

  /** Puts a picture from the chat back in the box, ready to be changed. */
  const changePicture = async (url: string) => {
    try {
      const blob = await (await fetch(url)).blob();
      await ingestFiles([new File([blob], "picture.jpg", { type: blob.type || "image/jpeg" })]);
      setEditPhoto(true);
      textareaRef.current?.focus();
    } catch {
      setErrorBanner("Could not open this picture here. Save it, then add it with the + button.");
    }
  };

  // A tap on "Your job is done" opens that job.
  const [jobToOpen, setJobToOpen] = useState<string | null>(null);
  const jobOpened = useCallback(() => setJobToOpen(null), []);
  useEffect(() => {
    const open = (id: unknown) => {
      if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return;
      setJobToOpen(id);
      setJobsOpen(true);
      setMode("studio");
    };
    const q = new URLSearchParams(window.location.search).get("job");
    if (q) {
      window.history.replaceState(null, "", window.location.pathname);
      open(q);
    }
    const heard = (e: MessageEvent) => open(e.data?.openJob);
    navigator.serviceWorker?.addEventListener?.("message", heard);
    return () => navigator.serviceWorker?.removeEventListener?.("message", heard);
  }, []);

  const closeExam = useCallback(() => setExamOpen(undefined), []);

  const handleRegenerate = () => {
    if (sending || messages.length === 0) return;
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === "user");
    if (lastUserIdx === -1) return;
    const realIdx = messages.length - 1 - lastUserIdx;
    sendMessage(messages[realIdx].content, messages.slice(0, realIdx), false, messages[realIdx].attachments, Boolean(messages[realIdx + 1]?.image_url));
  };

  const handleCommitEdit = (msgId: string) => {
    const idx = messages.findIndex((m) => m.id === msgId);
    if (idx === -1) return;
    const clean = editingText.trim();
    setEditingMsgId(null);
    if (!clean) return;
    sendMessage(clean, messages.slice(0, idx), false, messages[idx].attachments, Boolean(messages[idx + 1]?.image_url));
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
      <AuthScreen
          theme={theme}
          handleGoogleSignIn={handleGoogleSignIn}
          handleAuthSubmit={handleAuthSubmit}
          authEmail={authEmail}
          setAuthEmail={setAuthEmail}
          authPassword={authPassword}
          botPass={botPass}
          setBotPass={setBotPass}
          tries={authTries}
          setAuthPassword={setAuthPassword}
          authError={authError}
          authSubmitting={authSubmitting}
          authMode={authMode}
          setAuthMode={setAuthMode}
          setAuthError={setAuthError}
        />
    );
  }

  const starters: Starter[] = [
    { label: "Plan my study and work week", Icon: CalendarDays, run: () => sendMessage("Plan my study and work week") },
    { label: "Summarize a file", Icon: FileText, run: () => fileInputRef.current?.click() },
    { label: "Check if something is true", Icon: ShieldCheck, run: () => setMode("verify") },
    { label: "Build a website or app", Icon: Layers, run: () => setMode("studio") },
  ];

  const sidebarProps = {
    theme,
    busy: sending || verifying || pilotRunning,
    mode,
    counts: { canvas: activeCanvasNodes.length, studio: artifacts.length },
    onMode: setMode,
    threads: filteredThreads,
    activeThreadId,
    search: historySearch,
    onSearch: setHistorySearch,
    onOpenThread: (id: string) => {
      // Reopening the chat on screen must not stop a reply that is still being written.
      if (id !== activeThreadId) {
        abortRef.current?.abort();
        incognitoRef.current = false;
        setIncognito(false);
        setActiveThreadId(id);
      }
      if (mode !== "canvas") setMode("home");
      setHistoryOpen(false);
    },
    onNewChat: () => startNewChat(activeProjectId),
    onPin: toggleStarThread,
    onRename: commitRenameThread,
    onDelete: deleteThread,
    onVoice: () => setJarvisOpen(true),
    onTools: () => {
      setHistoryOpen(false);
      setToolsOpen(true);
    },
    onSettings: () => {
      setHistoryOpen(false);
      setSettingsTab("core");
      setSettingsOpen(true);
    },
    onToggleTheme: () => setTheme((t) => (t === "dark" ? "light" : "dark")),
  };

  // 3. Main app
  return (
    <div
      className="h-dvh-safe relative flex overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-main)]"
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
          <p className="text-lg font-display font-semibold">Drop PDFs, screenshots, or code into {BRAND.name}</p>
        </div>
      )}

      <Sidebar {...sidebarProps} collapsed={sidebarCollapsed} onToggleCollapsed={toggleSidebar} />

      <main className="relative flex-1 min-w-0 flex flex-col">
      {/* Phone top bar */}
      <header className="md:hidden relative z-30 shrink-0 flex items-center gap-1 px-2 pt-[max(0.4rem,env(safe-area-inset-top))] pb-1.5">
        <button type="button" onClick={() => setHistoryOpen(true)} title="Your chats" className="doom-btn w-10 h-10 inline-flex items-center justify-center rounded-[10px]">
          <Menu className="w-5 h-5" />
        </button>
        <button type="button" onClick={() => startNewChat(activeProjectId)} title="New chat" className="doom-btn h-10 px-1 rounded-[10px] font-display text-lg font-bold">
          {BRAND.name}
        </button>
        <button type="button" onClick={() => setJarvisOpen(true)} className="doom-btn ml-auto h-9 px-3 inline-flex items-center gap-2 rounded-[10px] border border-[var(--border-strong)] text-sm font-medium">
          <AudioLines className="w-4 h-4 text-[var(--accent)]" /> Voice
        </button>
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
            <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto px-4 sm:px-8 py-3 sm:py-5">
              {messages.length === 0 ? (
                <HomeHero
                  theme={theme}
                  incognito={incognito}
                  starters={starters}
                  orbit={orbit}
                  exams={exams}
                  onExam={setExamOpen}
                  calendar={calendar}
                  onCalendar={loadCalendar}
                  threads={threads}
                  onOpenThread={sidebarProps.onOpenThread}
                  onAsk={(prompt) => void sendMessage(prompt)}
                  onUnpin={toggleStarThread}
                />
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
                            <DoomLogo size={28} bare thinking={isLastAssistant && sending} theme={theme} />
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
                                <button type="button" onClick={() => setEditingMsgId(null)} className="px-2.5 py-1 text-xs rounded-lg bg-[var(--accent-soft)]">Cancel</button>
                                <button type="button" onClick={() => handleCommitEdit(msg.id)} className="px-3 py-1 text-xs rounded-lg bg-[var(--accent-fill)] text-[var(--on-accent)] font-semibold">Resend</button>
                              </div>
                            </div>
                          ) : isUser ? (
                            <div className="group relative">
                              <p className="text-base leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                              <div className="mt-1 md:mt-0 md:absolute md:right-0 md:top-full md:pt-3 flex justify-end md:opacity-0 md:group-hover:opacity-100 focus-within:opacity-100 transition">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsgId(msg.id);
                                    setEditingText(msg.content);
                                  }}
                                  className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--accent)]"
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
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-[var(--accent-soft)] hover:brightness-110 text-[var(--accent)] border border-[var(--border-strong)] max-w-[230px]"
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
                                  <img src={msg.image_url} alt="Leander Studio visual" className="max-w-full max-h-[460px] object-contain" />
                                  {canEditPhotos && (
                                    <button type="button" onClick={() => void changePicture(msg.image_url!)} className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/75 hover:bg-black text-white text-xs font-medium">
                                      <Wand2 className="w-3.5 h-3.5" /> Change
                                    </button>
                                  )}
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
                                    <div className="text-xs text-[var(--accent)]">
                                      Open live {msg.forge_artifact.type.toUpperCase()} preview in Studio
                                    </div>
                                  </div>
                                </button>
                              )}

                              {!(isLastAssistant && sending) && msg.content && (
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 pt-1 text-xs text-[var(--text-muted)]">
                                  <span className="font-medium">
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
                                      {pinnedNoticeId === msg.id ? "Pinned to Canvas!" : "Pin to Canvas"}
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
                                  {isLastAssistant && (
                                    <button type="button" onClick={handleRegenerate} className="inline-flex items-center gap-1 hover:text-[var(--text-main)]">
                                      <RefreshCw className="w-3.5 h-3.5" /> Regenerate
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    aria-expanded={moreActionsId === msg.id}
                                    onClick={() => setMoreActionsId((id) => (id === msg.id ? null : msg.id))}
                                    className="inline-flex items-center gap-1 hover:text-[var(--text-main)]"
                                  >
                                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${moreActionsId === msg.id ? "rotate-180" : ""}`} />
                                    {moreActionsId === msg.id ? "Less" : "More"}
                                  </button>
                                  {moreActionsId === msg.id && (
                                    <div className="basis-full flex flex-wrap items-center gap-x-3 gap-y-2.5 px-3 py-2 rounded-xl border border-[var(--border-glass)] bg-[var(--bg-glass)]">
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
                                      <button
                                        type="button"
                                        onClick={() => setReportTargetId(msg.id)}
                                        className="inline-flex items-center gap-1 hover:text-amber-400"
                                      >
                                        <Flag className="w-3 h-3" /> Report
                                      </button>
                                    </div>
                                  )}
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
            <div className="px-3 sm:px-8 pt-1 pb-2 md:pb-5 shrink-0">
              <div className={`${messages.length === 0 ? "max-w-5xl" : "max-w-3xl"} mx-auto rounded-[20px] border bg-[var(--bg-glass)] focus-within:border-[var(--accent)] transition-colors ${incognito ? "border-dashed border-[var(--accent)]" : "border-[var(--border-strong)]"}`}>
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
                    {canEditPhotos && onlyPhotos(attachments) && (
                      <button type="button" aria-pressed={editPhoto} onClick={() => setEditPhoto((v) => !v)} className={`doom-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium ${editPhoto ? "border-transparent bg-[var(--accent-fill)] text-[var(--on-accent)]" : "border-[var(--border-strong)] hover:bg-[var(--accent-soft)]"}`}>
                        <Wand2 className="w-3.5 h-3.5" /> Change this photo
                      </button>
                    )}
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
                  placeholder={editPhoto && attachments.length ? "What should change?" : incognito ? "Ask in incognito" : `Ask ${BRAND.name} anything`}
                  className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-base text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:outline-none max-h-[180px]"
                />

                <div className="px-3 pb-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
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
                      className="doom-btn p-2 rounded-xl hover:bg-[var(--accent-soft)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>

                    <ModelPicker value={modelRoute} onChange={setModelRoute} plan={planState} onPlans={() => setPlansOpen(true)} />

                    <button
                      type="button"
                      onClick={() =>
                        setSearchMode((m) => (m === "auto" ? "always" : m === "always" ? "research" : m === "research" ? "off" : "auto"))
                      }
                      title="Web search: auto, always, research or off"
                      className={`doom-btn inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-xl text-xs whitespace-nowrap border ${
                        searchMode === "off"
                          ? "border-transparent text-[var(--text-muted)] hover:bg-[var(--accent-soft)]"
                          : "border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      }`}
                    >
                      <Globe className="hidden sm:block w-3.5 h-3.5" />
                      <span className="sm:hidden">{SEARCH_LABEL[searchMode]}</span>
                      <span className="hidden sm:inline">Web: {searchMode}</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleIncognito}
                      title="Incognito: chat is not saved and memory is not used. Starts a new chat."
                      aria-pressed={incognito}
                      className={`doom-btn inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-xl text-xs border ${
                        incognito
                          ? "border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-transparent text-[var(--text-muted)] hover:bg-[var(--accent-soft)]"
                      }`}
                    >
                      <Ghost className="hidden sm:block w-3.5 h-3.5" />
                      <span>Incognito</span>
                    </button>

                    <select
                      value={writingStyle}
                      onChange={(e) => setWritingStyle(e.target.value as WritingStyle)}
                      aria-label="Writing style"
                      className="hidden sm:block text-xs rounded-xl px-2 py-1 bg-transparent border border-[var(--border-glass)] text-[var(--text-muted)] focus:outline-none"
                    >
                      <option value="default" className="bg-[var(--bg-panel)]">Normal style</option>
                      <option value="concise" className="bg-[var(--bg-panel)]">Concise</option>
                      <option value="explanatory" className="bg-[var(--bg-panel)]">Explanatory</option>
                      <option value="formal" className="bg-[var(--bg-panel)]">Formal</option>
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
                          : "hover:bg-[var(--accent-soft)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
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
                    ) : (
                      <button
                        type="button"
                        onClick={() => sendMessage()}
                        disabled={!input.trim() && attachments.length === 0}
                        className="doom-btn p-2 rounded-xl bg-[var(--accent-fill)] hover:brightness-110 text-[var(--on-accent)] disabled:opacity-40"
                        title="Send"
                      >
                        <ArrowUp className="w-4 h-4 stroke-[2.5]" />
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
            <div className="max-w-3xl mx-auto space-y-8 py-2 md:py-10">
              <div className="space-y-6">
                <div>
                  <h1 className="page-title">Is it true?</h1>
                  <p className="page-lead">Paste a claim, a statistic or a headline. Leander checks it against the live web.</p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runVerifyCouncil();
                  }}
                  className="flex items-center gap-2 field rounded-2xl p-2 pl-4"
                >
                  <input
                    value={verifyInput}
                    onChange={(e) => setVerifyInput(e.target.value)}
                    placeholder="Type or paste a claim"
                    aria-label="Claim to check"
                    className="flex-1 min-w-0 h-10 bg-transparent text-base focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={verifying || !verifyInput.trim()}
                    className="doom-btn h-10 px-5 rounded-xl bg-[var(--accent-fill)] text-[var(--on-accent)] font-semibold text-sm disabled:opacity-40 shrink-0"
                  >
                    {verifying ? "Checking..." : "Check it"}
                  </button>
                </form>

                {verifyError && <p className="text-xs text-red-400">{verifyError}</p>}
              </div>

              {!verifyReport && <VerifyIntro busy={verifying} onPick={setVerifyInput} />}

              {verifyReport && (
                <div className="space-y-4">
                  <section className="rounded-2xl bg-[var(--bg-glass)] p-5 sm:p-7">
                    <div className="flex items-baseline justify-between gap-4">
                      <h2 className="font-display text-xl font-semibold">Verdict</h2>
                      <span className="text-sm text-[var(--text-muted)]">{verifyReport.confidence}% confident</span>
                    </div>
                    <div className="mt-3 h-1.5 rounded-full bg-[var(--accent-soft)] overflow-hidden" aria-hidden="true">
                      <div className="h-full rounded-full bg-[var(--accent-fill)]" style={{ width: `${Math.max(0, Math.min(100, verifyReport.confidence))}%` }} />
                    </div>
                    <p className="mt-4 text-base leading-relaxed">{verifyReport.verdict}</p>
                  </section>
                  <div className="grid md:grid-cols-2 gap-x-10 gap-y-6 px-1 py-2">
                    <section>
                      <h3 className="text-sm font-semibold">What Leander thought first</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">{verifyReport.architect}</p>
                    </section>
                    <section>
                      <h3 className="text-sm font-semibold">What is doubtful</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">{verifyReport.skeptic}</p>
                    </section>
                  </div>

                  {verifyReport.sources.length > 0 && (
                    <div className="rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass)] p-4 space-y-2">
                      <div className="text-xs font-medium text-[var(--accent)]">
                        Web sources ({verifyReport.sources.length})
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
                            <p className="text-xs text-[var(--text-muted)] line-clamp-2 mt-0.5">{s.snippet}</p>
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
            {planState && firstPlanWith(planState, "job") && (
              <div role="tablist" aria-label="Studio" className="flex gap-1 px-4 sm:px-8 pt-2">
                {[["Build", false], ["Jobs", true]].map(([name, jobs]) => (
                  <button key={String(name)} type="button" role="tab" aria-selected={jobsOpen === jobs} onClick={() => setJobsOpen(Boolean(jobs))} className={`doom-btn h-9 rounded-[10px] px-3.5 text-sm font-medium ${jobsOpen === jobs ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--text-muted)] hover:text-[var(--text-main)]"}`}>{name}</button>
                ))}
              </div>
            )}
            {jobsOpen && planState && firstPlanWith(planState, "job") ? (
              <JobsPanel plan={planState} authHeaders={getAuthHeaders} onPlans={() => setPlansOpen(true)} start={jobToOpen} onStarted={jobOpened} alerts={orbit.newsClosed} askForAlerts={orbit.askToRing} />
            ) : activeArtifact ? (
              <ArtifactPreview
                artifact={activeArtifact}
                artifacts={artifacts}
                onSelectArtifact={setActiveArtifactId}
                onUpdateArtifactCode={handleUpdateArtifactCode}
                getAuthHeaders={getAuthHeaders}
              />
            ) : (
              <StudioStart busy={sending} onBuild={(prompt) => sendMessage(prompt, undefined, true)} />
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

      <NavTabs placement="bottom" mode={mode} onChange={setMode} counts={{}} />
      </main>

      {/* Phone: chats slide in from the left */}
      {historyOpen && (
        <div className="md:hidden fixed inset-0 z-40 bg-black/60" onClick={() => setHistoryOpen(false)}>
          <div className="h-full w-fit" onClick={(e) => e.stopPropagation()}>
            <Sidebar {...sidebarProps} sheet onClose={() => setHistoryOpen(false)} />
          </div>
        </div>
      )}

      {/* SUB-SECOND Leander VOICE OVERLAY */}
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
        <SettingsModal
          setSettingsOpen={setSettingsOpen}
          theme={theme}
          setSettingsTab={setSettingsTab}
          settingsTab={settingsTab}
          previewThinking={previewThinking}
          setPreviewThinking={setPreviewThinking}
          voiceLangCode={voiceLangCode}
          setVoiceLangCode={setVoiceLangCode}
          voiceGender={voiceGender}
          setVoiceGender={setVoiceGender}
          wakeWordOn={wakeWordOn}
          setWakeWordOn={setWakeWordOn}
          handleCreateProject={handleCreateProject}
          newProjName={newProjName}
          setNewProjName={setNewProjName}
          newProjDesc={newProjDesc}
          setNewProjDesc={setNewProjDesc}
          newProjPrompt={newProjPrompt}
          setNewProjPrompt={setNewProjPrompt}
          activeProjectId={activeProjectId}
          startNewChat={startNewChat}
          projects={projects}
          projectFiles={projectFiles}
          customInstructions={customInstructions}
          updateCustomInstructions={updateCustomInstructions}
          autoLearn={autoLearn}
          toggleAutoLearn={toggleAutoLearn}
          replicaVoice={replicaVoice}
          setReplicaVoice={setReplicaVoice}
          handleSaveReplicaVoice={handleSaveReplicaVoice}
          replicaSavedNotice={replicaSavedNotice}
          memories={memories}
          newMemoryText={newMemoryText}
          setNewMemoryText={setNewMemoryText}
          handleAddMemory={handleAddMemory}
          handleDeleteMemory={handleDeleteMemory}
          supabase={supabase}
          user={user}
          handleSignOut={handleSignOut}
          health={health}
          handleExportBackup={handleExportBackup}
        />
      )}

      {/* LIVE FLOATING OS PILOT KILL-SWITCH BANNER */}
      {pilotRunning && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#2b66ff] text-white shadow-2xl border border-sky-200">
          <MousePointerClick className="w-4 h-4 animate-bounce shrink-0" />
          <span className="text-xs font-semibold max-w-[300px] truncate">
            {pilotStepNote || "Leander Pilot active..."}
          </span>
          <button
            type="button"
            onClick={() => {
              pilotAbortRef.current = true;
              setPilotRunning(false);
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-950 text-[#8fb2ff] text-xs font-bold hover:bg-slate-900"
          >
            STOP (ESC)
          </button>
        </div>
      )}

      {/* RISKY ACTION CONFIRMATION MODAL FOR PILOT */}
      {pendingPilotConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="w-full max-w-sm rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-semibold text-[var(--accent)]">Confirm Pilot Action</h3>
            <p className="text-xs text-[var(--text-main)] leading-relaxed">{pendingPilotConfirm.prompt}</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => pendingPilotConfirm.resolve(false)} className="px-3.5 py-1.5 rounded-xl text-xs bg-[var(--accent-soft)]">
                Cancel &amp; Stop
              </button>
              <button type="button" onClick={() => pendingPilotConfirm.resolve(true)} className="px-4 py-1.5 rounded-xl text-xs bg-[var(--accent-fill)] text-[var(--on-accent)] font-semibold">
                Approve Step
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REPORT AI CONTENT MODAL */}
      {reportTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65" onClick={() => setReportTargetId(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-panel)] p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-semibold">Report Output</h3>
            <select value={reportReason} onChange={(e) => setReportReason(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs">
              <option>Inaccurate or hallucinated answer</option>
              <option>Harmful or unsafe content</option>
              <option>Broken or malicious code output</option>
              <option>Privacy concern</option>
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReportTargetId(null)} className="px-3 py-1.5 rounded-lg text-xs bg-[var(--accent-soft)]">Cancel</button>
              <button type="button" onClick={submitReport} className="px-3.5 py-1.5 rounded-lg text-xs bg-[var(--accent-fill)] text-[var(--on-accent)] font-semibold">
                {reportSent ? "Reported!" : "Submit Report"}
              </button>
            </div>
          </div>
        </div>
      )}
      {examOpen !== undefined && (
        <ExamPanel key={String(examOpen)} exams={exams} orbit={orbit} openId={examOpen} authHeaders={getAuthHeaders} onAsk={(p) => void sendMessage(p)} onClose={closeExam} />
      )}
      {plansOpen && planState && <PlanPanel plan={planState} supabase={supabase} onClose={closePlans} onChanged={() => setPlanTick((n) => n + 1)} />}
      {userId && supabase && <JoinPlan supabase={supabase} onJoined={() => setPlanTick((n) => n + 1)} />}
      {toolsOpen && (
        <ToolsPanel
          onClose={() => setToolsOpen(false)}
          input={input}
          onInsert={setInput}
          onRemind={orbit.add}
          ringNote={orbit.ringNote}
          onCalendar={loadCalendar}
          apps={apps}
          onApps={loadApps}
          authHeaders={getAuthHeaders}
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
