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
  Globe,
  Hammer,
  Image as ImageIcon,
  Laptop,
  Layers,
  LogOut,
  Menu,
  Mic,
  MicOff,
  Moon,
  MoreHorizontal,
  MousePointerClick,
  PanelLeftClose,
  PanelLeftOpen,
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
} from "lucide-react";
import { BRAND } from "@/lib/brand";
import { getSupabaseClient } from "@/lib/supabase";
import { extractMediaIntent } from "@/lib/intentRouter";
import { extractTextFromPdfFile, resizeImageToDataUrl } from "@/lib/pdfExtract";
import { extractArtifactFromContent } from "@/lib/artifactParser";
import {
  getNativeStatus,
  matchInstantOsCommand,
  nativeCaptureScreen,
  nativeMouseAction,
  nativeOpenApp,
  nativePressKey,
  nativeScroll,
  nativeSetAutostart,
  nativeSystemAction,
  nativeTypeText,
  openAndroidPilotSettings,
  subscribeNativeEvents,
  type NativeStatus,
} from "@/lib/nativeBridge";
import type {
  ArtifactItem,
  ChatAttachment,
  ChatMessage,
  ChatThread,
  CloudHealth,
  CoreAccent,
  MemoryItem,
  ModelRoute,
  ProjectFile,
  ProjectNode,
  SearchMode,
  ThemeMode,
  WebSource,
  WritingStyle,
} from "@/lib/types";
import DoomLogo from "./DoomLogo";
import RichMessageBody from "./RichMessageBody";
import ArtifactPreview from "./ArtifactPreview";
import JarvisVoiceOverlay from "./JarvisVoiceOverlay";

const PROMPT_VAULT = [
  {
    label: "Build 3D Interactive Site",
    prompt:
      "Build an interactive 3D WebGL showcase in Three.js with OrbitControls, glowing energy core, floating particles, dynamic lighting, and dark HUD controls.",
  },
  {
    label: "Create Studio Visual",
    prompt: "Generate an image of a futuristic obsidian and emerald glass citadel at twilight, 8k photorealistic",
  },
  {
    label: "Live Verified Briefing",
    prompt: "Search the live web for today's biggest technology and AI news and give me a crisp briefing with sources.",
  },
  {
    label: "Audit & Upgrade Code",
    prompt: "Audit the code I paste below for bugs, security flaws, and performance bottlenecks, then return the complete fixed version.",
  },
];

function groupThreadsByDate(list: ChatThread[]) {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86400000;
  const startWeek = startToday - 7 * 86400000;

  const pinned: ChatThread[] = [];
  const today: ChatThread[] = [];
  const yesterday: ChatThread[] = [];
  const week: ChatThread[] = [];
  const older: ChatThread[] = [];

  for (const t of list) {
    if (t.starred) {
      pinned.push(t);
      continue;
    }
    const ts = new Date(t.updated_at || t.created_at).getTime();
    if (ts >= startToday) today.push(t);
    else if (ts >= startYesterday) yesterday.push(t);
    else if (ts >= startWeek) week.push(t);
    else older.push(t);
  }

  return [
    { label: "Pinned", items: pinned },
    { label: "Today", items: today },
    { label: "Yesterday", items: yesterday },
    { label: "Previous 7 Days", items: week },
    { label: "Older", items: older },
  ].filter((g) => g.items.length > 0);
}

/**
 * Normalizes any legacy stored engine labels so third-party provider names
 * never leak into DOOM's interface even for older messages in Supabase.
 */
