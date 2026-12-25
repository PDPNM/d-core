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
  MousePointerClick,
  LogOut,
  Menu,
  Mic,
  MicOff,
  Moon,
  Paperclip,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Star,
  Sun,
  Trash2,
  Video,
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
    label: "3D WebGL Forge Scene",
    prompt:
      "Build an interactive 3D WebGL showcase in Three.js with OrbitControls, glowing plasma core, floating particles, dynamic lighting, and dark HUD controls.",
  },
  {
    label: "Generate Studio Image (/img)",
    prompt: "/img futuristic obsidian and emerald citadel at dusk, ultra sharp 8k architectural render",
  },
  {
    label: "Generate Cloud Video (/video)",
    prompt: "/video cinematic drone shot gliding over neon emerald futuristic city at night",
  },
  {
    label: "Live Verified Research",
    prompt: "Search the live web for today's top AI and tech breakthroughs and summarize with clickable sources.",
  },
  {
    label: "Audit & Fix Code",
    prompt: "Audit the code I paste below for bugs, security holes, and performance bottlenecks, then return the complete fixed version.",
  },
];

function groupThreadsByDate(list: ChatThread[]) {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86400000;
  const startWeek = startToday - 7 * 86400000;

  const starred: ChatThread[] = [];
  const today: ChatThread[] = [];
  const yesterday: ChatThread[] = [];
  const week: ChatThread[] = [];
  const older: ChatThread[] = [];

  for (const t of list) {
    if (t.starred) {
      starred.push(t);
      continue;
    }
    const ts = new Date(t.updated_at || t.created_at).getTime();
    if (ts >= startToday) today.push(t);
    else if (ts >= startYesterday) yesterday.push(t);
    else if (ts >= startWeek) week.push(t);
    else older.push(t);
  }

  return [
    { label: "Starred", items: starred },
    { label: "Today", items: today },
    { label: "Yesterday", items: yesterday },
    { label: "Previous 7 Days", items: week },
    { label: "Earlier", items: older },
  ].filter((g) => g.items.length > 0);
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

  // Liquid Aura Theme + Core Accent Switcher + Slide-Over Command Drawer
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [accent, setAccent] = useState<CoreAccent>("emerald");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeNav, setActiveNav] = useState<"chats" | "projects" | "memory" | "settings">("chats");
  const [searchQuery, setSearchQuery] = useState("");
  const [previewThinking, setPreviewThinking] = useState(true);

  // Data
  const [projects, setProjects] = useState<ProjectNode[]>([]);
  const [projectFiles, setProjectFiles] = useState<Record<string, ProjectFile[]>>({});
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [replicaVoice, setReplicaVoice] = useState("");

  // Forge Studio
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);
  const [activeArtifactId, setActiveArtifactId] = useState<string | null>(null);
  const [studioOpen, setStudioOpen] = useState(false);
  const [forgeMode, setForgeMode] = useState(false);

  // Native OS & Cursor Pilot State (Windows Tauri / Android APK)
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

  // Popovers & Modals
  const [vaultOpen, setVaultOpen] = useState(false);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("Inaccurate or hallucinated answer");
  const [reportSent, setReportSent] = useState(false);

  // Forms
  const [newProjName, setNewProjName] = useState("");
  const [newProjDesc, setNewProjDesc] = useState("");
  const [newProjPrompt, setNewProjPrompt] = useState("");
  const [newMemoryText, setNewMemoryText] = useState("");
  const [replicaSavedNotice, setReplicaSavedNotice] = useState(false);
  const [health, setHealth] = useState<CloudHealth | null>(null);

  // Message UI helpers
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const userScrolledUpRef = useRef(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  // Register PWA Service Worker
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

  // Ctrl+K toggles Command Drawer & Escape aborts active OS Pilot
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setDrawerOpen((o) => !o);
        setActiveNav("chats");
      } else if (e.key === "Escape" && pilotRunning) {
        pilotAbortRef.current = true;
        setPilotRunning(false);
        setPilotStepNote("Pilot stopped by Escape key.");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pilotRunning]);

  // Detect Windows Tauri / Android APK Native Shell + subscribe to Global Wake & Abort hotkeys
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

  // "Hey DOOM" Hands-Free Wake Word (automatically pauses while Jarvis or Dictation is open)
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
      // blocked until user gesture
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

  // Cloud health check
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

  // Load thread messages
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

  // Auto-grow composer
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
    setUser(null);
    setThreads([]);
    setMessages([]);
    setProjects([]);
  };

  // File ingestion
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
    setDrawerOpen(false);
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
    setDrawerOpen(false);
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

  // Continuous live dictation in composer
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
      .slice(0, 1400);
    if (!clean) return;
    setSpeakingMsgId(msg.id);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ text: clean }),
      });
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
      // browser fallback
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = 0.98;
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

  // Save a Gemini Live voice turn directly into chat history + Supabase
  const commitVoiceTurn = useCallback(
    async (userText: string, assistantText: string, engineLabel: string) => {
      let threadId = activeThreadId;
      if (!threadId) {
        threadId = crypto.randomUUID();
        const newThread: ChatThread = {
          id: threadId,
          node_id: activeProjectId,
          title: userText.slice(0, 44) || "Voice Session",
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
        engine: engineLabel,
        created_at: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, uMsg, aMsg]);
      persistMessage(uMsg);
      persistMessage(aMsg);
    },
    [activeProjectId, activeThreadId, persistMessage, supabase, user]
  );

  // CORE SEND ENGINE (Chat + Auto-Image + Auto-Video + 3D Forge + 4-Tier Search)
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
    setStatusLabel("Engaging DOOM Core...");
    persistMessage(userMsg);

    const authHeaders = await getAuthHeaders();

    // 0A. Instant 0.1-Second Native OS App Launcher & System Controls (Windows .exe / Android .apk)
    const instantCmd = matchInstantOsCommand(rawPrompt);
    if (instantCmd.matched && instantCmd.target && nativeStatus.platform !== "web") {
      setStatusLabel(`OS Fast-Lane: ${instantCmd.target}...`);
      const osRes =
        instantCmd.kind === "open_app"
          ? await nativeOpenApp(instantCmd.target)
          : await nativeSystemAction(instantCmd.target);

      const doneMsg: ChatMessage = {
        ...placeholder,
        content: osRes.ok
          ? `**Executed instantly on ${nativeStatus.platform.toUpperCase()}:** ${osRes.message}`
          : `Could not execute **${instantCmd.target}**: ${osRes.message}`,
        engine: `DOOM ${nativeStatus.platform.toUpperCase()} OS`,
        model: "0.1s Local",
      };
      setMessages((prev) => prev.map((m) => (m.id === assistantId ? doneMsg : m)));
      persistMessage(doneMsg);
      setSending(false);
      setStatusLabel("");
      return doneMsg.content;
    }

    // 0B. Autonomous Vision Cursor Control (Pilot Mode) when active on native OS
    if (pilotMode && currentAttachments.length === 0) {
      if (nativeStatus.platform === "web") {
        const infoMsg: ChatMessage = {
          ...placeholder,
          content:
            "**Cursor Control (Pilot Mode)** requires the installed **DOOM Windows (.exe)** or **DOOM Android (.apk)** app. Run the included GitHub Actions workflow in your repo to download both installers, then toggle **Pilot ON** inside the app.",
          engine: "DOOM Pilot Info",
        };
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? infoMsg : m)));
        persistMessage(infoMsg);
        setSending(false);
        setStatusLabel("");
        return infoMsg.content;
      }

      pilotAbortRef.current = false;
      setPilotRunning(true);
      setStatusLabel("Pilot Mode active...");
      const stepLog: string[] = [];

      try {
        for (let stepIdx = 0; stepIdx < 10; stepIdx++) {
          if (pilotAbortRef.current) {
            stepLog.push("Halted immediately by user kill-switch.");
            break;
          }

          setPilotStepNote(`Step ${stepIdx + 1}: Reading screen...`);
          const shot =
            nativeStatus.platform === "windows" ? await nativeCaptureScreen() : null;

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
              stepLog.push(`Stopped before risky action: ${step.thought}`);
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

          await new Promise((r) => setTimeout(r, 650));
        }

        const summary = `**DOOM OS Pilot Log (${nativeStatus.platform.toUpperCase()}):**\n${stepLog
          .map((s, i) => `${i + 1}. ${s}`)
          .join("\n")}`;
        const doneMsg: ChatMessage = {
          ...placeholder,
          content: summary,
          engine: "DOOM Vision Pilot",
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

    // 1. Media Intent (Natural Language or /img or /video)
    const mediaIntent = extractMediaIntent(rawPrompt);

    if (mediaIntent.kind === "image" && currentAttachments.length === 0) {
      setStatusLabel("Rendering FLUX image...");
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
          content: `Generated image for: **${data.promptUsed || mediaIntent.prompt}**`,
          image_url: data.imageUrl,
          engine: data.engine || "Cloud FLUX",
          model: data.storedInR2 ? "R2 Stored" : "Direct",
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
      setStatusLabel("Rendering cloud video...");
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
          content: `Generated video for: **${data.promptUsed || mediaIntent.prompt}**`,
          video_url: data.videoUrl,
          engine: data.engine || "Cloud Video",
          model: data.storedInR2 ? "R2 Stored" : "Direct",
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

    // 2. Streaming Cloud Chat + 4-Tier Live Web + Auto-Healing 3D Forge
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const activeProject = projects.find((p) => p.id === activeProjectId) || null;
    const activeProjFiles = activeProjectId ? projectFiles[activeProjectId] || [] : [];
    const currentForge = artifacts.find((a) => a.id === activeArtifactId) || null;

    let accText = "";
    let accReasoning = "";
    let metaEngine = "";
    let metaModel = "";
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
                engine: metaEngine || m.engine,
                model: metaModel || m.model,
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

      setStatusLabel(
        forgeMode
          ? "Forge Architect -> Building..."
          : searchMode === "off"
          ? "Streaming..."
          : "Verifying & streaming..."
      );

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
              setStatusLabel(`Verified via ${parsed.provider || "Web"} · Writing...`);
              scheduleFlush();
            } else if (parsed.type === "meta") {
              metaEngine = parsed.engine || metaEngine;
              metaModel = parsed.model || metaModel;
              if (typeof parsed.searchVerified === "boolean") metaVerified = parsed.searchVerified;
              setStatusLabel(`${metaEngine} · Streaming...`);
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
        cleanText || "No response received from the cloud model. Click Regenerate to retry.";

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
        engine: metaEngine || "Cloud AI",
        model: metaModel || modelRoute,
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

      if (isBrandNewThread && rawPrompt.length >= 5) {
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
            engine: metaEngine || "Cloud AI",
            model: metaModel,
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

  // 1. Boot Screen
  if (authLoading) {
    return (
      <div className="h-dvh-safe flex flex-col items-center justify-center gap-4 bg-[var(--bg-canvas)]">
        <DoomLogo size={54} thinking theme={theme} accent={accent} />
        <p className="text-xs font-mono tracking-[0.24em] uppercase text-[var(--text-muted)]">
          BOOTING {BRAND.name} CORE...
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

        <div className="relative z-10 w-full max-w-md rounded-3xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] backdrop-blur-2xl p-7 shadow-2xl space-y-6">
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
                ? "Authenticating..."
                : authMode === "signin"
                ? `Enter ${BRAND.name}`
                : "Create Private Account"}
            </button>
          </form>

          <p className="text-center text-xs text-[var(--text-muted)]">
            {authMode === "signin" ? "New here?" : "Already have an account?"}{" "}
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

  // 3. Main Liquid Aura Tactical Command Deck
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
      {/* Ambient Liquid Aura Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="liquid-aura-orb-1 absolute -left-28 -top-28 h-[520px] w-[520px] rounded-full blur-3xl" />
        <div className="liquid-aura-orb-2 absolute -bottom-36 right-[-8%] h-[560px] w-[560px] rounded-full blur-3xl" />
        <div className="liquid-aura-orb-3 absolute left-1/3 top-1/3 h-[380px] w-[380px] rounded-full blur-3xl" />
      </div>

      {/* Drag & Drop Glass Overlay */}
      {draggingFiles && (
        <div className="fixed inset-4 z-50 flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-[var(--accent)] bg-black/75 backdrop-blur-xl pointer-events-none">
          <Paperclip className="w-10 h-10 text-[var(--accent)]" />
          <p className="text-lg font-serif font-semibold">Drop PDFs, screenshots, or code into {BRAND.name}</p>
        </div>
      )}

      {/* Slide-Over Liquid Glass Command Drawer (Ctrl+K — No Generic Sidebar Clutter) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm flex"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-[330px] max-w-[90vw] h-full flex flex-col bg-[var(--bg-glass-strong)] backdrop-blur-2xl border-r border-[var(--border-glass)] shadow-2xl"
          >
            {/* Drawer Header */}
            <div className="p-4 flex items-center justify-between border-b border-[var(--border-glass)]">
              <div className="flex items-center gap-2.5">
                <DoomLogo size={32} theme={theme} accent={accent} />
                <div>
                  <div className="font-serif font-semibold tracking-wider text-base leading-none">
                    {BRAND.name}
                  </div>
                  <div className="text-[10px] font-mono tracking-[0.2em] text-[var(--accent)]">
                    {BRAND.subtitle} · v{BRAND.version}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--accent-soft)] text-[var(--text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Drawer 4-Tab Nav */}
            <div className="grid grid-cols-4 gap-1 p-2 border-b border-[var(--border-glass)] text-[11px]">
              {(
                [
                  ["chats", "Chats"],
                  ["projects", "Projects"],
                  ["memory", "Memory"],
                  ["settings", "Core"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveNav(id)}
                  className={`py-1.5 rounded-xl font-medium transition ${
                    activeNav === id
                      ? "bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border-strong)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
              {activeNav === "chats" && (
                <>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[var(--text-muted)]" />
                      <input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search chats..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs focus:outline-none focus:border-[var(--border-strong)]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => startNewChat(activeProjectId)}
                      className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-black font-semibold text-xs inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> New
                    </button>
                  </div>

                  {groupedThreads.length === 0 ? (
                    <p className="text-xs text-center text-[var(--text-muted)] py-8">
                      No conversations yet
                    </p>
                  ) : (
                    groupedThreads.map((group) => (
                      <div key={group.label}>
                        <div className="px-2 mb-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                          {group.label}
                        </div>
                        <div className="space-y-1">
                          {group.items.map((t) => (
                            <div
                              key={t.id}
                              onClick={() => {
                                setActiveThreadId(t.id);
                                setDrawerOpen(false);
                              }}
                              className={`group flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl text-xs cursor-pointer transition ${
                                activeThreadId === t.id
                                  ? "bg-[var(--accent-soft)] text-[var(--text-main)] border border-[var(--border-strong)]"
                                  : "text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-main)]"
                              }`}
                            >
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
                                  className="flex-1 bg-[var(--bg-canvas)] px-1.5 py-0.5 rounded border border-[var(--border-strong)] focus:outline-none"
                                />
                              ) : (
                                <span className="truncate flex-1">{t.title}</span>
                              )}

                              <div
                                className="hidden group-hover:flex items-center gap-0.5 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleStarThread(t)}
                                  className="p-1 rounded hover:bg-white/10"
                                  title="Star"
                                >
                                  <Star
                                    className={`w-3 h-3 ${
                                      t.starred ? "fill-amber-400 text-amber-400" : "text-[var(--text-muted)]"
                                    }`}
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingThreadId(t.id);
                                    setRenamingTitle(t.title);
                                  }}
                                  className="p-1 rounded hover:bg-white/10"
                                  title="Rename"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteThread(t.id)}
                                  className="p-1 rounded hover:bg-red-500/20 hover:text-red-400"
                                  title="Delete"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </>
              )}

              {activeNav === "projects" && (
                <div className="space-y-4">
                  <form onSubmit={handleCreateProject} className="space-y-2.5 p-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-glass)]">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent)] flex items-center gap-1.5">
                      <FolderPlus className="w-3.5 h-3.5" /> New Project Vault
                    </div>
                    <input
                      required
                      value={newProjName}
                      onChange={(e) => setNewProjName(e.target.value)}
                      placeholder="Project name (e.g. Semester Finals)"
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-glass)] text-xs focus:outline-none"
                    />
                    <input
                      value={newProjDesc}
                      onChange={(e) => setNewProjDesc(e.target.value)}
                      placeholder="Short description (optional)"
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-glass)] text-xs focus:outline-none"
                    />
                    <textarea
                      rows={3}
                      value={newProjPrompt}
                      onChange={(e) => setNewProjPrompt(e.target.value)}
                      placeholder="Custom instructions for every chat in this project..."
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-glass)] text-xs focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="w-full py-1.5 rounded-lg bg-[var(--accent)] text-black font-semibold text-xs"
                    >
                      Create Project
                    </button>
                  </form>

                  <div className="space-y-1.5">
                    {activeProjectId && (
                      <button
                        type="button"
                        onClick={() => startNewChat(null)}
                        className="w-full text-left px-3 py-2 rounded-xl text-xs text-[var(--text-muted)] hover:bg-white/5"
                      >
                        ← Switch to All General Chats
                      </button>
                    )}
                    {projects.length === 0 ? (
                      <p className="text-xs text-center text-[var(--text-muted)] py-4">
                        No projects yet. Create one above to attach PDFs & instructions.
                      </p>
                    ) : (
                      projects.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => startNewChat(p.id)}
                          className={`w-full text-left px-3 py-2.5 rounded-xl border transition ${
                            activeProjectId === p.id
                              ? "bg-[var(--accent-soft)] border-[var(--border-strong)]"
                              : "bg-[var(--bg-canvas)] border-[var(--border-glass)] hover:border-[var(--border-strong)]"
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span className="truncate">{p.name}</span>
                            <span className="text-[10px] text-[var(--accent)]">
                              {(projectFiles[p.id] || []).length} files
                            </span>
                          </div>
                          {p.description && (
                            <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                              {p.description}
                            </p>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}

              {activeNav === "memory" && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent)]">
                      Persistent Memory Vault ({memories.length})
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        value={newMemoryText}
                        onChange={(e) => setNewMemoryText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleAddMemory();
                        }}
                        placeholder="Save a persistent memory..."
                        className="flex-1 px-3 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleAddMemory}
                        className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-black font-semibold text-xs"
                      >
                        Add
                      </button>
                    </div>
                    <div className="space-y-1.5">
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

                  <div className="space-y-2 pt-3 border-t border-[var(--border-glass)]">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent)]">
                      Personal Replica Voice
                    </div>
                    <textarea
                      rows={3}
                      value={replicaVoice}
                      onChange={(e) => setReplicaVoice(e.target.value)}
                      placeholder="Describe how you write or paste 2-3 samples (used when Style = My Replica)..."
                      className="w-full p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSaveReplicaVoice}
                      className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] text-black font-semibold text-xs"
                    >
                      {replicaSavedNotice ? "Saved!" : "Save Voice"}
                    </button>
                  </div>
                </div>
              )}

              {activeNav === "settings" && (
                <div className="space-y-4">
                  {/* Live Dual-D Thinking Preview */}
                  <div className="flex items-center justify-between rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3">
                    <div className="flex items-center gap-3">
                      <DoomLogo size={42} thinking={previewThinking} theme={theme} accent={accent} />
                      <div>
                        <div className="text-xs font-semibold">Cipher Dual-D Animation</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          Counter-rotate & rejoin while thinking
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewThinking((v) => !v)}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border-glass)] text-[11px]"
                    >
                      {previewThinking ? "Pause" : "Play"}
                    </button>
                  </div>

                  {/* Native OS Controls (Windows Boot Autostart / Android Accessibility Pilot) */}
                  <div className="rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <Laptop className="w-4 h-4 text-[var(--accent)]" />
                        <span>
                          OS Runtime:{" "}
                          <span className="uppercase text-[var(--accent)]">
                            {nativeStatus.platform}
                          </span>
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                          nativeStatus.pilotReady
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-white/5 text-[var(--text-muted)]"
                        }`}
                      >
                        {nativeStatus.pilotReady ? "PILOT READY" : "WEB SHELL"}
                      </span>
                    </div>

                    {nativeStatus.platform === "windows" && (
                      <div className="flex items-center justify-between text-xs pt-1 border-t border-[var(--border-glass)]">
                        <div>
                          <div className="font-medium">Wake After Windows Restart</div>
                          <div className="text-[10px] text-[var(--text-muted)]">
                            Auto-start DOOM in System Tray · Alt+Space summons anywhere
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const next = !nativeStatus.autostartEnabled;
                            const ok = await nativeSetAutostart(next);
                            if (ok) {
                              setNativeStatus((s) => ({ ...s, autostartEnabled: next }));
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                            nativeStatus.autostartEnabled
                              ? "bg-[var(--accent)] text-black"
                              : "bg-white/10 text-[var(--text-main)]"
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
                        className="w-full py-1.5 rounded-xl bg-amber-500 text-black font-semibold text-xs"
                      >
                        Enable Android Screen-Pilot Accessibility Service
                      </button>
                    )}

                    {nativeStatus.platform === "web" && (
                      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                        Install <strong>DOOM-Windows-Setup.exe</strong> or <strong>DOOM-Android.apk</strong> (built automatically in your repo&apos;s GitHub Actions tab) to unlock boot auto-wake, 0.1s app launching, and cursor control.
                      </p>
                    )}
                  </div>

                  {/* Cloud & Anti-Hack Health Grid */}
                  {health && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[var(--accent)]">
                        <ShieldCheck className="w-3.5 h-3.5" /> Live Core Diagnostics
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 text-xs">
                        {[
                          ["Gemini Cloud & Live Voice", health.providers.gemini],
                          ["DeepSeek Fast / Pro", health.providers.deepseek],
                          ["Groq LPU & Whisper Voice", health.providers.groq],
                          ["OpenRouter Failover", health.providers.openrouter],
                          ["Serper Google Search/News", health.search.serper],
                          ["Tavily / Firecrawl / SerpApi", health.search.tavily || health.search.firecrawl || health.search.serpapi],
                          ["FLUX Images (CF / fal / Poll)", health.media.cloudflareFlux || health.media.fal || health.media.pollinations],
                          ["Cloudflare R2 Storage", health.media.r2Storage],
                          ["Upstash Anti-Spam Shield", health.security.upstashRateLimit],
                        ].map(([label, ok]) => (
                          <div
                            key={String(label)}
                            className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)]"
                          >
                            <span className="truncate">{String(label)}</span>
                            <span
                              className={`w-2 h-2 rounded-full ${
                                ok ? "bg-emerald-400" : "bg-white/20"
                              }`}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-[var(--border-glass)]">
                    <button
                      type="button"
                      onClick={handleExportBackup}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-xs"
                    >
                      <Download className="w-3.5 h-3.5" /> Backup JSON
                    </button>
                    {supabase && user && (
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/15 text-red-400 text-xs"
                      >
                        <LogOut className="w-3.5 h-3.5" /> Sign out
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Tactical Viewport + Optional Auto-Healing Forge Split */}
      <div className="relative z-10 flex-1 flex min-w-0">
        <main className="flex-1 flex flex-col min-w-0 h-full">
          {/* Floating Frosted Glass Command Header */}
          <header className="px-3 sm:px-5 pt-3 pb-2 shrink-0">
            <div className="max-w-5xl mx-auto flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[var(--bg-glass)] backdrop-blur-xl border border-[var(--border-glass)] shadow-lg">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  title="Open Command Drawer (Ctrl+K)"
                  className="p-1.5 rounded-xl hover:bg-[var(--accent-soft)] text-[var(--text-main)]"
                >
                  <Menu className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => startNewChat(activeProjectId)}
                  className="flex items-center gap-2"
                >
                  <DoomLogo size={26} thinking={sending} theme={theme} accent={accent} />
                  <span className="font-serif font-semibold tracking-wider text-sm hidden sm:inline">
                    {BRAND.name}
                  </span>
                </button>

                <select
                  value={modelRoute}
                  onChange={(e) => setModelRoute(e.target.value as ModelRoute)}
                  className="text-[11px] font-medium rounded-xl px-2.5 py-1 bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-[var(--text-main)] focus:outline-none"
                >
                  <option value="auto">Auto Route</option>
                  <option value="fast">Fast LPU</option>
                  <option value="pro">Pro Code/3D</option>
                  <option value="vision">Vision</option>
                </select>

                <button
                  type="button"
                  onClick={() => setForgeMode((f) => !f)}
                  title="Forge Mode: Architect -> Build -> Verify 3D & Interactive Apps"
                  className={`hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium border transition ${
                    forgeMode
                      ? "bg-[var(--accent)] text-black border-[var(--accent)]"
                      : "bg-[var(--bg-canvas)] text-[var(--text-muted)] border-[var(--border-glass)] hover:text-[var(--text-main)]"
                  }`}
                >
                  <Hammer className="w-3 h-3" />
                  Forge {forgeMode ? "ON" : "Mode"}
                </button>

                <button
                  type="button"
                  onClick={() => setPilotMode((p) => !p)}
                  title={
                    nativeStatus.platform === "web"
                      ? "Pilot Mode (Cursor Control & App Automation — active inside Windows .exe & Android .apk)"
                      : `Cursor Pilot Ready on ${nativeStatus.platform.toUpperCase()} (Ctrl+Shift+X emergency stop)`
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium border transition ${
                    pilotMode
                      ? "bg-amber-500 text-black border-amber-400"
                      : "bg-[var(--bg-canvas)] text-[var(--text-muted)] border-[var(--border-glass)] hover:text-[var(--text-main)]"
                  }`}
                >
                  <MousePointerClick className="w-3 h-3" />
                  <span className="hidden sm:inline">Pilot</span> {pilotMode ? "ON" : ""}
                </button>

                {activeProject && (
                  <span className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border-strong)] truncate max-w-[160px]">
                    <BookOpen className="w-3 h-3 shrink-0" />
                    {activeProject.name}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {/* Instant Core Accent Switcher (Emerald / Crimson / Cobalt) */}
                <div className="hidden sm:flex items-center gap-1 px-2 py-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)]">
                  {(
                    [
                      ["emerald", "#27BE8B", "Latverian Emerald"],
                      ["crimson", "#F43F5E", "Ultron Crimson"],
                      ["cobalt", "#38BDF8", "Arc Cobalt"],
                    ] as const
                  ).map(([id, color, label]) => (
                    <button
                      key={id}
                      type="button"
                      title={label}
                      onClick={() => {
                        setTheme("dark");
                        setAccent(id);
                      }}
                      className={`w-3.5 h-3.5 rounded-full transition ${
                        accent === id && theme === "dark" ? "ring-2 ring-white scale-110" : "opacity-65 hover:opacity-100"
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setWakeWordOn((w) => !w)}
                  title="Toggle hands-free Hey DOOM wake word"
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] border transition ${
                    wakeWordOn
                      ? "bg-[var(--accent-soft)] border-[var(--border-strong)] text-[var(--accent)]"
                      : "bg-[var(--bg-canvas)] border-[var(--border-glass)] text-[var(--text-muted)]"
                  }`}
                >
                  <Radio className={`w-3 h-3 ${wakeWordOn ? "animate-pulse" : ""}`} />
                  <span className="hidden md:inline">Hey DOOM</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
                  title="Toggle Light/Dark Mode"
                  className="p-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                >
                  {theme === "dark" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveNav("settings");
                    setDrawerOpen(true);
                  }}
                  title="Core Settings & Diagnostics"
                  className="p-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>

                {artifacts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setStudioOpen((s) => !s)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition ${
                      studioOpen
                        ? "bg-[var(--accent)] text-black border-[var(--accent)]"
                        : "bg-[var(--bg-canvas)] text-[var(--accent)] border-[var(--border-strong)]"
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Forge ({artifacts.length})
                  </button>
                )}
              </div>
            </div>
          </header>

          {/* Active Project Knowledge Vault Strip */}
          {activeProject && (
            <div className="px-4 py-1.5 shrink-0">
              <div className="max-w-3xl mx-auto px-3 py-1.5 rounded-xl bg-[var(--bg-glass)] border border-[var(--border-glass)] flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 overflow-x-auto">
                  <span className="text-[var(--accent)] font-mono text-[10px] uppercase shrink-0">
                    {activeProject.name} Vault:
                  </span>
                  {activeProjFiles.length === 0 ? (
                    <span className="text-[var(--text-muted)] italic">No PDFs attached</span>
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
                <label className="shrink-0 cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Plus className="w-3 h-3" /> Add PDF
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.txt,.md,.json,.ts,.tsx,.js,.py,.csv"
                    className="hidden"
                    onChange={(e) => handleUploadProjectFile(activeProject.id, e.target.files)}
                  />
                </label>
              </div>
            </div>
          )}

          {/* Conversation Viewport */}
          <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
            {messages.length === 0 ? (
              <div className="max-w-2xl mx-auto h-full flex flex-col items-center justify-center text-center gap-6 py-8">
                {/* Interactive Glowing DOOM Core Orb */}
                <button
                  type="button"
                  onClick={() => setJarvisOpen(true)}
                  title="Tap Core to launch Jarvis Live Voice"
                  className="relative group focus:outline-none"
                >
                  <span
                    className="absolute -inset-6 rounded-full blur-2xl opacity-75 group-hover:opacity-100 transition"
                    style={{ background: "radial-gradient(circle, var(--accent-glow) 0%, transparent 72%)" }}
                  />
                  <DoomLogo size={76} thinking theme={theme} accent={accent} className="relative z-10" />
                </button>

                <div className="space-y-1.5">
                  <h2 className="text-3xl font-serif font-semibold tracking-wide">
                    {BRAND.name} <span className="text-[var(--accent)]">APEX</span>
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-md mx-auto">
                    Tap the Core for real-time Jarvis Voice, or command 3D Forge, live search, PDFs, FLUX images &amp; video below.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full mt-1">
                  {[
                    {
                      icon: Layers,
                      title: "3D WebGL Forge Studio",
                      sub: "Auto-healing Three.js scene with OrbitControls",
                      prompt:
                        "Build an interactive 3D Three.js plasma core & orbiting rings showcase with starfield, HUD controls, and OrbitControls in the Forge Studio.",
                    },
                    {
                      icon: Globe,
                      title: "4-Tier Verified News",
                      sub: "Live Google Search + News citations",
                      prompt: "Tell me today's top 5 AI and technology news headlines with live sources.",
                    },
                    {
                      icon: ImageIcon,
                      title: "FLUX Cloud Image",
                      sub: "Fast 4-step studio image generation",
                      prompt: "/img futuristic obsidian and emerald glass citadel at twilight, 8k photorealistic",
                    },
                    {
                      icon: Video,
                      title: "Cloud AI Video",
                      sub: "Generate motion clips via /video",
                      prompt: "/video glowing emerald energy waves flowing over dark obsidian cliffs at night",
                    },
                  ].map((card) => (
                    <button
                      key={card.title}
                      type="button"
                      onClick={() => sendMessage(card.prompt)}
                      className="text-left p-3.5 rounded-2xl bg-[var(--bg-glass)] backdrop-blur-xl border border-[var(--border-glass)] hover:border-[var(--border-strong)] transition group"
                    >
                      <div className="flex items-center gap-2 text-sm font-semibold group-hover:text-[var(--accent)] transition">
                        <card.icon className="w-4 h-4 text-[var(--accent)]" />
                        {card.title}
                      </div>
                      <p className="text-xs text-[var(--text-muted)] mt-1">{card.sub}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="max-w-3xl mx-auto space-y-6 pb-6">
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
                        <div className="mt-1">
                          <DoomLogo size={28} thinking={isLastAssistant && sending} theme={theme} accent={accent} />
                        </div>
                      )}

                      <div
                        className={`min-w-0 ${
                          isUser
                            ? "max-w-[85%] rounded-2xl px-4 py-3 bg-[var(--bg-user-pill)] border border-[var(--border-glass)] backdrop-blur-lg"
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
                                  <span>Reasoning trace</span>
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
                                  alt="DOOM generated visual"
                                  className="max-w-full max-h-[460px] object-contain"
                                />
                                <a
                                  href={msg.image_url}
                                  download={`doom-image-${Date.now()}.jpg`}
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
                                {msg.engine && (
                                  <span className="font-mono px-2 py-0.5 rounded bg-[var(--bg-glass)] border border-[var(--border-glass)]">
                                    {msg.engine}
                                  </span>
                                )}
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

          {/* Floating Liquid Aura Command Dock */}
          <div className="px-3 sm:px-5 pb-4 pt-1 shrink-0">
            <div className="max-w-3xl mx-auto rounded-3xl border border-[var(--border-glass)] focus-within:border-[var(--border-strong)] bg-[var(--bg-glass-strong)] backdrop-blur-2xl shadow-2xl transition relative">
              {vaultOpen && (
                <div className="absolute bottom-full left-0 mb-2 w-72 rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass-strong)] backdrop-blur-2xl shadow-2xl p-2 z-20 space-y-1">
                  <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-[var(--accent)]">
                    DOOM Prompt Vault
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
                <div className="px-4 pt-3 flex flex-wrap gap-2">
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
                placeholder="Ask DOOM anything, say 'draw a...', drop a PDF, or tap Talk for Jarvis Voice..."
                className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:outline-none max-h-[180px]"
              />

              <div className="px-3 pb-2.5 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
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
                    title="Attach PDF, screenshot, or code"
                    className="p-1.5 rounded-xl hover:bg-[var(--accent-soft)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setVaultOpen((v) => !v)}
                    title="Prompt Vault"
                    className="p-1.5 rounded-xl hover:bg-[var(--accent-soft)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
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
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Web: {searchMode}
                  </button>

                  <select
                    value={writingStyle}
                    onChange={(e) => setWritingStyle(e.target.value as WritingStyle)}
                    className="text-[11px] rounded-xl px-2 py-1 bg-transparent border border-[var(--border-glass)] text-[var(--text-muted)] focus:outline-none"
                  >
                    <option value="default">Default</option>
                    <option value="concise">Concise</option>
                    <option value="explanatory">Explanatory</option>
                    <option value="formal">Formal</option>
                    <option value="replica">My Replica</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleDictation}
                    title="Live streaming dictation"
                    className={`p-2 rounded-xl transition ${
                      listening
                        ? "bg-red-500/20 text-red-400 animate-pulse"
                        : "hover:bg-[var(--accent-soft)] text-[var(--text-muted)]"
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
                      title="Send message"
                    >
                      <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setJarvisOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent)] hover:brightness-110 text-black font-semibold text-xs transition"
                      title="Launch DOOM Jarvis Live Voice"
                    >
                      <AudioLines className="w-3.5 h-3.5" />
                      <span>Talk</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="max-w-3xl mx-auto mt-1.5 px-3 flex items-center justify-between text-[10px] text-[var(--text-muted)]">
              <span>
                {messages.length} msgs · Ctrl+K Command Drawer · Ctrl+V Screenshot Vision
              </span>
              <span>Anti-Hack Shield &amp; 4-Tier Verification Active</span>
            </div>
          </div>
        </main>

        {/* Side-by-Side Auto-Healing Forge Studio */}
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

      {/* Full-Screen Jarvis Live Voice Overlay (Gemini Live + Grounded Groq Fallback) */}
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
        onGroundedTurn={(text) => sendMessage(text)}
        getAuthHeaders={getAuthHeaders}
      />

      {/* Live Floating OS Pilot Kill-Switch Banner */}
      {pilotRunning && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-amber-500 text-black shadow-2xl border border-amber-300">
          <MousePointerClick className="w-4 h-4 animate-bounce shrink-0" />
          <span className="text-xs font-semibold max-w-[300px] truncate">
            {pilotStepNote || "DOOM Pilot controlling screen..."}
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
            <h3 className="text-base font-semibold">Report AI Output</h3>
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