function toSovereignEngineLabel(raw?: string): string {
  if (!raw) return "DOOM Apex";
  const low = raw.toLowerCase();
  if (low.includes("voice") || low.includes("live")) return "DOOM Voice";
  if (low.includes("pilot")) return "DOOM Pilot";
  if (low.includes("flux") || low.includes("pollinations") || low.includes("fal") || low.includes("studio") || low.includes("video")) {
    return "DOOM Studio";
  }
  if (low.includes("pro") || low.includes("reasoner")) return "DOOM Pro";
  if (low.includes("vision")) return "DOOM Vision";
  if (low.includes("flash") || low.includes("lpu") || low.includes("fast")) return "DOOM Flash";
  if (low.includes("doom")) return raw;
  return "DOOM Apex";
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

  // Flagship Layout & Appearance
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [accent, setAccent] = useState<CoreAccent>("emerald");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [projectsExpanded, setProjectsExpanded] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [openThreadMenuId, setOpenThreadMenuId] = useState<string | null>(null);

  // Modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"core" | "memory" | "status">("core");
  const [projectModalOpen, setProjectModalOpen] = useState(false);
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

  // Forge Studio & Native Pilot
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);
  const [activeArtifactId, setActiveArtifactId] = useState<string | null>(null);
  const [studioOpen, setStudioOpen] = useState(false);
  const [forgeMode, setForgeMode] = useState(false);

  const [nativeStatus, setNativeStatus] = useState<NativeStatus>({
    platform: "web",
    autostartEnabled: false,
    pilotReady: false,
    screenWidth: 1920,
    screenHeight: 1080,
  });
  const [pilotMode, setPilotMode] = useState(false);
  const [pilotRunning, setPilotRunning] = useState(false);
  const [pilotStepNote, setPilotStepNote] = useState("");
  const [pendingPilotConfirm, setPendingPilotConfirm] = useState<{
    prompt: string;
    resolve: (approved: boolean) => void;
  } | null>(null);
  const pilotAbortRef = useRef(false);

  // Composer & Controls
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [modelRoute, setModelRoute] = useState<ModelRoute>("auto");
  const [searchMode, setSearchMode] = useState<SearchMode>("auto");
  const [writingStyle, setWritingStyle] = useState<WritingStyle>("default");
  const [sending, setSending] = useState(false);
  const [statusLabel, setStatusLabel] = useState("");
  const [errorBanner, setErrorBanner] = useState("");
  const [lastFailedPrompt, setLastFailedPrompt] = useState("");
  const [draggingFiles, setDraggingFiles] = useState(false);

  // Voice & Wake Word
  const [jarvisOpen, setJarvisOpen] = useState(false);
  const [wakeWordOn, setWakeWordOn] = useState(false);
  const [listening, setListening] = useState(false);

  // Popovers & Forms
  const [vaultOpen, setVaultOpen] = useState(false);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("Inaccurate or hallucinated answer");
  const [reportSent, setReportSent] = useState(false);

  const [newProjName, setNewProjName] = useState("");
  const [newProjDesc, setNewProjDesc] = useState("");
  const [newProjPrompt, setNewProjPrompt] = useState("");
  const [newMemoryText, setNewMemoryText] = useState("");
  const [replicaSavedNotice, setReplicaSavedNotice] = useState(false);
  const [health, setHealth] = useState<CloudHealth | null>(null);

  // Message UI Helpers
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [renamingThreadId, setRenamingThreadId] = useState<string | null>(null);
  const [renamingTitle, setRenamingTitle] = useState("");

  // Refs
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const userScrolledUpRef = useRef(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  // Register PWA SW
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  // Theme & Core Accent persistence
  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedTheme = localStorage.getItem("doom_theme");
    const savedAccent = localStorage.getItem("doom_accent");
    if (savedTheme === "light" || savedTheme === "dark") setTheme(savedTheme);
    if (savedAccent === "emerald" || savedAccent === "crimson" || savedAccent === "cobalt") {
      setAccent(savedAccent);
    }
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.setAttribute("data-accent", accent);
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("doom_theme", theme);
    localStorage.setItem("doom_accent", accent);
  }, [theme, accent]);

  // Close thread menu on outside click
  useEffect(() => {
    if (!openThreadMenuId) return;
    const close = () => setOpenThreadMenuId(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [openThreadMenuId]);

  // Keyboard Shortcuts: Ctrl+K focuses search, Escape aborts Pilot
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSidebarOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if (e.key === "Escape" && pilotRunning) {
        pilotAbortRef.current = true;
        setPilotRunning(false);
        setPilotStepNote("Pilot stopped by Escape key.");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pilotRunning]);

  // Native Windows / Android detection + global Alt+Space wake & Pilot Kill-Switch
  useEffect(() => {
    getNativeStatus().then(setNativeStatus).catch(() => {});
    let cleanup: (() => void) | null = null;
    subscribeNativeEvents({
      onWake: () => setJarvisOpen(true),
      onPilotAbort: () => {
        pilotAbortRef.current = true;
        setPilotRunning(false);
        setPilotStepNote("Pilot halted by emergency shortcut.");
      },
    }).then((unsub) => {
      cleanup = unsub;
    });
    return () => {
      cleanup?.();
    };
  }, []);

  // "Hey DOOM" Wake Word listener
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
        if (/\b(hey doom|okay doom|ok doom|wake up doom|jarvis)\b/.test(heard)) {
          try {
            rec.stop();
          } catch {
            // ignore
          }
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

  // Load workspace data
  const loadWorkspaceData = useCallback(async () => {
    if (!supabase || !user) return;
    const [nodesRes, threadsRes, memRes, filesRes, profRes] = await Promise.all([
      supabase.from("nodes").select("*").order("created_at", { ascending: false }),
      supabase.from("threads").select("*").order("updated_at", { ascending: false }).limit(80),
      supabase.from("memories").select("*").order("created_at", { ascending: false }).limit(60),
      supabase.from("node_files").select("*").order("created_at", { ascending: false }),
      supabase.from("user_profiles").select("replica_voice, core_accent").eq("user_id", user.id).maybeSingle(),
    ]);

    if (nodesRes.data) setProjects(nodesRes.data as ProjectNode[]);
    if (threadsRes.data) setThreads(threadsRes.data as ChatThread[]);
    if (memRes.data) setMemories(memRes.data as MemoryItem[]);
    if (profRes.data?.replica_voice) setReplicaVoice(profRes.data.replica_voice);
    if (
      profRes.data?.core_accent === "emerald" ||
      profRes.data?.core_accent === "crimson" ||
      profRes.data?.core_accent === "cobalt"
    ) {
      setAccent(profRes.data.core_accent);
    }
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
      setMessages([]);
      setArtifacts([]);
      setActiveArtifactId(null);
      setStudioOpen(false);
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

  // Smart scroll
  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    userScrolledUpRef.current = dist > 110;
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || userScrolledUpRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, statusLabel]);

  // Auto-grow textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  const persistMessage = useCallback(
    async (msg: ChatMessage) => {
      if (!supabase || !user) return;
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
        attachments: msg.attachments || [],
        forge_artifact: msg.forge_artifact || null,
        created_at: msg.created_at,
      });
    },
    [supabase, user]
  );

  // Auth actions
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
    setUser(null);
    setThreads([]);
    setMessages([]);
    setProjects([]);
    setSettingsOpen(false);
  };

  // File & Image ingestion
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
        const text = (await file.text()).slice(0, 80000);
        setAttachments((prev) => [
          ...prev,
          {
            id: `att_${Date.now()}_${Math.random()}`,
            name: file.name,
            kind: "text",
            size: file.size,
            textContent: text,
          },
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

  // Projects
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
    setProjectModalOpen(false);
    setMobileSidebarOpen(false);
  };

  const handleUploadProjectFile = async (projId: string, files: FileList | null) => {
    if (!files?.length) return;
    for (const file of Array.from(files)) {
      let content = "";
      if (file.name.toLowerCase().endsWith(".pdf")) {
        const res = await extractTextFromPdfFile(file);
        content = res.text;
      } else {
        content = (await file.text()).slice(0, 120000);
      }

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

      setProjectFiles((prev) => ({
        ...prev,
        [projId]: [pf, ...(prev[projId] || [])],
      }));
    }
  };

  // Memories & Replica Voice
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
        core_accent: accent,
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
    setActiveProjectId(projectId);
    setActiveThreadId(null);
    setMessages([]);
    setArtifacts([]);
    setActiveArtifactId(null);
    setStudioOpen(false);
    setErrorBanner("");
    setMobileSidebarOpen(false);
    setOpenThreadMenuId(null);
  };

  const toggleStarThread = async (t: ChatThread) => {
    const next = !t.starred;
    setThreads((prev) => prev.map((x) => (x.id === t.id ? { ...x, starred: next } : x)));
    setOpenThreadMenuId(null);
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
    setOpenThreadMenuId(null);
    setThreads((prev) => prev.filter((x) => x.id !== id));
    if (activeThreadId === id) startNewChat(activeProjectId);
    if (supabase && user) await supabase.from("threads").delete().eq("id", id);
  };

  // Composer live dictation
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
    const rec = new SR();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.continuous = true;
    recognitionRef.current = rec;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => {
      let spoken = "";
      for (let i = 0; i < ev.results.length; i++) {
        spoken += ev.results[i][0]?.transcript || "";
      }
      setInput((baseText ? baseText + " " : "") + spoken.trim());
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
    setListening(true);
  };

  // Speak single message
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
    const clean = msg.content
      .replace(/```[\s\S]*?```/g, "code block")
      .replace(/[#*_`>|]/g, "")
      .trim()
      .slice(0, 1200);
    if (!clean) return;
    setSpeakingMsgId(msg.id);

    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 2400);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/tts", {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ text: clean }),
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

  // Save a voice turn into chat + Supabase
  const commitVoiceTurn = useCallback(
    async (userText: string, assistantText: string, engineLabel: string) => {
      let threadId = activeThreadId;
      if (!threadId) {
        threadId = crypto.randomUUID();
        const newThread: ChatThread = {
          id: threadId,
          node_id: activeProjectId,
          title: userText.slice(0, 44) || "Voice Conversation",
          starred: false,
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
    },
    [activeProjectId, activeThreadId, persistMessage, supabase, user]
  );

  // Sub-second Fast Voice Turn (<1s response via fastVoice: true lane!)
  const runFastVoiceTurn = useCallback(
    async (spokenText: string): Promise<string> => {
      const clean = spokenText.trim();
      if (!clean) return "";

      // Instant OS command support straight from Voice Mode!
      const instantCmd = matchInstantOsCommand(clean);
      if (instantCmd.matched && instantCmd.target && nativeStatus.platform !== "web") {
        const osRes =
          instantCmd.kind === "open_app"
            ? await nativeOpenApp(instantCmd.target)
            : await nativeSystemAction(instantCmd.target);
        const reply = osRes.ok ? `Done. ${osRes.message}.` : `Couldn't run that: ${osRes.message}`;
        await commitVoiceTurn(clean, reply, "DOOM Voice");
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
          searchMode: "off",
          fastVoice: true,
          systemPrompt: activeProject?.system_prompt || "",
          files: activeProjFiles.map((f) => ({ name: f.name, content: f.content })),
          memories: memories.map((m) => m.content),
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error("Voice connection failed.");
      }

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
      getAuthHeaders,
      memories,
      messages,
      nativeStatus.platform,
      projectFiles,
      projects,
    ]
  );

  // CORE SEND ENGINE
  const sendMessage = async (
    overridePrompt?: string,
    baseHistory?: ChatMessage[]
  ): Promise<string> => {
    const rawPrompt = (overridePrompt !== undefined ? overridePrompt : input).trim();
    if ((!rawPrompt && attachments.length === 0) || sending) return "";

    setErrorBanner("");
    setVaultOpen(false);
    userScrolledUpRef.current = false;

    const currentAttachments = overridePrompt === undefined ? [...attachments] : [];
    if (overridePrompt === undefined) {
      setInput("");
      setAttachments([]);
    }

    let threadId = activeThreadId;
    const isBrandNewThread = !threadId;
    if (!threadId) {
      threadId = crypto.randomUUID();
      const initialTitle = rawPrompt.slice(0, 46) || currentAttachments[0]?.name || "New Chat";
      const newThread: ChatThread = {
        id: threadId,
        node_id: activeProjectId,
        title: initialTitle,
        starred: false,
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

    const authHeaders = await getAuthHeaders();

    // 0A. Instant 0.1s Native OS App Launcher & System Actions
    const instantCmd = matchInstantOsCommand(rawPrompt);
    if (instantCmd.matched && instantCmd.target && nativeStatus.platform !== "web") {
      setStatusLabel(`Launching ${instantCmd.target}...`);
      const osRes =
        instantCmd.kind === "open_app"
          ? await nativeOpenApp(instantCmd.target)
          : await nativeSystemAction(instantCmd.target);

      const doneMsg: ChatMessage = {
        ...placeholder,
        content: osRes.ok
          ? `**Executed on ${nativeStatus.platform.toUpperCase()}:** ${osRes.message}`
          : `Could not execute **${instantCmd.target}**: ${osRes.message}`,
        engine: "DOOM Pilot",
        model: "DOOM Pilot",
      };
      setMessages((prev) => prev.map((m) => (m.id === assistantId ? doneMsg : m)));
      persistMessage(doneMsg);
      setSending(false);
      setStatusLabel("");
      return doneMsg.content;
    }

    // 0B. Autonomous Vision Cursor Control (Pilot Mode)
    if (pilotMode && currentAttachments.length === 0) {
      if (nativeStatus.platform === "web") {
        const infoMsg: ChatMessage = {
          ...placeholder,
          content:
            "**Cursor Control (Pilot Mode)** runs inside the installed **DOOM Windows (.exe)** or **DOOM Android (.apk)** app. Open your repo's GitHub **Actions** tab to download the installers, then toggle **Pilot** on inside the desktop or Android app.",
          engine: "DOOM Pilot",
        };
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? infoMsg : m)));
        persistMessage(infoMsg);
        setSending(false);
        setStatusLabel("");
        return infoMsg.content;
      }

      pilotAbortRef.current = false;
      setPilotRunning(true);
      setStatusLabel("DOOM Pilot active...");
      const stepLog: string[] = [];

      try {
        for (let stepIdx = 0; stepIdx < 10; stepIdx++) {
          if (pilotAbortRef.current) {
            stepLog.push("Stopped immediately by user.");
            break;
          }

          setPilotStepNote(`Step ${stepIdx + 1}: Inspecting screen...`);
          const shot = nativeStatus.platform === "windows" ? await nativeCaptureScreen() : null;

          const pRes = await fetch("/api/pilot", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders },
            body: JSON.stringify({
              goal: rawPrompt,
              screenshotDataUrl: shot?.dataUrl,
              history: stepLog,
              platform: nativeStatus.platform,
            }),
          });
          const pData = await pRes.json();
          if (!pRes.ok || !pData?.step) {
            throw new Error(pData?.error || "Pilot Vision failed.");
          }

          const step = pData.step as {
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

          setPilotStepNote(`Step ${stepIdx + 1}: ${step.thought}`);

          if (step.requiresConfirmation) {
            const approved = await new Promise<boolean>((resolve) => {
              setPendingPilotConfirm({
                prompt: step.confirmationPrompt || step.thought,
                resolve,
              });
            });
            setPendingPilotConfirm(null);
            if (!approved || pilotAbortRef.current) {
              stepLog.push(`Paused before sensitive action: ${step.thought}`);
              break;
            }
          }

          if (step.action === "done") {
            stepLog.push(`Completed: ${step.thought}`);
            break;
          } else if (step.action === "open_app" && step.appName) {
            const r = await nativeOpenApp(step.appName);
            stepLog.push(`Opened ${step.appName}: ${r.message}`);
          } else if (
            (step.action === "click" ||
              step.action === "double_click" ||
              step.action === "right_click") &&
            typeof step.x === "number" &&
            typeof step.y === "number"
          ) {
            await nativeMouseAction({
              action: step.action as "click" | "double_click" | "right_click",
              normX: step.x,
              normY: step.y,
            });
            stepLog.push(`${step.action} at (${step.x}, ${step.y}) — ${step.thought}`);
          } else if (step.action === "type" && step.text) {
            await nativeTypeText(step.text);
            stepLog.push(`Typed "${step.text.slice(0, 40)}" — ${step.thought}`);
          } else if (step.action === "key" && step.key) {
            await nativePressKey(step.key);
            stepLog.push(`Pressed ${step.key} — ${step.thought}`);
          } else if (step.action === "scroll") {
            await nativeScroll(step.scrollDelta ?? -4);
            stepLog.push(`Scrolled (${step.scrollDelta ?? -4}) — ${step.thought}`);
          }

          await new Promise((r) => setTimeout(r, 600));
        }

        const summary = `**DOOM Pilot Log (${nativeStatus.platform.toUpperCase()}):**\n${stepLog
          .map((s, i) => `${i + 1}. ${s}`)
          .join("\n")}`;
        const doneMsg: ChatMessage = {
          ...placeholder,
          content: summary,
          engine: "DOOM Pilot",
          model: nativeStatus.platform,
        };
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? doneMsg : m)));
        persistMessage(doneMsg);
        return summary;
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : "Pilot Mode failed.");
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        return "";
      } finally {
        setPilotRunning(false);
        setPilotStepNote("");
        setSending(false);
        setStatusLabel("");
      }
    }

    // 1. Natural Media Intent (Image / Video)
    const mediaIntent = extractMediaIntent(rawPrompt);

    if (mediaIntent.kind === "image" && currentAttachments.length === 0) {
      setStatusLabel("Generating visual in DOOM Studio...");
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

    // 2. Zero-Lag Streaming Chat + Live Search + Auto-Healing 3D Forge
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const activeProject = projects.find((p) => p.id === activeProjectId) || null;
    const activeProjFiles = activeProjectId ? projectFiles[activeProjectId] || [] : [];
    const currentForge = artifacts.find((a) => a.id === activeArtifactId) || null;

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

      setStatusLabel(forgeMode ? "Architecting in Forge..." : "Thinking...");

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        signal: ctrl.signal,
        body: JSON.stringify({
          messages: wireMessages,
          route: modelRoute,
          style: writingStyle,
          searchMode,
          forgeMode,
          systemPrompt: activeProject?.system_prompt || "",
          replicaVoice,
          files: activeProjFiles.map((f) => ({ name: f.name, content: f.content })),
          memories: memories.map((m) => m.content),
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
            if (inner instanceof Error && !inner.message.includes("JSON")) {
              throw inner;
            }
          }
        }
      }

      const { cleanText, artifact } = extractArtifactFromContent(accText);
      const finalContent =
        cleanText || "No response received. Click Regenerate to try again.";

      let savedArt: ArtifactItem | null = null;
      if (artifact) {
        savedArt = {
          ...artifact,
          id: `art_${assistantId}`,
          version: artifacts.length + 1,
        };
        setArtifacts((prev) => [...prev, savedArt!]);
        setActiveArtifactId(savedArt.id);
        setStudioOpen(true);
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

      if (supabase && user) {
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
      setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      return "";
    } finally {
      abortRef.current = null;
      setSending(false);
      setStatusLabel("");
      textareaRef.current?.focus();
    }
  };

  const handleStopStreaming = () => abortRef.current?.abort();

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

  const filteredThreads = useMemo(() => {
    let list = activeProjectId ? threads.filter((t) => t.node_id === activeProjectId) : threads;
    const q = searchQuery.toLowerCase().trim();
    if (q) list = list.filter((t) => t.title.toLowerCase().includes(q));
    return list;
  }, [threads, activeProjectId, searchQuery]);

  const groupedThreads = useMemo(() => groupThreadsByDate(filteredThreads), [filteredThreads]);
  const userInitial = (user?.email?.[0] || "P").toUpperCase();

  // 1. Boot Screen
  if (authLoading) {
    return (
      <div className="h-dvh-safe flex flex-col items-center justify-center gap-4 bg-[var(--bg-canvas)]">
        <DoomLogo size={54} thinking theme={theme} accent={accent} />
        <p className="text-xs font-mono tracking-[0.24em] uppercase text-[var(--text-muted)]">
          STARTING {BRAND.name}...
        </p>
      </div>
    );
  }

  // 2. Auth Gate
  if (supabase && !user) {
    return (
      <div className="h-dvh-safe relative flex items-center justify-center p-4 bg-[var(--bg-canvas)] overflow-hidden">
        <div className="pointer-events-none fixed inset-0">
          <div className="liquid-aura-orb-1 absolute -left-24 -top-24 h-[460px] w-[460px] rounded-full blur-3xl" />
          <div className="liquid-aura-orb-2 absolute -bottom-28 right-[-8%] h-[480px] w-[480px] rounded-full blur-3xl" />
        </div>

        <div className="relative z-10 w-full max-w-md rounded-3xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] backdrop-blur-2xl p-8 shadow-2xl space-y-6">
          <div className="flex flex-col items-center text-center gap-3">
            <DoomLogo size={58} thinking theme={theme} accent={accent} />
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
            className="w-full py-2.5 px-4 rounded-xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] text-sm font-medium text-[var(--text-main)] transition"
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
              className="w-full py-2.5 rounded-xl bg-[var(--accent)] hover:brightness-110 text-black font-semibold text-sm transition disabled:opacity-50"
            >
              {authSubmitting
                ? "Signing in..."
                : authMode === "signin"
                ? `Sign in to ${BRAND.name}`
                : "Create account"}
            </button>
          </form>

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

  // Reusable Sidebar Content (Rendered in Desktop Collapsible Rail + Mobile Sheet)
  const sidebarBody = (
    <div className="flex flex-col h-full bg-[var(--bg-glass-strong)] backdrop-blur-2xl border-r border-[var(--border-glass)]">
      {/* Brand Header */}
      <div className="h-14 px-4 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => startNewChat(null)}
          className="flex items-center gap-2.5 text-left group"
        >
          <DoomLogo size={28} theme={theme} accent={accent} />
          <span className="font-serif font-semibold tracking-[0.14em] text-[15px]">
            {BRAND.name}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSidebarOpen(false);
            setMobileSidebarOpen(false);
          }}
          title="Collapse sidebar"
          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-white/5 transition"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      {/* New Chat + Clean Search */}
      <div className="px-3 pb-3 space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => startNewChat(activeProjectId)}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[var(--accent)] hover:brightness-110 text-black font-semibold text-[13px] shadow-sm transition"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" /> New Chat
        </button>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[var(--text-muted)]" />
          <input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search conversations..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--bg-canvas)]/80 border border-[var(--border-glass)] text-[12.5px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)] transition"
          />
        </div>
      </div>

      {/* Collapsible Projects Rail */}
      <div className="px-3 pb-2 shrink-0">
        <div className="flex items-center justify-between px-1.5 py-1">
          <button
            type="button"
            onClick={() => setProjectsExpanded((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] hover:text-[var(--text-main)]"
          >
            {projectsExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            Projects
          </button>
          <button
            type="button"
            onClick={() => setProjectModalOpen(true)}
            title="New Project"
            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] transition"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
        </div>

        {projectsExpanded && (
          <div className="mt-1 space-y-0.5 max-h-32 overflow-y-auto">
            {activeProjectId && (
              <button
                type="button"
                onClick={() => startNewChat(null)}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-muted)] hover:bg-white/5"
              >
                ← All Conversations
              </button>
            )}
            {projects.length === 0 ? (
              <button
                type="button"
                onClick={() => setProjectModalOpen(true)}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-white/5 transition"
              >
                + Create a project vault
              </button>
            ) : (
              projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => startNewChat(p.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[13px] transition ${
                    activeProjectId === p.id
                      ? "bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
                      : "text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-main)]"
                  }`}
                >
                  <span className="truncate">{p.name}</span>
                  <span className="text-[11px] opacity-70">
                    {(projectFiles[p.id] || []).length}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="mx-3 my-1.5 h-px bg-[var(--border-glass)]" />

      {/* Flagship Breathable Chat History */}
      <div className="flex-1 overflow-y-auto px-2.5 py-1 space-y-4">
        {groupedThreads.length === 0 ? (
          <div className="px-3 py-10 text-center space-y-1">
            <p className="text-xs font-medium text-[var(--text-muted)]">No chats yet</p>
            <p className="text-[11px] text-[var(--text-muted)]/70">
              Your recent conversations will appear here.
            </p>
          </div>
        ) : (
          groupedThreads.map((group) => (
            <div key={group.label} className="space-y-0.5">
              <div className="px-2.5 pb-1 text-[11px] font-medium text-[var(--text-muted)]/80">
                {group.label}
              </div>
              {group.items.map((t) => {
                const isActive = activeThreadId === t.id;
                const menuOpen = openThreadMenuId === t.id;
                return (
                  <div
                    key={t.id}
                    onClick={() => {
                      setActiveThreadId(t.id);
                      setMobileSidebarOpen(false);
                    }}
                    className={`group relative flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl text-[13.5px] cursor-pointer transition ${
                      isActive
                        ? "bg-[var(--bg-elevated)] text-[var(--text-main)] font-medium"
                        : "text-[var(--text-muted)] hover:bg-white/[0.04] hover:text-[var(--text-main)]"
                    }`}
                  >
                    {isActive && (
                      <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[var(--accent)]" />
                    )}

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
                        className="flex-1 bg-[var(--bg-canvas)] px-2 py-0.5 rounded-lg border border-[var(--border-strong)] text-[13px] focus:outline-none"
                      />
                    ) : (
                      <span className="truncate flex-1 pl-1">{t.title}</span>
                    )}

                    {/* Clean 3-Dot Overflow Button (Zero Clutter) */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenThreadMenuId(menuOpen ? null : t.id);
                      }}
                      className={`p-1 rounded-lg transition shrink-0 ${
                        menuOpen || isActive
                          ? "opacity-100 text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-white/10"
                          : "opacity-0 group-hover:opacity-100 text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-white/10"
                      }`}
                      aria-label="Conversation options"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>

                    {menuOpen && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute right-2 top-9 z-30 w-36 rounded-xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] backdrop-blur-xl shadow-2xl p-1 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => toggleStarThread(t)}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-[var(--text-main)]"
                        >
                          <Pin className="w-3.5 h-3.5 text-[var(--accent)]" />
                          {t.starred ? "Unpin" : "Pin chat"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenThreadMenuId(null);
                            setRenamingThreadId(t.id);
                            setRenamingTitle(t.title);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-[var(--text-main)]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteThread(t.id)}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-red-500/15 text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      {/* Profile & Settings Footer */}
      <div className="p-3 border-t border-[var(--border-glass)] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            setSettingsTab("core");
            setSettingsOpen(true);
            setMobileSidebarOpen(false);
          }}
          className="flex items-center gap-2.5 min-w-0 flex-1 p-1.5 rounded-xl hover:bg-white/5 transition text-left"
        >
          <span className="w-8 h-8 rounded-full bg-[var(--accent-soft)] border border-[var(--border-strong)] text-[var(--accent)] font-semibold text-xs flex items-center justify-center shrink-0">
            {userInitial}
          </span>
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate text-[var(--text-main)]">
              {user?.email ? user.email.split("@")[0] : BRAND.creator}
            </div>
            <div className="text-[10px] text-[var(--text-muted)] truncate">
              {BRAND.name} v{BRAND.version}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            title="Toggle Light / Dark theme"
            className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-white/5 transition"
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setSettingsTab("core");
              setSettingsOpen(true);
              setMobileSidebarOpen(false);
            }}
            title="Settings"
            className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-white/5 transition"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  // 3. Main Flagship Workspace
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
      {/* Subtle Ambient Aura */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden opacity-75">
        <div className="liquid-aura-orb-1 absolute -left-32 -top-32 h-[480px] w-[480px] rounded-full blur-3xl" />
        <div className="liquid-aura-orb-2 absolute -bottom-40 right-[-10%] h-[520px] w-[520px] rounded-full blur-3xl" />
      </div>

      {/* Drag & Drop Overlay */}
      {draggingFiles && (
        <div className="fixed inset-4 z-50 flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-[var(--accent)] bg-black/80 backdrop-blur-xl pointer-events-none">
          <Paperclip className="w-10 h-10 text-[var(--accent)]" />
          <p className="text-lg font-serif font-semibold">Drop PDFs, images, or code into {BRAND.name}</p>
        </div>
      )}

      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`relative z-20 hidden md:block shrink-0 transition-all duration-200 overflow-hidden ${
          sidebarOpen ? "w-[276px]" : "w-0"
        }`}
      >
        <div className="w-[276px] h-full">{sidebarBody}</div>
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden flex"
          onClick={() => setMobileSidebarOpen(false)}
        >
          <div className="w-[290px] max-w-[85vw] h-full" onClick={(e) => e.stopPropagation()}>
            {sidebarBody}
          </div>
        </div>
      )}

      {/* Main Content + Optional Forge Split */}
      <div className="relative z-10 flex-1 flex min-w-0">
        <main className="flex-1 flex flex-col min-w-0 h-full">
          {/* Clean, Uncluttered Flagship Top Bar */}
          <header className="h-14 px-3 sm:px-5 flex items-center justify-between gap-2 border-b border-[var(--border-glass)] bg-[var(--bg-canvas)]/70 backdrop-blur-xl shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                className="p-2 rounded-xl hover:bg-white/5 md:hidden"
                aria-label="Open sidebar"
              >
                <Menu className="w-5 h-5" />
              </button>

              {!sidebarOpen && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  title="Open sidebar"
                  className="hidden md:inline-flex p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-white/5 transition"
                >
                  <PanelLeftOpen className="w-4 h-4" />
                </button>
              )}

              {/* Sovereign DOOM Engine Picker (Zero Third-Party Names!) */}
              <select
                value={modelRoute}
                onChange={(e) => setModelRoute(e.target.value as ModelRoute)}
                className="text-[13px] font-semibold rounded-xl px-3 py-1.5 bg-transparent hover:bg-white/5 border border-transparent hover:border-[var(--border-glass)] text-[var(--text-main)] focus:outline-none cursor-pointer transition"
              >
                <option value="auto" className="bg-[#0b100e]">DOOM Apex (Auto)</option>
                <option value="fast" className="bg-[#0b100e]">DOOM Flash (Instant)</option>
                <option value="pro" className="bg-[#0b100e]">DOOM Pro (Code &amp; 3D)</option>
                <option value="vision" className="bg-[#0b100e]">DOOM Vision</option>
              </select>

              {activeProject && (
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border-strong)] truncate max-w-[180px]">
                  <BookOpen className="w-3 h-3 shrink-0" />
                  {activeProject.name}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setForgeMode((f) => !f)}
                title="Forge Mode: Build 3D & Interactive Web Apps"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition ${
                  forgeMode
                    ? "bg-[var(--accent)] text-black border-[var(--accent)]"
                    : "bg-transparent text-[var(--text-muted)] border-[var(--border-glass)] hover:text-[var(--text-main)]"
                }`}
              >
                <Hammer className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Forge</span>
              </button>

              <button
                type="button"
                onClick={() => setPilotMode((p) => !p)}
                title="Pilot Mode: Cursor Control & App Automation"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition ${
                  pilotMode
                    ? "bg-amber-500 text-black border-amber-400"
                    : "bg-transparent text-[var(--text-muted)] border-[var(--border-glass)] hover:text-[var(--text-main)]"
                }`}
              >
                <MousePointerClick className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Pilot</span>
                {nativeStatus.platform !== "web" && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                )}
              </button>

              {artifacts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStudioOpen((s) => !s)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
                    studioOpen
                      ? "bg-[var(--accent)] text-black border-[var(--accent)]"
                      : "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--border-strong)]"
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>{artifacts.length}</span>
                </button>
              )}
            </div>
          </header>

          {/* Active Project Knowledge Bar */}
          {activeProject && (
            <div className="px-4 py-2 border-b border-[var(--border-glass)] bg-[var(--bg-glass)] flex items-center justify-between gap-2 text-xs shrink-0">
              <div className="flex items-center gap-2 overflow-x-auto">
                <span className="text-[var(--accent)] font-medium shrink-0">
                  {activeProject.name} Files:
                </span>
                {activeProjFiles.length === 0 ? (
                  <span className="text-[var(--text-muted)]">No PDFs attached yet</span>
                ) : (
                  activeProjFiles.map((f) => (
                    <span
                      key={f.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-glass)] shrink-0"
                    >
                      <FileText className="w-3 h-3 text-[var(--accent)]" />
                      {f.name}
                    </span>
                  ))
                )}
              </div>
              <label className="shrink-0 cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] font-medium">
                <Plus className="w-3.5 h-3.5" /> Add PDF
                <input
                  type="file"
                  multiple
                  accept=".pdf,.txt,.md,.json,.ts,.tsx,.js,.py,.csv"
                  className="hidden"
                  onChange={(e) => handleUploadProjectFile(activeProject.id, e.target.files)}
                />
              </label>
            </div>
          )}

          {/* Conversation Stream / Flagship Home */}
          <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
            {messages.length === 0 ? (
              <div className="max-w-2xl mx-auto min-h-full flex flex-col items-center justify-center text-center gap-6 py-6">
                <button
                  type="button"
                  onClick={() => setJarvisOpen(true)}
                  title="Tap to start DOOM Voice"
                  className="relative group focus:outline-none"
                >
                  <span
                    className="absolute -inset-5 rounded-full blur-2xl opacity-70 group-hover:opacity-100 transition"
                    style={{ background: "radial-gradient(circle, var(--accent-glow) 0%, transparent 72%)" }}
                  />
                  <DoomLogo size={64} thinking theme={theme} accent={accent} className="relative z-10" />
                </button>

                <div className="space-y-1.5">
                  <h1 className="text-2xl sm:text-3xl font-serif font-semibold tracking-tight">
                    What can {BRAND.name} build for you?
                  </h1>
                  <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-md mx-auto">
                    Fast answers, real-time voice, live web search, 3D Forge, and OS Pilot.
                  </p>
                </div>

                {/* Clean 2x2 Compact Starter Grid (Zero Mobile Overflow!) */}
                <div className="grid grid-cols-2 gap-2.5 w-full max-w-xl">
                  {[
                    {
                      icon: Layers,
                      title: "3D WebGL Forge",
                      sub: "Interactive Three.js build",
                      prompt:
                        "Build an interactive 3D Three.js plasma core & orbiting rings showcase with starfield, HUD controls, and OrbitControls in the Forge Studio.",
                    },
                    {
                      icon: Globe,
                      title: "Live Web Search",
                      sub: "Today's verified headlines",
                      prompt: "Search the live web for today's top 5 technology and AI headlines with sources.",
                    },
                    {
                      icon: ImageIcon,
                      title: "Create Visual",
                      sub: "DOOM Studio artwork",
                      prompt: "Generate an image of a futuristic obsidian and emerald glass citadel at twilight, 8k photorealistic",
                    },
                    {
                      icon: Brain,
                      title: "Deep Engineering",
                      sub: "Architecture & clean code",
                      prompt: "Design a fault-tolerant distributed rate limiter in TypeScript and walk through edge cases.",
                    },
                  ].map((card) => (
                    <button
                      key={card.title}
                      type="button"
                      onClick={() => sendMessage(card.prompt)}
                      className="text-left p-3.5 rounded-2xl bg-[var(--bg-glass)] hover:bg-[var(--bg-elevated)] border border-[var(--border-glass)] hover:border-[var(--border-strong)] transition group"
                    >
                      <div className="flex items-center gap-2 text-[13px] font-semibold group-hover:text-[var(--accent)] transition">
                        <card.icon className="w-4 h-4 text-[var(--accent)] shrink-0" />
                        <span className="truncate">{card.title}</span>
                      </div>
                      <p className="text-[11.5px] text-[var(--text-muted)] mt-1 truncate">{card.sub}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="max-w-3xl mx-auto space-y-6 pb-4">
                {messages.map((msg, index) => {
                  const isUser = msg.role === "user";
                  const isLastAssistant = !isUser && index === messages.length - 1;
                  const thinkOpen = Boolean(expandedThinking[msg.id]);

                  return (
                    <div
                      key={msg.id}
                      className={`flex gap-3.5 ${isUser ? "justify-end" : "justify-start"}`}
                    >
                      {!isUser && (
                        <div className="mt-0.5">
                          <DoomLogo size={26} thinking={isLastAssistant && sending} theme={theme} accent={accent} />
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
                                <img
                                  key={ai}
                                  src={att.dataUrl}
                                  alt={att.name}
                                  className="max-h-44 rounded-xl border border-[var(--border-glass)]"
                                />
                              ) : (
                                <span
                                  key={ai}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-xs text-[var(--accent)] border border-[var(--border-strong)]"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  {att.name}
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
                              <button
                                type="button"
                                onClick={() => setEditingMsgId(null)}
                                className="px-2.5 py-1 text-xs rounded-lg bg-white/5"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCommitEdit(msg.id)}
                                className="px-3 py-1 text-xs rounded-lg bg-[var(--accent)] text-black font-semibold"
                              >
                                Resend
                              </button>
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
                                  onClick={() =>
                                    setExpandedThinking((p) => ({ ...p, [msg.id]: !p[msg.id] }))
                                  }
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
                                <img
                                  src={msg.image_url}
                                  alt="DOOM Studio visual"
                                  className="max-w-full max-h-[460px] object-contain"
                                />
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
                                <video
                                  src={msg.video_url}
                                  controls
                                  autoPlay
                                  loop
                                  muted
                                  playsInline
                                  className="w-full max-h-[420px]"
                                />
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
                                  setStudioOpen(true);
                                }}
                                className="w-full sm:w-auto flex items-center gap-3 px-4 py-3 rounded-xl bg-[var(--accent-soft)] hover:brightness-110 border border-[var(--border-strong)] transition text-left"
                              >
                                <Layers className="w-5 h-5 text-[var(--accent)] shrink-0" />
                                <div>
                                  <div className="text-sm font-semibold">{msg.forge_artifact.title}</div>
                                  <div className="text-[11px] text-[var(--accent)]">
                                    Open Auto-Healing {msg.forge_artifact.type.toUpperCase()} Studio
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
                                <button
                                  type="button"
                                  onClick={() => speakMessage(msg)}
                                  className="inline-flex items-center gap-1 hover:text-[var(--text-main)]"
                                >
                                  <Volume2 className={`w-3.5 h-3.5 ${speakingMsgId === msg.id ? "text-[var(--accent)]" : ""}`} />
                                  {speakingMsgId === msg.id ? "Stop" : "Listen"}
                                </button>
                                {isLastAssistant && (
                                  <button
                                    type="button"
                                    onClick={handleRegenerate}
                                    className="inline-flex items-center gap-1 hover:text-[var(--text-main)]"
                                  >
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
                  <button
                    type="button"
                    onClick={() => {
                      setInput(lastFailedPrompt);
                      setErrorBanner("");
                    }}
                    className="underline text-[var(--accent)]"
                  >
                    Restore prompt
                  </button>
                )}
                <button type="button" onClick={() => setErrorBanner("")}>
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Clean Floating Composer Bar (Mobile Safe-Area Ready) */}
          <div className="px-3 sm:px-5 pt-1 pb-[max(0.9rem,env(safe-area-inset-bottom))] shrink-0">
            <div className="max-w-3xl mx-auto rounded-2xl border border-[var(--border-glass)] focus-within:border-[var(--border-strong)] bg-[var(--bg-glass-strong)] backdrop-blur-2xl shadow-xl transition relative">
              {vaultOpen && (
                <div className="absolute bottom-full left-0 mb-2 w-72 rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] backdrop-blur-2xl shadow-2xl p-2 z-20 space-y-1">
                  <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-[var(--accent)]">
                    Prompt Vault
                  </div>
                  {PROMPT_VAULT.map((pv) => (
                    <button
                      key={pv.label}
                      type="button"
                      onClick={() => {
                        setInput(pv.prompt);
                        setVaultOpen(false);
                        textareaRef.current?.focus();
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-xl text-xs hover:bg-[var(--accent-soft)] text-[var(--text-main)]"
                    >
                      {pv.label}
                    </button>
                  ))}
                </div>
              )}

              {attachments.length > 0 && (
                <div className="px-3.5 pt-3 flex flex-wrap gap-2">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-glass)] text-xs"
                    >
                      {att.kind === "image" && att.dataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={att.dataUrl} alt={att.name} className="w-6 h-6 rounded object-cover" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-[var(--accent)]" />
                      )}
                      <span className="max-w-[140px] truncate">{att.name}</span>
                      <button
                        type="button"
                        onClick={() => setAttachments((p) => p.filter((x) => x.id !== att.id))}
                        className="text-[var(--text-muted)] hover:text-red-400"
                      >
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
                placeholder={`Message ${BRAND.name}...`}
                className="w-full resize-none bg-transparent px-4 pt-3 pb-2 text-[15px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:outline-none max-h-[180px]"
              />

              <div className="px-3 pb-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*,.pdf,.txt,.md,.json,.ts,.tsx,.js,.py,.csv"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) ingestFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Attach PDF, image, or file"
                    className="p-2 rounded-xl hover:bg-white/5 text-[var(--text-muted)] hover:text-[var(--text-main)] transition"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setVaultOpen((v) => !v)}
                    title="Prompt Vault"
                    className="p-2 rounded-xl hover:bg-white/5 text-[var(--text-muted)] hover:text-[var(--text-main)] transition"
                  >
                    <Sparkles className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setSearchMode((m) => (m === "auto" ? "always" : m === "always" ? "off" : "auto"))
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] border transition ${
                      searchMode === "off"
                        ? "border-transparent text-[var(--text-muted)] hover:bg-white/5"
                        : "border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)]"
                    }`}
                    title="Live Web Search mode"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Web: {searchMode}</span>
                  </button>

                  <select
                    value={writingStyle}
                    onChange={(e) => setWritingStyle(e.target.value as WritingStyle)}
                    className="hidden sm:block text-[11px] rounded-xl px-2 py-1 bg-transparent border border-[var(--border-glass)] text-[var(--text-muted)] focus:outline-none"
                  >
                    <option value="default" className="bg-[#0b100e]">Default</option>
                    <option value="concise" className="bg-[#0b100e]">Concise</option>
                    <option value="explanatory" className="bg-[#0b100e]">Explanatory</option>
                    <option value="formal" className="bg-[#0b100e]">Formal</option>
                    <option value="replica" className="bg-[#0b100e]">My Replica</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleDictation}
                    title="Voice dictation"
                    className={`p-2 rounded-xl transition ${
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
                      onClick={handleStopStreaming}
                      className="p-2 rounded-xl bg-red-500 hover:bg-red-400 text-white transition"
                      title="Stop generating"
                    >
                      <Square className="w-4 h-4 fill-current" />
                    </button>
                  ) : input.trim() || attachments.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => sendMessage()}
                      className="p-2 rounded-xl bg-[var(--accent)] hover:brightness-110 text-black transition"
                      title="Send"
                    >
                      <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setJarvisOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent)] hover:brightness-110 text-black font-semibold text-xs transition"
                      title="Launch DOOM Voice"
                    >
                      <AudioLines className="w-3.5 h-3.5" />
                      <span>Voice</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </main>

        {/* Split-Screen Auto-Healing Forge Studio */}
        {studioOpen && activeArtifact && (
          <section className="fixed inset-0 z-40 lg:static lg:w-[48%] xl:w-[50%] h-full">
            <ArtifactPreview
              artifact={activeArtifact}
              artifacts={artifacts}
              onSelectArtifact={setActiveArtifactId}
              onUpdateArtifactCode={handleUpdateArtifactCode}
              onClose={() => setStudioOpen(false)}
              getAuthHeaders={getAuthHeaders}
            />
          </section>
        )}
      </div>

      {/* Sub-Second DOOM Voice Overlay */}
      <JarvisVoiceOverlay
        open={jarvisOpen}
        theme={theme}
        accent={accent}
        memories={memories.map((m) => m.content)}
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

      {/* New Project Modal */}
      {projectModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          onClick={() => setProjectModalOpen(false)}
        >
          <form
            onSubmit={handleCreateProject}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-serif font-semibold">New Project</h3>
              <button type="button" onClick={() => setProjectModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              required
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              placeholder="Project name (e.g., Startup Launch, Exam Prep)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-sm focus:outline-none focus:border-[var(--border-strong)]"
            />
            <input
              value={newProjDesc}
              onChange={(e) => setNewProjDesc(e.target.value)}
              placeholder="Short description (optional)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-sm focus:outline-none focus:border-[var(--border-strong)]"
            />
            <textarea
              rows={4}
              value={newProjPrompt}
              onChange={(e) => setNewProjPrompt(e.target.value)}
              placeholder="Custom instructions applied to every chat in this project..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-sm focus:outline-none focus:border-[var(--border-strong)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setProjectModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs bg-white/5"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs bg-[var(--accent)] text-black font-semibold"
              >
                Create Project
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Clean Flagship Settings Modal */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-3xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] backdrop-blur-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[var(--border-glass)] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <DoomLogo size={28} theme={theme} accent={accent} />
                <div>
                  <h3 className="text-base font-serif font-semibold">{BRAND.name} Settings</h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Built &amp; owned by {BRAND.creator} · Est. {BRAND.foundedDate}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setSettingsOpen(false)} className="p-1.5 rounded-lg hover:bg-white/5">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 pt-3 flex gap-2 border-b border-[var(--border-glass)] text-xs">
              {(
                [
                  ["core", "Core & Appearance"],
                  ["memory", "Memory & Replica"],
                  ["status", "System Status"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSettingsTab(id)}
                  className={`pb-2.5 px-2 font-medium border-b-2 transition ${
                    settingsTab === id
                      ? "border-[var(--accent)] text-[var(--accent)]"
                      : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {settingsTab === "core" && (
                <>
                  {/* Core Accent & Theme */}
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold">Core Spectrum</div>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ["emerald", "#27BE8B", "Emerald"],
                          ["crimson", "#F43F5E", "Crimson"],
                          ["cobalt", "#38BDF8", "Cobalt"],
                        ] as const
                      ).map(([id, hex, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            setTheme("dark");
                            setAccent(id);
                          }}
                          className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-medium transition ${
                            accent === id && theme === "dark"
                              ? "border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--text-main)]"
                              : "border-[var(--border-glass)] bg-[var(--bg-canvas)] text-[var(--text-muted)]"
                          }`}
                        >
                          <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: hex }} />
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Dual-D Thinking Preview */}
                  <div className="flex items-center justify-between rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5">
                    <div className="flex items-center gap-3">
                      <DoomLogo size={42} thinking={previewThinking} theme={theme} accent={accent} />
                      <div>
                        <div className="text-xs font-semibold">DOOM Cipher Animation</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Dual-D counter-rotation while thinking
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewThinking((v) => !v)}
                      className="px-3 py-1 rounded-lg border border-[var(--border-glass)] text-xs"
                    >
                      {previewThinking ? "Pause" : "Play"}
                    </button>
                  </div>

                  {/* Hands-Free Wake Word */}
                  <div className="flex items-center justify-between rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5">
                    <div className="flex items-center gap-2.5">
                      <Radio className={`w-4 h-4 text-[var(--accent)] ${wakeWordOn ? "animate-pulse" : ""}`} />
                      <div>
                        <div className="text-xs font-semibold">Hands-Free &ldquo;Hey DOOM&rdquo;</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Summons DOOM Voice without touching the screen
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWakeWordOn((w) => !w)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                        wakeWordOn ? "bg-[var(--accent)] text-black" : "bg-white/10 text-[var(--text-main)]"
                      }`}
                    >
                      {wakeWordOn ? "ON" : "OFF"}
                    </button>
                  </div>

                  {/* Native OS Integration */}
                  <div className="rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <Laptop className="w-4 h-4 text-[var(--accent)]" />
                        <span>OS Runtime: {nativeStatus.platform.toUpperCase()}</span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-[var(--accent-soft)] text-[var(--accent)]">
                        {nativeStatus.pilotReady ? "PILOT ACTIVE" : "CLOUD MODE"}
                      </span>
                    </div>

                    {nativeStatus.platform === "windows" && (
                      <div className="flex items-center justify-between text-xs pt-2 border-t border-[var(--border-glass)]">
                        <span className="text-[var(--text-muted)]">Auto-wake after Windows restart (Alt+Space)</span>
                        <button
                          type="button"
                          onClick={async () => {
                            const next = !nativeStatus.autostartEnabled;
                            const ok = await nativeSetAutostart(next);
                            if (ok) setNativeStatus((s) => ({ ...s, autostartEnabled: next }));
                          }}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                            nativeStatus.autostartEnabled ? "bg-[var(--accent)] text-black" : "bg-white/10"
                          }`}
                        >
                          {nativeStatus.autostartEnabled ? "ON" : "OFF"}
                        </button>
                      </div>
                    )}

                    {nativeStatus.platform === "android" && !nativeStatus.pilotReady && (
                      <button
                        type="button"
                        onClick={openAndroidPilotSettings}
                        className="w-full py-2 rounded-xl bg-amber-500 text-black font-semibold text-xs"
                      >
                        Enable Android Screen-Pilot Service
                      </button>
                    )}
                  </div>
                </>
              )}

              {settingsTab === "memory" && (
                <div className="space-y-5">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold">Personal Replica Voice</div>
                    <textarea
                      rows={3}
                      value={replicaVoice}
                      onChange={(e) => setReplicaVoice(e.target.value)}
                      placeholder="Describe how you write or paste 2-3 samples of your style..."
                      className="w-full p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs focus:outline-none focus:border-[var(--border-strong)]"
                    />
                    <button
                      type="button"
                      onClick={handleSaveReplicaVoice}
                      className="px-4 py-1.5 rounded-xl bg-[var(--accent)] text-black font-semibold text-xs"
                    >
                      {replicaSavedNotice ? "Saved!" : "Save Voice Profile"}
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
                      <button
                        type="button"
                        onClick={handleAddMemory}
                        className="px-4 py-2 rounded-xl bg-[var(--accent)] text-black font-semibold text-xs"
                      >
                        Add
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {memories.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs"
                        >
                          <span className="text-[var(--text-muted)]">{m.content}</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteMemory(m.id)}
                            className="text-[var(--text-muted)] hover:text-red-400 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {settingsTab === "status" && health && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent)]">
                    <ShieldCheck className="w-4 h-4" /> DOOM Sovereign Infrastructure
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {[
                      ["DOOM Flash Engine", health.providers.groq || health.providers.deepseek],
                      ["DOOM Pro & 3D Engine", health.providers.gemini || health.providers.deepseek],
                      ["DOOM Vision Core", health.providers.gemini || health.providers.openrouter],
                      ["DOOM Real-Time Voice", health.voice.geminiLive || health.voice.groqVoice],
                      ["DOOM Live Web Index", health.search.serper || health.search.tavily || health.search.firecrawl],
                      ["DOOM Visual Studio", health.media.cloudflareFlux || health.media.fal || health.media.pollinations],
                      ["DOOM Media Vault", health.media.r2Storage],
                      ["DOOM Security Shield", health.security.supabaseAuth],
                    ].map(([label, ok]) => (
                      <div
                        key={String(label)}
                        className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)]"
                      >
                        <span>{String(label)}</span>
                        <span
                          className={`inline-flex items-center gap-1.5 text-[10px] font-mono ${
                            ok ? "text-emerald-400" : "text-[var(--text-muted)]"
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full ${ok ? "bg-emerald-400" : "bg-white/20"}`} />
                          {ok ? "ONLINE" : "STANDBY"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-[var(--border-glass)] flex items-center justify-between">
              <button
                type="button"
                onClick={handleExportBackup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs hover:border-[var(--border-strong)]"
              >
                <Download className="w-3.5 h-3.5" /> Export Backup
              </button>
              <div className="flex items-center gap-2">
                {supabase && user && (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-500/15 text-red-400 text-xs"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Sign out
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[var(--accent)] text-black font-semibold text-xs"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Floating OS Pilot Kill-Switch Banner */}
      {pilotRunning && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-amber-500 text-black shadow-2xl border border-amber-300">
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
            className="px-2.5 py-1 rounded-lg bg-black text-amber-300 text-[11px] font-bold hover:bg-black/80"
          >
            STOP (ESC)
          </button>
        </div>
      )}

      {/* Risky Action Confirmation Modal for OS Pilot */}
      {pendingPilotConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-amber-500/40 bg-[var(--bg-glass-strong)] p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-semibold text-amber-400">Confirm Pilot Action</h3>
            <p className="text-xs text-[var(--text-main)] leading-relaxed">
              {pendingPilotConfirm.prompt}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => pendingPilotConfirm.resolve(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs bg-white/10"
              >
                Cancel &amp; Stop
              </button>
              <button
                type="button"
                onClick={() => pendingPilotConfirm.resolve(true)}
                className="px-4 py-1.5 rounded-xl text-xs bg-amber-500 text-black font-semibold"
              >
                Approve Step
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report AI Content Modal */}
      {reportTargetId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          onClick={() => setReportTargetId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-semibold">Report Output</h3>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs"
            >
              <option>Inaccurate or hallucinated answer</option>
              <option>Harmful or unsafe content</option>
              <option>Broken or malicious code output</option>
              <option>Privacy concern</option>
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportTargetId(null)}
                className="px-3 py-1.5 rounded-lg text-xs bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitReport}
                className="px-3.5 py-1.5 rounded-lg text-xs bg-amber-500 text-black font-semibold"
              >
                {reportSent ? "Reported!" : "Submit Report"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
