"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Command,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderKanban,
  FolderPlus,
  Globe,
  Layers,
  LogOut,
  Maximize2,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  Mic,
  MicOff,
  Minimize2,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
  Square,
  Star,
  Sun,
  Trash2,
  Upload,
  Wand2,
  Wrench,
  X,
} from "lucide-react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { extractTextFromPdfFile, resizeImageToDataUrl } from "@/lib/pdfExtract";
import { VirusLogo } from "@/components/VirusLogos";
import { RichMessageBody } from "@/components/RichMessageBody";
import {
  ArtifactPreview,
  buildStandaloneHtmlForNewTab,
} from "@/components/ArtifactPreview";
import type {
  ChatMessage,
  ForgeArtifact,
  HealthStatus,
  MemoryItem,
  NodeFile,
  NodeSpace,
  PendingDocFile,
  PromptTemplate,
  RouteMode,
  SearchSource,
  ThemeMode,
  Thread,
  WritingStyle,
} from "@/lib/types";

type ActiveView = "chat" | "projects" | "artifacts" | "vault" | "memory";

const STYLE_LABELS: Record<WritingStyle, string> = {
  default: "Normal",
  concise: "Concise",
  explanatory: "Explanatory",
  formal: "Formal",
  replica: "My Replica",
};

const DEFAULT_PROMPTS: PromptTemplate[] = [
  {
    id: "pt-fix",
    title: "Debug & Refactor Code",
    tag: "CODE",
    prompt:
      "Identify the root cause of any bug or bottleneck in this code, explain it concisely, and provide the clean refactored version:\n\n```\n[paste code here]\n```",
  },
  {
    id: "pt-react",
    title: "Interactive React Artifact",
    tag: "REACT",
    prompt:
      "Build a clean interactive SaaS Runway & Burn-Rate Calculator in <forge title=\"Runway Calculator\" type=\"react\"> with sliders for cash in bank, monthly revenue, monthly burn, and growth rate, plus a live visual bar chart.",
  },
  {
    id: "pt-diagram",
    title: "Architecture Flowchart",
    tag: "MERMAID",
    prompt:
      "Create a clear Mermaid.js system architecture flowchart in <forge title=\"Hybrid Architecture\" type=\"mermaid\"> showing how V.I.R.U.S. routes requests across Vercel, Supabase, local RTX GPU, and OpenRouter Cloud.",
  },
  {
    id: "pt-explain",
    title: "First-Principles Breakdown",
    tag: "STUDY",
    prompt:
      "Break down this concept from first principles with clear structure, a worked example, and key edge cases:\n\nTopic: ",
  },
  {
    id: "pt-draft",
    title: "Executive Email Draft",
    tag: "WRITING",
    prompt:
      "Draft a concise, high-signal email under 110 words. Direct, natural tone with zero filler. Context & recipient: ",
  },
];

function parseAssistantOutput(raw: string): {
  content: string;
  reasoning: string | null;
  forgeArtifact: ForgeArtifact | null;
} {
  let reasoning: string | null = null;
  let text = raw || "";

  const thinkMatch = text.match(/<think>([\s\S]*?)<\/think>/i);
  if (thinkMatch) {
    reasoning = thinkMatch[1].trim();
    text = text.replace(/<think>[\s\S]*?<\/think>/i, "").trim();
  } else if (text.includes("<think>")) {
    const idx = text.indexOf("<think>");
    reasoning = text.slice(idx + 7).trim();
    text = text.slice(0, idx).trim();
  }

  let forgeArtifact: ForgeArtifact | null = null;
  const forgeRegex =
    /<forge\s+title="([^"]+)"\s+type="(html|react|svg|markdown|csv|code|mermaid)"(?:\s+lang="([^"]+)")?>([\s\S]*?)<\/forge>/i;
  const forgeMatch = text.match(forgeRegex);
  if (forgeMatch) {
    forgeArtifact = {
      id: `art-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: forgeMatch[1].trim(),
      type: forgeMatch[2].toLowerCase() as ForgeArtifact["type"],
      language: forgeMatch[3]?.trim() || undefined,
      content: forgeMatch[4].trim(),
      version: 1,
    };
    text = text.replace(forgeRegex, "").trim();
    if (!text) {
      text = `Created **${forgeArtifact.title}** in Artifacts.`;
    }
  }

  return { content: text, reasoning, forgeArtifact };
}

function groupThreadsByDate(list: Thread[]): { label: string; items: Thread[] }[] {
  const starred: Thread[] = [];
  const today: Thread[] = [];
  const yesterday: Thread[] = [];
  const week: Thread[] = [];
  const older: Thread[] = [];

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 24 * 60 * 60 * 1000;
  const startOfYesterday = startOfToday - oneDay;
  const startOfWeek = startOfToday - 7 * oneDay;

  for (const t of list) {
    if (t.is_starred) {
      starred.push(t);
      continue;
    }
    const ts = new Date(t.updated_at || t.created_at || Date.now()).getTime();
    if (ts >= startOfToday) today.push(t);
    else if (ts >= startOfYesterday) yesterday.push(t);
    else if (ts >= startOfWeek) week.push(t);
    else older.push(t);
  }

  const groups: { label: string; items: Thread[] }[] = [];
  if (starred.length) groups.push({ label: "Starred", items: starred });
  if (today.length) groups.push({ label: "Today", items: today });
  if (yesterday.length) groups.push({ label: "Yesterday", items: yesterday });
  if (week.length) groups.push({ label: "Previous 7 days", items: week });
  if (older.length) groups.push({ label: "Older", items: older });
  return groups;
}

function isGenericGreeting(text: string): boolean {
  const t = text.trim().toLowerCase().replace(/[!.,?]+$/g, "");
  return t.length <= 12 && /^(hi|hey|hello|yo|sup|hola|namaste|test|testing)$/.test(t);
}

export default function VirusApp() {
  const supabase = getSupabase();

  // Auth state (Google OAuth + Allowlist)
  const [authChecked, setAuthChecked] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [localOnlyMode, setLocalOnlyMode] = useState(!isSupabaseConfigured);
  const [showPasswordLogin, setShowPasswordLogin] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Theme & Personal Replica Profile
  const [themeMode, setThemeMode] = useState<ThemeMode>("dark");
  const [replicaProfile, setReplicaProfile] = useState<string>("");
  const [replicaMemoryId, setReplicaMemoryId] = useState<string | null>(null);
  const [replicaSaved, setReplicaSaved] = useState(false);
  const [activeView, setActiveView] = useState<ActiveView>("chat");

  // Workspace State (Zero pre-made projects)
  const [projects, setProjects] = useState<NodeSpace[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [projectFiles, setProjectFiles] = useState<NodeFile[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [promptVault, setPromptVault] = useState<PromptTemplate[]>(DEFAULT_PROMPTS);

  // Controls & Routing
  const [routeMode, setRouteMode] = useState<RouteMode>("auto");
  const [writingStyle, setWritingStyle] = useState<WritingStyle>("default");
  const [extendedThinking, setExtendedThinking] = useState(true);
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [toolsEnabled, setToolsEnabled] = useState(false);

  // Claude `+` Composer Dropdown Menu State
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [styleSubmenuOpen, setStyleSubmenuOpen] = useState(false);

  // Health & Settings
  const [health, setHealth] = useState<HealthStatus>({
    localOnline: false,
    localModel: "Qwen3.5-4B-GGUF-Q4_K_M",
    imageModel: "SDXL-Turbo",
    cloudConfigured: false,
    tavilyConfigured: false,
    webSearchReady: true,
    composioConfigured: false,
    vramCapGb: 6,
    availableLocalModels: [],
    latencyMs: null,
    bridgeHost: "desktop-ae0lq8e.tailb2d5c7.ts.net",
    checkedAt: "",
  });
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Panels, Sidebar, Modals & Inline Renaming
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [renamingThreadId, setRenamingThreadId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [forgeOpen, setForgeOpen] = useState(false);
  const [forgeExpanded, setForgeExpanded] = useState(false);
  const [forgeTab, setForgeTab] = useState<"preview" | "code">("preview");
  const [forgeHistory, setForgeHistory] = useState<ForgeArtifact[]>([]);
  const [activeForgeIdx, setActiveForgeIdx] = useState(0);
  const [iterateInput, setIterateInput] = useState("");
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [artifactCopied, setArtifactCopied] = useState(false);

  // Composer, Vision, Attached Docs, Drag-and-Drop, Error Recovery & Streaming
  const [input, setInput] = useState("");
  const [pendingImages, setPendingImages] = useState<string[]>([]);
  const [pendingDocs, setPendingDocs] = useState<PendingDocFile[]>([]);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [recoverablePrompt, setRecoverablePrompt] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [listening, setListening] = useState(false);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState("");

  // Create Project / Memory / Prompt Forms
  const [newMemory, setNewMemory] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDesc, setNewProjectDesc] = useState("");
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [editingDirective, setEditingDirective] = useState(false);
  const [directiveDraft, setDirectiveDraft] = useState("");
  const [newPromptTitle, setNewPromptTitle] = useState("");
  const [newPromptTag, setNewPromptTag] = useState("CUSTOM");
  const [newPromptText, setNewPromptText] = useState("");

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const projectFileInputRef = useRef<HTMLInputElement>(null);
  const composerFileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;
  const activeForge = forgeHistory[activeForgeIdx] || null;
  const groupedThreads = useMemo(() => groupThreadsByDate(threads), [threads]);

  const visibleProjectThreads = useMemo(() => {
    if (!activeProjectId) return [];
    return threads.filter((t) => t.node_id === activeProjectId);
  }, [threads, activeProjectId]);

  const activeContextFilesCount = (activeProject ? projectFiles.length : 0) + pendingDocs.length;
  const contextMessagesCount = Math.min(messages.length, 16);

  // Auto-grow composer textarea smoothly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 208)}px`;
  }, [input]);

  // Close `+` dropdown on outside click
  useEffect(() => {
    if (!plusMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setPlusMenuOpen(false);
        setStyleSubmenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [plusMenuOpen]);

  // Load saved preferences
  useEffect(() => {
    const savedTheme = window.localStorage.getItem("virus_theme") as ThemeMode | null;
    if (savedTheme === "light" || savedTheme === "dark") setThemeMode(savedTheme);

    const savedReplica = window.localStorage.getItem("virus_replica_profile");
    if (savedReplica) setReplicaProfile(savedReplica);

    try {
      const savedPrompts = window.localStorage.getItem("virus_prompt_vault");
      if (savedPrompts) {
        const parsed = JSON.parse(savedPrompts) as PromptTemplate[];
        if (Array.isArray(parsed) && parsed.length > 0) setPromptVault(parsed);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === "dark") root.classList.add("dark");
    else root.classList.remove("dark");
    window.localStorage.setItem("virus_theme", themeMode);
  }, [themeMode]);

  async function saveReplicaProfile() {
    const trimmed = replicaProfile.trim();
    window.localStorage.setItem("virus_replica_profile", trimmed);

    if (!localOnlyMode && supabase && userId) {
      if (replicaMemoryId) {
        if (trimmed) {
          await supabase.from("memories").update({ content: trimmed }).eq("id", replicaMemoryId);
        } else {
          await supabase.from("memories").delete().eq("id", replicaMemoryId);
          setReplicaMemoryId(null);
        }
      } else if (trimmed) {
        const { data } = await supabase
          .from("memories")
          .insert({ user_id: userId, content: trimmed, category: "replica_voice" })
          .select("*")
          .single();
        if (data) setReplicaMemoryId((data as MemoryItem).id);
      }
    }
    setReplicaSaved(true);
    setTimeout(() => setReplicaSaved(false), 1800);
  }

  // Global keyboard shortcuts (Ctrl+K, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
        setSettingsOpen(false);
        setShowNewProjectModal(false);
        setPlusMenuOpen(false);
        setStyleSubmenuOpen(false);
        setRenamingThreadId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Poll health
  const checkHealth = async () => {
    setCheckingHealth(true);
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (res.ok) {
        const data: HealthStatus = await res.json();
        setHealth(data);
      }
    } catch {
      // ignore
    } finally {
      setCheckingHealth(false);
    }
  };

  useEffect(() => {
    checkHealth();
    const interval = setInterval(checkHealth, 30000);
    return () => clearInterval(interval);
  }, []);

  // Auth listener + server-side ALLOWED_EMAILS check
  useEffect(() => {
    if (typeof window !== "undefined") {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const queryParams = new URLSearchParams(window.location.search);
      const oauthErr =
        hashParams.get("error_description") ||
        queryParams.get("error_description") ||
        hashParams.get("error") ||
        queryParams.get("error");
      if (oauthErr) {
        setAuthError(decodeURIComponent(oauthErr.replace(/\+/g, " ")));
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }

    if (!supabase) {
      setLocalOnlyMode(true);
      setAuthChecked(true);
      initCleanLocalWorkspace();
      return;
    }

    let active = true;

    async function applyVerifiedSession(
      session: { user: { id: string; email?: string }; access_token: string } | null
    ) {
      if (!active) return;
      if (!session?.user) {
        setUserId(null);
        setUserEmail(null);
        setAccessToken(null);
        setAuthChecked(true);
        return;
      }

      try {
        const res = await fetch("/api/auth/verify", {
          method: "GET",
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: "no-store",
        });
        const check = (await res.json()) as { allowed?: boolean; reason?: string };
        if (!active) return;

        if (!res.ok || !check.allowed) {
          await supabase?.auth.signOut();
          setUserId(null);
          setUserEmail(null);
          setAccessToken(null);
          setAuthError(
            check.reason ||
              "Access restricted. This private workspace is limited to authorized Google accounts."
          );
          setAuthChecked(true);
          return;
        }
      } catch {
        // Allow session if transient network hiccup; API routes still enforce ALLOWED_EMAILS
      }

      setAuthError(null);
      setUserId(session.user.id);
      setUserEmail(session.user.email || null);
      setAccessToken(session.access_token);
      setAuthChecked(true);
    }

    supabase.auth.getSession().then(({ data }) => {
      applyVerifiedSession(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      applyVerifiedSession(session);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (userId && supabase && !localOnlyMode) {
      loadSupabaseWorkspace(userId);
    }
  }, [userId, localOnlyMode]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  function initCleanLocalWorkspace() {
    setProjects([]);
    setActiveProjectId(null);
    const initialThread: Thread = {
      id: `local-thread-${Date.now()}`,
      node_id: null,
      title: "New chat",
      is_starred: false,
      updated_at: new Date().toISOString(),
    };
    setThreads([initialThread]);
    setActiveThreadId(initialThread.id);
    setMessages([]);
    setMemories([]);
  }

  async function loadSupabaseWorkspace(uid: string) {
    if (!supabase) return;

    const [{ data: projData }, { data: threadData }, { data: memData }] = await Promise.all([
      supabase
        .from("nodes")
        .select("*")
        .eq("user_id", uid)
        .order("created_at", { ascending: false }),
      supabase
        .from("threads")
        .select("*")
        .eq("user_id", uid)
        .order("updated_at", { ascending: false }),
      supabase
        .from("memories")
        .select("*")
        .eq("user_id", uid)
        .order("created_at", { ascending: false }),
    ]);

    setProjects((projData as NodeSpace[]) || []);
    const allMems = (memData as MemoryItem[]) || [];
    const voiceMem = allMems.find((m) => m.category === "replica_voice");
    if (voiceMem) {
      setReplicaProfile(voiceMem.content);
      setReplicaMemoryId(voiceMem.id);
    } else {
      setReplicaProfile("");
      setReplicaMemoryId(null);
    }
    setMemories(allMems.filter((m) => m.category !== "replica_voice"));

    const threadList = (threadData as Thread[]) || [];
    setThreads(threadList);

    if (threadList.length > 0) {
      const latest = threadList[0];
      setActiveThreadId(latest.id);
      setActiveProjectId(latest.node_id || null);
      if (latest.node_id) await loadProjectFiles(latest.node_id);
      else setProjectFiles([]);
      await loadMessages(latest.id);
    } else {
      await createNewThread(null, uid);
    }
  }

  async function loadProjectFiles(projectId: string) {
    if (localOnlyMode || !supabase) return;
    const { data } = await supabase
      .from("node_files")
      .select("*")
      .eq("node_id", projectId)
      .order("created_at", { ascending: false });
    setProjectFiles((data as NodeFile[]) || []);
  }

  async function loadMessages(threadId: string) {
    if (localOnlyMode || !supabase) return;
    const { data } = await supabase
      .from("messages")
      .select("*")
      .eq("thread_id", threadId)
      .order("created_at", { ascending: true });
    const list = (data as ChatMessage[]) || [];
    setMessages(list);

    const artifacts = list
      .map((m) => m.forge_artifact)
      .filter((a): a is ForgeArtifact => Boolean(a));
    setForgeHistory(artifacts);
    setActiveForgeIdx(Math.max(0, artifacts.length - 1));
  }

  // Safe Supabase message insert: saves sources/attachments/tools_used, falls back gracefully if older schema
  async function persistMessageToSupabase(row: Record<string, unknown>) {
    if (localOnlyMode || !supabase || !userId) return;
    const { error } = await supabase.from("messages").insert(row);
    if (error) {
      // Fallback for databases that haven't run the v3.2 ALTER TABLE yet
      const coreRow = {
        user_id: row.user_id,
        thread_id: row.thread_id,
        role: row.role,
        content: row.content,
        reasoning: row.reasoning ?? null,
        engine: row.engine ?? null,
        model: row.model ?? null,
        image_url: row.image_url ?? null,
        forge_artifact: row.forge_artifact ?? null,
      };
      await supabase.from("messages").insert(coreRow);
    }
  }

  async function createNewThread(projectId: string | null = null, uid = userId) {
    setActiveView("chat");
    setActiveProjectId(projectId);
    setPendingDocs([]);
    setPendingImages([]);
    setRecoverablePrompt(null);
    if (!projectId) setProjectFiles([]);
    else await loadProjectFiles(projectId);

    if (localOnlyMode || !supabase || !uid) {
      const nt: Thread = {
        id: `local-thread-${Date.now()}`,
        node_id: projectId,
        title: "New chat",
        is_starred: false,
        updated_at: new Date().toISOString(),
      };
      setThreads((prev) => [nt, ...prev]);
      setActiveThreadId(nt.id);
      setMessages([]);
      setForgeHistory([]);
      setForgeOpen(false);
      setTimeout(() => textareaRef.current?.focus(), 60);
      return;
    }

    const { data, error } = await supabase
      .from("threads")
      .insert({ user_id: uid, node_id: projectId, title: "New chat" })
      .select("*")
      .single();

    if (data && !error) {
      const created = data as Thread;
      setThreads((prev) => [created, ...prev]);
      setActiveThreadId(created.id);
      setMessages([]);
      setForgeHistory([]);
      setForgeOpen(false);
      setTimeout(() => textareaRef.current?.focus(), 60);
    }
  }

  async function toggleStarThread(thread: Thread, e: React.MouseEvent) {
    e.stopPropagation();
    const nextVal = !thread.is_starred;
    setThreads((prev) =>
      prev.map((t) => (t.id === thread.id ? { ...t, is_starred: nextVal } : t))
    );
    if (!localOnlyMode && supabase) {
      await supabase.from("threads").update({ is_starred: nextVal }).eq("id", thread.id);
    }
  }

  async function saveThreadRename(threadId: string) {
    const clean = renameDraft.trim();
    setRenamingThreadId(null);
    if (!clean) return;
    setThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, title: clean } : t)));
    if (!localOnlyMode && supabase) {
      await supabase.from("threads").update({ title: clean }).eq("id", threadId);
    }
  }

  async function deleteThread(threadId: string, e: React.MouseEvent) {
    e.stopPropagation();
    const remaining = threads.filter((t) => t.id !== threadId);
    setThreads(remaining);
    if (!localOnlyMode && supabase) {
      await supabase.from("threads").delete().eq("id", threadId);
    }
    if (activeThreadId === threadId) {
      if (remaining.length > 0) {
        const next = remaining[0];
        setActiveThreadId(next.id);
        setActiveProjectId(next.node_id || null);
        if (next.node_id) await loadProjectFiles(next.node_id);
        else setProjectFiles([]);
        await loadMessages(next.id);
      } else {
        await createNewThread(null, userId);
      }
    }
  }

  async function maybeAutoTitleThread(
    threadId: string,
    userText: string,
    assistantText: string
  ) {
    const current = threads.find((t) => t.id === threadId);
    const currentTitle = (current?.title || "New chat").trim();
    const needsTitle =
      currentTitle === "New chat" || isGenericGreeting(currentTitle);

    if (!needsTitle || isGenericGreeting(userText)) return;

    try {
      const res = await fetch("/api/title", {
        method: "POST",
        headers: buildApiHeaders(),
        body: JSON.stringify({
          userMessage: userText,
          assistantMessage: assistantText,
        }),
      });
      if (!res.ok) return;
      const data = await res.json();
      const newTitle = (data?.title || "").trim();
      if (!newTitle || newTitle === "New chat") return;

      const nowIso = new Date().toISOString();
      setThreads((prev) =>
        prev.map((t) =>
          t.id === threadId ? { ...t, title: newTitle, updated_at: nowIso } : t
        )
      );
      if (!localOnlyMode && supabase) {
        await supabase
          .from("threads")
          .update({ title: newTitle, updated_at: nowIso })
          .eq("id", threadId);
      }
    } catch {
      // keep existing title silently
    }
  }

  async function createProject() {
    if (!newProjectName.trim()) return;
    const slug = newProjectName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const payload = {
      name: newProjectName.trim(),
      slug,
      description:
        newProjectDesc.trim() ||
        "Dedicated workspace with custom instructions and knowledge files.",
      system_prompt: `You are working inside the "${newProjectName.trim()}" project. Use any attached project knowledge files and keep responses focused and accurate.`,
    };

    if (localOnlyMode || !supabase || !userId) {
      const created: NodeSpace = { ...payload, id: `local-proj-${Date.now()}` };
      setProjects((prev) => [created, ...prev]);
      setActiveProjectId(created.id);
      setProjectFiles([]);
      setNewProjectName("");
      setNewProjectDesc("");
      setShowNewProjectModal(false);
      setActiveView("projects");
      return;
    }

    const { data } = await supabase
      .from("nodes")
      .insert({ ...payload, user_id: userId })
      .select("*")
      .single();

    if (data) {
      const created = data as NodeSpace;
      setProjects((prev) => [created, ...prev]);
      setActiveProjectId(created.id);
      setProjectFiles([]);
      setNewProjectName("");
      setNewProjectDesc("");
      setShowNewProjectModal(false);
      setActiveView("projects");
    }
  }

  async function deleteProject(projectId: string, e: React.MouseEvent) {
    e.stopPropagation();
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
      setProjectFiles([]);
    }
    if (!localOnlyMode && supabase) {
      await supabase.from("nodes").delete().eq("id", projectId);
    }
  }

  function buildApiHeaders(): Record<string, string> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
    return headers;
  }

  async function handleGoogleSignIn() {
    if (!supabase) return;
    setAuthError(null);
    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin,
          queryParams: {
            prompt: "select_account",
          },
        },
      });
      if (error) {
        setAuthError(error.message);
        setAuthLoading(false);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Could not start Google sign-in.");
      setAuthLoading(false);
    }
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setAuthError(null);
    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: authEmail.trim(),
        password: authPassword,
      });
      if (error) setAuthError(error.message);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSignOut() {
    if (supabase) await supabase.auth.signOut();
    setUserId(null);
    setUserEmail(null);
    setAccessToken(null);
    setMessages([]);
  }

  // Unified file processor for Composer (`+` menu & drag-and-drop): handles images, PDFs, text/code
  async function ingestComposerFiles(files: File[]) {
    if (!files.length) return;
    setUploadingFile(true);
    try {
      for (const file of files) {
        if (file.type.startsWith("image/")) {
          if (pendingImages.length < 3) {
            const dataUrl = await resizeImageToDataUrl(file, 1024);
            setPendingImages((prev) => [...prev.slice(0, 2), dataUrl]);
          }
          continue;
        }

        const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
        const maxSize = isPdf ? 10 * 1024 * 1024 : 512 * 1024;
        if (file.size > maxSize) {
          alert(`${file.name} exceeds limit (${isPdf ? "10 MB for PDF" : "512 KB for text/code"}).`);
          continue;
        }
        const text = isPdf ? await extractTextFromPdfFile(file) : await file.text();
        setPendingDocs((prev) => [
          ...prev.slice(0, 4),
          {
            id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            content: text,
            size_bytes: file.size,
          },
        ]);
      }
    } finally {
      setUploadingFile(false);
      textareaRef.current?.focus();
    }
  }

  // Project Knowledge Uploads
  async function handleProjectFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files;
    if (!fileList || !activeProjectId) return;
    setUploadingFile(true);

    try {
      for (const file of Array.from(fileList)) {
        const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
        const maxSize = isPdf ? 10 * 1024 * 1024 : 512 * 1024;
        if (file.size > maxSize) {
          alert(`${file.name} exceeds limit (${isPdf ? "10 MB for PDF" : "512 KB for text/code"}).`);
          continue;
        }

        const text = isPdf ? await extractTextFromPdfFile(file) : await file.text();
        if (localOnlyMode || !supabase || !userId) {
          const nf: NodeFile = {
            id: `file-${Date.now()}-${Math.random()}`,
            node_id: activeProjectId,
            name: file.name,
            content: text,
            size_bytes: file.size,
          };
          setProjectFiles((prev) => [nf, ...prev]);
        } else {
          const { data } = await supabase
            .from("node_files")
            .insert({
              user_id: userId,
              node_id: activeProjectId,
              name: file.name,
              content: text,
              size_bytes: file.size,
            })
            .select("*")
            .single();
          if (data) setProjectFiles((prev) => [data as NodeFile, ...prev]);
        }
      }
    } finally {
      setUploadingFile(false);
      e.target.value = "";
    }
  }

  async function deleteProjectFile(id: string) {
    setProjectFiles((prev) => prev.filter((f) => f.id !== id));
    if (!localOnlyMode && supabase) {
      await supabase.from("node_files").delete().eq("id", id);
    }
  }

  function handleComposerPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = Array.from(e.clipboardData?.items || []);
    const pastedFiles: File[] = [];
    for (const item of items) {
      if (item.kind === "file") {
        const f = item.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      ingestComposerFiles(pastedFiles);
    }
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    if (!isDraggingOver) setIsDraggingOver(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDraggingOver(false);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDraggingOver(false);
    const dropped = Array.from(e.dataTransfer?.files || []);
    if (dropped.length > 0) {
      ingestComposerFiles(dropped);
    }
  }

  async function addMemory() {
    if (!newMemory.trim()) return;
    if (localOnlyMode || !supabase || !userId) {
      setMemories((prev) => [
        { id: `mem-${Date.now()}`, content: newMemory.trim(), category: "user" },
        ...prev,
      ]);
      setNewMemory("");
      return;
    }
    const { data } = await supabase
      .from("memories")
      .insert({ user_id: userId, content: newMemory.trim(), category: "user" })
      .select("*")
      .single();
    if (data) setMemories((prev) => [data as MemoryItem, ...prev]);
    setNewMemory("");
  }

  async function deleteMemory(id: string) {
    setMemories((prev) => prev.filter((m) => m.id !== id));
    if (!localOnlyMode && supabase) {
      await supabase.from("memories").delete().eq("id", id);
    }
  }

  function addCustomPrompt() {
    if (!newPromptTitle.trim() || !newPromptText.trim()) return;
    const next: PromptTemplate[] = [
      {
        id: `pt-${Date.now()}`,
        title: newPromptTitle.trim(),
        tag: (newPromptTag.trim() || "CUSTOM").toUpperCase(),
        prompt: newPromptText.trim(),
        custom: true,
      },
      ...promptVault,
    ];
    setPromptVault(next);
    window.localStorage.setItem("virus_prompt_vault", JSON.stringify(next));
    setNewPromptTitle("");
    setNewPromptText("");
  }

  function deletePromptTemplate(id: string) {
    const next = promptVault.filter((p) => p.id !== id);
    setPromptVault(next);
    window.localStorage.setItem("virus_prompt_vault", JSON.stringify(next));
  }

  async function saveDirective() {
    if (!activeProject) return;
    setProjects((prev) =>
      prev.map((p) => (p.id === activeProject.id ? { ...p, system_prompt: directiveDraft } : p))
    );
    setEditingDirective(false);
    if (!localOnlyMode && supabase) {
      await supabase
        .from("nodes")
        .update({ system_prompt: directiveDraft })
        .eq("id", activeProject.id);
    }
  }

  function startVoiceDictation() {
    const SpeechRecognitionCtor =
      typeof window !== "undefined"
        ? (window as unknown as Record<string, unknown>).SpeechRecognition ||
          (window as unknown as Record<string, unknown>).webkitSpeechRecognition
        : null;

    if (!SpeechRecognitionCtor) {
      alert("Voice dictation works in Chrome, Edge, and Safari.");
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognition = new (SpeechRecognitionCtor as any)();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    setListening(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
      setListening(false);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  }

  function stopStreaming() {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setSending(false);
    }
  }

  async function sendPrompt(
    overrideText?: string,
    iterateForge = false,
    historyOverride?: ChatMessage[],
    overrideImages?: string[]
  ) {
    const text = (overrideText ?? input).trim();
    const attachedImgs = overrideImages ?? (overrideText ? [] : pendingImages);
    const attachedDocs = overrideText ? [] : pendingDocs;
    if ((!text && attachedImgs.length === 0 && attachedDocs.length === 0) || sending) return;

    let targetThreadId = activeThreadId;
    if (!targetThreadId) {
      const fallbackId = `local-thread-${Date.now()}`;
      setThreads((prev) => [
        {
          id: fallbackId,
          node_id: activeProjectId,
          title: "New chat",
          is_starred: false,
          updated_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      setActiveThreadId(fallbackId);
      targetThreadId = fallbackId;
    }

    setActiveView("chat");
    setPlusMenuOpen(false);
    setStyleSubmenuOpen(false);
    setRecoverablePrompt(null);
    setSending(true);

    if (!overrideText) {
      setInput("");
      setPendingImages([]);
      setPendingDocs([]);
    }
    if (iterateForge) setIterateInput("");

    const docLabel =
      attachedDocs.length > 0
        ? `\n\n[Attached: ${attachedDocs.map((d) => d.name).join(", ")}]`
        : "";
    const finalUserText = (text || "Analyze the attached file(s).") + docLabel;

    const baseHistory = historyOverride ?? messages;
    const userMsg: ChatMessage = {
      id: `msg-u-${Date.now()}`,
      thread_id: targetThreadId,
      role: "user",
      content: finalUserText,
      attachments: attachedImgs.length > 0 ? attachedImgs : undefined,
      created_at: new Date().toISOString(),
    };

    const nextMessages = [...baseHistory, userMsg];
    setMessages(nextMessages);

    if (!localOnlyMode && supabase && userId && !historyOverride) {
      await persistMessageToSupabase({
        user_id: userId,
        thread_id: targetThreadId,
        role: "user",
        content: userMsg.content,
        attachments: userMsg.attachments ?? null,
      });

      const nowIso = new Date().toISOString();
      await supabase.from("threads").update({ updated_at: nowIso }).eq("id", targetThreadId);
      setThreads((prev) =>
        prev.map((t) => (t.id === targetThreadId ? { ...t, updated_at: nowIso } : t))
      );
    }

    // Local /img generation
    if (text.toLowerCase().startsWith("/img ")) {
      try {
        const imgPrompt = text.slice(5).trim();
        const res = await fetch("/api/image", {
          method: "POST",
          headers: buildApiHeaders(),
          body: JSON.stringify({ prompt: imgPrompt }),
        });
        const data = await res.json();

        if (!res.ok) {
          setRecoverablePrompt(text);
        }

        const assistantMsg: ChatMessage = {
          id: `msg-a-${Date.now()}`,
          thread_id: targetThreadId,
          role: "assistant",
          content: res.ok
            ? `Generated locally (${data.resolution}) via **${data.model}**:\n> ${imgPrompt}`
            : `**Image Engine:** ${data.error}`,
          engine: "image",
          model: data.model || health.imageModel,
          image_url: res.ok ? data.imageUrl : null,
          created_at: new Date().toISOString(),
        };

        setMessages((prev) => [...prev, assistantMsg]);
        await persistMessageToSupabase({
          user_id: userId,
          thread_id: targetThreadId,
          role: "assistant",
          content: assistantMsg.content,
          engine: assistantMsg.engine,
          model: assistantMsg.model,
          image_url: assistantMsg.image_url,
        });
        if (res.ok) {
          maybeAutoTitleThread(targetThreadId, text, assistantMsg.content);
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : "Image request failed";
        setRecoverablePrompt(text);
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            thread_id: targetThreadId,
            role: "assistant",
            content: `**Connection Error:** ${errMsg}`,
          },
        ]);
      } finally {
        setSending(false);
        setTimeout(() => textareaRef.current?.focus(), 60);
      }
      return;
    }

    // Real-time SSE Streaming Chat
    const assistantId = `msg-a-${Date.now()}`;
    const placeholder: ChatMessage = {
      id: assistantId,
      thread_id: targetThreadId,
      role: "assistant",
      content: "",
      reasoning: null,
      engine: null,
      model: null,
      route_reason: null,
      sources: [],
      tools_used: [],
      forge_artifact: null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, placeholder]);

    const controller = new AbortController();
    abortRef.current = controller;

    let accText = "";
    let accReasoning = "";
    let metaEngine: ChatMessage["engine"] = null;
    let metaModel: string | null = null;
    let metaReason: string | null = null;
    let metaSources: SearchSource[] = [];
    let metaTools: string[] = [];

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: buildApiHeaders(),
        signal: controller.signal,
        body: JSON.stringify({
          messages: nextMessages.map((m) => ({
            role: m.role,
            content: m.content,
            images: m.attachments,
          })),
          mode: routeMode,
          style: writingStyle,
          extendedThinking,
          webSearch: webSearchEnabled,
          toolsEnabled,
          systemPrompt: activeProject?.system_prompt || "",
          replicaProfile,
          files: activeProject
            ? projectFiles.map((f) => ({ name: f.name, content: f.content }))
            : [],
          attachedFiles: attachedDocs.map((d) => ({ name: d.name, content: d.content })),
          memories: memories.map((m) => m.content),
          existingForge: iterateForge && activeForge ? activeForge : null,
        }),
      });

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        const errText = `**Error:** ${errJson.error || "Request failed"}`;
        setRecoverablePrompt(text);
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: errText } : m))
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr) continue;

          try {
            const ev = JSON.parse(payloadStr);
            if (ev.type === "meta") {
              metaEngine = ev.engine || null;
              metaModel = ev.model || null;
              metaReason = ev.routeReason || null;
              metaSources = Array.isArray(ev.sources) ? ev.sources : [];
              metaTools = Array.isArray(ev.toolsUsed) ? ev.toolsUsed : [];
            } else if (ev.type === "model" && ev.model) {
              metaModel = ev.model;
            } else if (ev.type === "reasoning" && typeof ev.text === "string") {
              accReasoning += ev.text;
            } else if (ev.type === "delta" && typeof ev.text === "string") {
              accText += ev.text;
            } else if (ev.type === "error" && ev.message) {
              accText += `\n\n**Notice:** ${ev.message}`;
              setRecoverablePrompt(text);
            }

            const liveParsed = parseAssistantOutput(accText);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: liveParsed.content,
                      reasoning: accReasoning || liveParsed.reasoning,
                      engine: metaEngine,
                      model: metaModel,
                      route_reason: metaReason,
                      sources: metaSources,
                      tools_used: metaTools,
                      forge_artifact: liveParsed.forgeArtifact,
                    }
                  : m
              )
            );
          } catch {
            // ignore
          }
        }
      }

      const finalParsed = parseAssistantOutput(accText);
      const finalArtifact = finalParsed.forgeArtifact;
      if (finalArtifact && iterateForge && activeForge) {
        finalArtifact.version = (activeForge.version || 1) + 1;
      }

      const finalReasoning = accReasoning || finalParsed.reasoning;
      const finalContent =
        finalParsed.content ||
        (finalArtifact ? `Created **${finalArtifact.title}** in Artifacts.` : "Done.");

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: finalContent,
                reasoning: finalReasoning,
                engine: metaEngine,
                model: metaModel,
                route_reason: metaReason,
                sources: metaSources,
                tools_used: metaTools,
                forge_artifact: finalArtifact,
              }
            : m
        )
      );

      if (finalArtifact) {
        setForgeHistory((prev) => {
          const updated = [...prev, finalArtifact];
          setActiveForgeIdx(updated.length - 1);
          return updated;
        });
        setForgeOpen(true);
        setForgeTab("preview");
      }

      await persistMessageToSupabase({
        user_id: userId,
        thread_id: targetThreadId,
        role: "assistant",
        content: finalContent,
        reasoning: finalReasoning,
        engine: metaEngine,
        model: metaModel,
        route_reason: metaReason,
        sources: metaSources.length ? metaSources : null,
        tools_used: metaTools.length ? metaTools : null,
        forge_artifact: finalArtifact,
      });

      maybeAutoTitleThread(targetThreadId, text, finalContent);
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        if (!accText.trim()) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: "*Generation stopped.*" } : m
            )
          );
        }
      } else {
        const errMsg = err instanceof Error ? err.message : "Network error";
        setRecoverablePrompt(text);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: `**Connection Error:** ${errMsg}` } : m
          )
        );
      }
    } finally {
      abortRef.current = null;
      setSending(false);
      setTimeout(() => textareaRef.current?.focus(), 60);
    }
  }

  function regenerateLastResponse() {
    if (sending || messages.length < 2) return;
    const lastUserIdx = [...messages].map((m) => m.role).lastIndexOf("user");
    if (lastUserIdx < 0) return;
    const targetMsg = messages[lastUserIdx];
    const priorHistory = messages.slice(0, lastUserIdx);
    sendPrompt(targetMsg.content, false, priorHistory, targetMsg.attachments || []);
  }

  function submitEditedMessage(msgIndex: number) {
    if (!editingDraft.trim() || sending) return;
    const targetMsg = messages[msgIndex];
    const priorHistory = messages.slice(0, msgIndex);
    setEditingMsgId(null);
    sendPrompt(editingDraft.trim(), false, priorHistory, targetMsg.attachments || []);
  }

  function exportForge(format: "html" | "jsx" | "svg" | "md" | "csv" | "doc" | "mmd" | "txt") {
    if (!activeForge) return;
    const safeName = activeForge.title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    let mime = "text/plain;charset=utf-8";
    let body = activeForge.content;
    if (format === "html") mime = "text/html;charset=utf-8";
    if (format === "svg") mime = "image/svg+xml;charset=utf-8";
    if (format === "csv") mime = "text/csv;charset=utf-8";
    if (format === "doc") {
      mime = "application/msword";
      body = `<html><body style="font-family:Calibri,sans-serif;padding:24px;"><h1>${activeForge.title}</h1><pre style="white-space:pre-wrap;font-family:inherit;">${activeForge.content}</pre></body></html>`;
    }
    const blob = new Blob([body], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeName}-v${activeForge.version}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function openArtifactInNewTab() {
    if (!activeForge) return;
    const html = buildStandaloneHtmlForNewTab(activeForge, themeMode);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  const filteredCmdThreads = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return threads.slice(0, 5);
    return threads.filter((t) => t.title.toLowerCase().includes(q)).slice(0, 6);
  }, [threads, cmdQuery]);

  const filteredCmdPrompts = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return promptVault.slice(0, 4);
    return promptVault
      .filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.tag.toLowerCase().includes(q) ||
          p.prompt.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [promptVault, cmdQuery]);

  if (!authChecked) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--bg-main)] text-[var(--text-main)]">
        <div className="flex items-center gap-3 text-sm">
          <VirusLogo size={28} animated />
          <span className="text-[var(--text-muted)]">Loading V.I.R.U.S...</span>
        </div>
      </div>
    );
  }

  if (!localOnlyMode && !userId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-main)] p-4">
        <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-7 shadow-sm">
          <div className="mb-6 flex flex-col items-center text-center">
            <VirusLogo size={44} className="mb-3" />
            <h1 className="font-claude-serif text-2xl font-medium tracking-tight text-[var(--text-main)]">
              V.I.R.U.S.
            </h1>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Private hybrid workspace · Authorized accounts only
            </p>
          </div>

          {authError && (
            <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs leading-relaxed text-rose-400">
              {authError}
            </div>
          )}

          <button
            type="button"
            disabled={authLoading}
            onClick={handleGoogleSignIn}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-main)] px-4 py-2.5 text-sm font-medium text-[var(--text-main)] transition hover:bg-[var(--bg-elevated)] disabled:opacity-50"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            <span>{authLoading ? "Connecting to Google..." : "Continue with Google"}</span>
          </button>

          {showPasswordLogin && (
            <form onSubmit={handleAuthSubmit} className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="you@gmail.com"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3.5 py-2 text-sm text-[var(--text-main)] outline-none focus:border-[var(--border-strong)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3.5 py-2 text-sm text-[var(--text-main)] outline-none focus:border-[var(--border-strong)]"
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full rounded-xl bg-[#D97757] py-2 text-sm font-medium text-white transition hover:bg-[#C46343] disabled:opacity-50"
              >
                {authLoading ? "Signing in..." : "Sign in"}
              </button>
            </form>
          )}

          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={() => setShowPasswordLogin((prev) => !prev)}
              className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-main)]"
            >
              {showPasswordLogin ? "Hide password sign-in" : "Sign in with password instead"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Exact Claude-style Composer with `+` Dropdown Popover
  const composerBlock = (
    <div className="mx-auto w-full max-w-3xl">
      {/* Error Recovery Banner */}
      {recoverablePrompt && (
        <div className="mb-2 flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-500">
          <span className="truncate pr-2">Last prompt didn&apos;t complete cleanly.</span>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setInput(recoverablePrompt);
                setRecoverablePrompt(null);
                setTimeout(() => textareaRef.current?.focus(), 40);
              }}
              className="font-medium underline hover:opacity-80"
            >
              Restore prompt
            </button>
            <button
              type="button"
              onClick={() => setRecoverablePrompt(null)}
              className="opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="relative rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-3 shadow-sm transition focus-within:border-[var(--text-muted)]">
        {/* Pending Images & Extracted Document Chips */}
        {(pendingImages.length > 0 || pendingDocs.length > 0) && (
          <div className="mb-2.5 flex flex-wrap gap-2">
            {pendingImages.map((src, i) => (
              <div
                key={`img-${i}`}
                className="group relative h-16 w-16 overflow-hidden rounded-xl border border-[var(--border-subtle)]"
              >
                <img src={src} alt="Attached" className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => setPendingImages((prev) => prev.filter((_, idx) => idx !== i))}
                  className="absolute right-1 top-1 rounded-full bg-black/75 p-0.5 text-white hover:bg-rose-500"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
            {pendingDocs.map((doc) => (
              <div
                key={doc.id}
                className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2.5 py-1.5 text-xs"
              >
                <FileText className="h-3.5 w-3.5 text-[#D97757]" />
                <span className="max-w-[160px] truncate font-medium">{doc.name}</span>
                <button
                  type="button"
                  onClick={() => setPendingDocs((prev) => prev.filter((d) => d.id !== doc.id))}
                  className="text-[var(--text-muted)] hover:text-rose-400"
                >
                  <X className="h-3 w-3" />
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
          onPaste={handleComposerPaste}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              sendPrompt();
            }
          }}
          placeholder={
            activeProject
              ? `Reply to ${activeProject.name}...`
              : "How can I help you today?"
          }
          className="min-h-[44px] max-h-52 w-full resize-none bg-transparent text-[15px] leading-relaxed text-[var(--text-main)] placeholder-[var(--text-muted)] outline-none"
        />

        {/* Unified Hidden File Picker (Photos, PDFs, Code, Text) */}
        <input
          ref={composerFileInputRef}
          type="file"
          multiple
          accept="image/*,.pdf,.txt,.md,.csv,.json,.js,.ts,.tsx,.py,.cpp,.c,.java,.html,.css,.sql"
          onChange={(e) => {
            if (e.target.files) ingestComposerFiles(Array.from(e.target.files));
            e.target.value = "";
          }}
          className="hidden"
        />

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-0.5">
          {/* Left Side: Exact Claude `+` Dropdown Button + Compact Active Pills */}
          <div className="relative flex flex-wrap items-center gap-1.5" ref={plusMenuRef}>
            <button
              type="button"
              onClick={() => {
                setPlusMenuOpen((prev) => !prev);
                setStyleSubmenuOpen(false);
              }}
              title="Add files, search, thinking, tools & style"
              className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                plusMenuOpen
                  ? "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-main)]"
                  : "border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
              }`}
            >
              <Plus className={`h-4 w-4 transition-transform ${plusMenuOpen ? "rotate-45" : ""}`} />
            </button>

            {/* Claude `+` Floating Popover Menu */}
            {plusMenuOpen && (
              <div className="absolute bottom-11 left-0 z-50 w-64 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-1.5 text-xs shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    composerFileInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                >
                  <Paperclip className="h-4 w-4 text-[var(--text-muted)]" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">Add files or photos</div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      Images, PDFs, code · or Ctrl+V
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setActiveView("projects");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                >
                  <FolderKanban className="h-4 w-4 text-[var(--text-muted)]" />
                  <span>Add to project</span>
                </button>

                <div className="my-1 border-t border-[var(--border-subtle)]" />

                {/* Web Search Switch */}
                <button
                  type="button"
                  onClick={() => setWebSearchEnabled(!webSearchEnabled)}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-[var(--bg-elevated)]"
                >
                  <span className="flex items-center gap-2.5 text-[var(--text-main)]">
                    <Globe className="h-4 w-4 text-[var(--text-muted)]" />
                    Web search
                  </span>
                  <span
                    className={`flex h-4 w-7 items-center rounded-full p-0.5 transition ${
                      webSearchEnabled ? "bg-[#D97757]" : "bg-[var(--border-strong)]"
                    }`}
                  >
                    <span
                      className={`h-3 w-3 rounded-full bg-white transition-transform ${
                        webSearchEnabled ? "translate-x-3" : "translate-x-0"
                      }`}
                    />
                  </span>
                </button>

                {/* Extended Thinking Switch */}
                <button
                  type="button"
                  onClick={() => setExtendedThinking(!extendedThinking)}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-[var(--bg-elevated)]"
                >
                  <span className="flex items-center gap-2.5 text-[var(--text-main)]">
                    <Clock className="h-4 w-4 text-[var(--text-muted)]" />
                    Extended thinking
                  </span>
                  <span
                    className={`flex h-4 w-7 items-center rounded-full p-0.5 transition ${
                      extendedThinking ? "bg-[#D97757]" : "bg-[var(--border-strong)]"
                    }`}
                  >
                    <span
                      className={`h-3 w-3 rounded-full bg-white transition-transform ${
                        extendedThinking ? "translate-x-3" : "translate-x-0"
                      }`}
                    />
                  </span>
                </button>

                {/* Tools / Connectors Switch */}
                <button
                  type="button"
                  onClick={() => setToolsEnabled(!toolsEnabled)}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-[var(--bg-elevated)]"
                >
                  <span className="flex items-center gap-2.5 text-[var(--text-main)]">
                    <Wrench className="h-4 w-4 text-[var(--text-muted)]" />
                    Connectors &amp; tools
                  </span>
                  <span
                    className={`flex h-4 w-7 items-center rounded-full p-0.5 transition ${
                      toolsEnabled ? "bg-[#D97757]" : "bg-[var(--border-strong)]"
                    }`}
                  >
                    <span
                      className={`h-3 w-3 rounded-full bg-white transition-transform ${
                        toolsEnabled ? "translate-x-3" : "translate-x-0"
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setInput("/img ");
                    setTimeout(() => textareaRef.current?.focus(), 40);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                >
                  <Wand2 className="h-4 w-4 text-[var(--text-muted)]" />
                  <span>Generate image (/img)</span>
                </button>

                <div className="my-1 border-t border-[var(--border-subtle)]" />

                {/* Use Style Submenu */}
                <button
                  type="button"
                  onClick={() => setStyleSubmenuOpen(!styleSubmenuOpen)}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                >
                  <span className="flex items-center gap-2.5">
                    <Sparkles className="h-4 w-4 text-[var(--text-muted)]" />
                    Use style
                  </span>
                  <span className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                    {STYLE_LABELS[writingStyle]}
                    <ChevronRight
                      className={`h-3.5 w-3.5 transition-transform ${
                        styleSubmenuOpen ? "rotate-90" : ""
                      }`}
                    />
                  </span>
                </button>

                {styleSubmenuOpen && (
                  <div className="mt-1 space-y-0.5 rounded-xl bg-[var(--bg-main)] p-1">
                    {(Object.keys(STYLE_LABELS) as WritingStyle[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setWritingStyle(st);
                          setStyleSubmenuOpen(false);
                          setPlusMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] hover:bg-[var(--bg-elevated)]"
                      >
                        <span>{STYLE_LABELS[st]}</span>
                        {writingStyle === st && <Check className="h-3.5 w-3.5 text-[#D97757]" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Quiet Active Feature Chips (Just like Claude!) */}
            {extendedThinking && (
              <button
                type="button"
                onClick={() => setExtendedThinking(false)}
                title="Extended thinking enabled — click to turn off"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-main)] hover:border-[var(--border-strong)]"
              >
                <Clock className="h-3 w-3 text-[#D97757]" />
                <span>Thinking</span>
              </button>
            )}
            {webSearchEnabled && (
              <button
                type="button"
                onClick={() => setWebSearchEnabled(false)}
                title="Web search enabled — click to turn off"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-main)] hover:border-[var(--border-strong)]"
              >
                <Globe className="h-3 w-3 text-[#D97757]" />
                <span>Search</span>
                <X className="h-3 w-3 opacity-60" />
              </button>
            )}
            {toolsEnabled && (
              <button
                type="button"
                onClick={() => setToolsEnabled(false)}
                title="Tools enabled — click to turn off"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-main)] hover:border-[var(--border-strong)]"
              >
                <Wrench className="h-3 w-3 text-[#D97757]" />
                <span>Tools</span>
                <X className="h-3 w-3 opacity-60" />
              </button>
            )}
            {writingStyle !== "default" && (
              <button
                type="button"
                onClick={() => setWritingStyle("default")}
                title="Custom writing style — click to reset to Normal"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-main)] hover:border-[var(--border-strong)]"
              >
                <span>{STYLE_LABELS[writingStyle]}</span>
                <X className="h-3 w-3 opacity-60" />
              </button>
            )}
          </div>

          {/* Right Side: Clean Model Selector + Mic + Send/Stop */}
          <div className="flex items-center gap-1.5">
            <select
              value={routeMode}
              onChange={(e) => setRouteMode(e.target.value as RouteMode)}
              title="Model routing"
              className="rounded-lg bg-transparent px-2 py-1 text-xs font-medium text-[var(--text-muted)] outline-none hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
            >
              <option value="auto" className="bg-[var(--bg-card)]">
                Auto
              </option>
              <option value="local" className="bg-[var(--bg-card)]">
                Qwen 4B (Local)
              </option>
              <option value="cloud" className="bg-[var(--bg-card)]">
                Cloud
              </option>
              <option value="pro" className="bg-[var(--bg-card)]">
                Pro
              </option>
            </select>

            <button
              type="button"
              onClick={startVoiceDictation}
              title="Voice input"
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
                listening
                  ? "animate-pulse bg-rose-500/15 text-rose-400"
                  : "text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            {sending ? (
              <button
                type="button"
                onClick={stopStreaming}
                title="Stop generating"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--text-main)] text-[var(--bg-main)] transition opacity-90 hover:opacity-100"
              >
                <Square className="h-3 w-3 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => sendPrompt()}
                disabled={!input.trim() && pendingImages.length === 0 && pendingDocs.length === 0}
                title="Send"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#D97757] text-white transition hover:bg-[#C46343] disabled:opacity-30"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Subtle Context Indicator */}
      {(messages.length > 0 || activeContextFilesCount > 0 || uploadingFile) && (
        <div className="mt-1.5 flex items-center justify-between px-1 text-[10.5px] text-[var(--text-muted)]">
          <span>
            {uploadingFile
              ? "Extracting file text..."
              : messages.length > 16
              ? `Context window: latest 16 of ${messages.length} messages`
              : `Context: ${contextMessagesCount}/16 msgs`}
            {activeContextFilesCount > 0 ? ` · ${activeContextFilesCount} file${activeContextFilesCount > 1 ? "s" : ""}` : ""}
          </span>
          <span className="hidden sm:inline opacity-75">
            Drop images, PDFs, or code anywhere
          </span>
        </div>
      )}
    </div>
  );

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex h-[100dvh] w-full overflow-hidden bg-[var(--bg-main)] text-[var(--text-main)]"
    >
      {/* DRAG-AND-DROP OVERLAY */}
      {isDraggingOver && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs">
          <div className="flex flex-col items-center rounded-2xl border-2 border-dashed border-[#D97757] bg-[var(--bg-card)] px-10 py-8 text-center shadow-2xl">
            <Upload className="mb-3 h-8 w-8 text-[#D97757]" />
            <div className="text-sm font-semibold">Drop files to attach</div>
            <div className="mt-1 text-xs text-[var(--text-muted)]">
              Screenshots (Vision), PDFs, notes, CSV, or code files
            </div>
          </div>
        </div>
      )}

      {/* CREATE NEW PROJECT MODAL */}
      {showNewProjectModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={() => setShowNewProjectModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-claude-serif text-lg font-medium">Create a project</h3>
              <button
                onClick={() => setShowNewProjectModal(false)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-4 text-xs text-[var(--text-muted)]">
              Projects keep dedicated instructions, PDFs, and chats grouped together.
            </p>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                  Project name
                </label>
                <input
                  autoFocus
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && createProject()}
                  placeholder="e.g. Semester Notes, Product Roadmap..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3.5 py-2 text-sm outline-none focus:border-[var(--border-strong)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                  Description (optional)
                </label>
                <input
                  value={newProjectDesc}
                  onChange={(e) => setNewProjectDesc(e.target.value)}
                  placeholder="What are you working on in this project?"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3.5 py-2 text-sm outline-none focus:border-[var(--border-strong)]"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setShowNewProjectModal(false)}
                className="rounded-xl px-4 py-2 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"
              >
                Cancel
              </button>
              <button
                onClick={createProject}
                disabled={!newProjectName.trim()}
                className="rounded-xl bg-[#D97757] px-4 py-2 text-xs font-medium text-white hover:bg-[#C46343] disabled:opacity-40"
              >
                Create project
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CTRL+K COMMAND PALETTE */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 p-4 pt-20 backdrop-blur-xs"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3">
              <Search className="h-4 w-4 text-[var(--text-muted)]" />
              <input
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Search chats, projects, or prompts..."
                className="flex-1 bg-transparent text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] outline-none"
              />
              <kbd className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                ESC
              </kbd>
            </div>

            <div className="max-h-80 overflow-y-auto p-2 text-xs">
              <button
                onClick={() => {
                  createNewThread(null);
                  setCmdOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-elevated)]"
              >
                <MessageSquarePlus className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span>New chat</span>
              </button>
              <button
                onClick={() => {
                  setShowNewProjectModal(true);
                  setCmdOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-elevated)]"
              >
                <FolderPlus className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span>New project</span>
              </button>
              <button
                onClick={() => {
                  setThemeMode(themeMode === "dark" ? "light" : "dark");
                  setCmdOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-elevated)]"
              >
                {themeMode === "dark" ? (
                  <Sun className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                ) : (
                  <Moon className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                )}
                <span>Switch to {themeMode === "dark" ? "Light" : "Dark"} mode</span>
              </button>

              {filteredCmdThreads.length > 0 && (
                <>
                  <div className="mt-2 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Recent chats
                  </div>
                  {filteredCmdThreads.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => {
                        setActiveThreadId(t.id);
                        setActiveProjectId(t.node_id || null);
                        loadMessages(t.id);
                        setActiveView("chat");
                        setCmdOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-elevated)]"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      <span className="truncate">{t.title}</span>
                    </button>
                  ))}
                </>
              )}

              {filteredCmdPrompts.length > 0 && (
                <>
                  <div className="mt-2 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Prompt Vault
                  </div>
                  {filteredCmdPrompts.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        setInput(p.prompt);
                        setActiveView("chat");
                        setCmdOpen(false);
                        setTimeout(() => textareaRef.current?.focus(), 60);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-elevated)]"
                    >
                      <span className="truncate">{p.title}</span>
                      <span className="text-[10px] text-[var(--text-muted)]">{p.tag}</span>
                    </button>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS & CONNECTION STATUS MODAL */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <VirusLogo size={28} />
                <h3 className="text-sm font-semibold">Settings &amp; Hybrid Status</h3>
              </div>
              <button
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3.5">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="font-medium text-[var(--text-main)]">Compute Bridge</span>
                  <button
                    onClick={checkHealth}
                    className="flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  >
                    <RefreshCw className={`h-3 w-3 ${checkingHealth ? "animate-spin" : ""}`} />
                    Refresh
                  </button>
                </div>
                <div className="space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-muted)]">Local GPU (Lemonade)</span>
                    <span className="font-medium">
                      {health.localOnline
                        ? `Connected${health.latencyMs ? ` (${health.latencyMs}ms)` : ""}`
                        : "Offline — using Cloud"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-muted)]">Local Models</span>
                    <span className="font-mono text-[10px]">
                      {health.localModel} · {health.imageModel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-muted)]">Cloud Fallback (OpenRouter)</span>
                    <span className="font-medium">
                      {health.cloudConfigured ? "Configured" : "Not configured"}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-2 font-medium text-[var(--text-main)]">Appearance</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setThemeMode("light")}
                    className={`flex items-center justify-center gap-2 rounded-xl border py-2 font-medium transition ${
                      themeMode === "light"
                        ? "border-[var(--text-main)] bg-[var(--bg-elevated)] text-[var(--text-main)]"
                        : "border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]/50"
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5" /> Light
                  </button>
                  <button
                    onClick={() => setThemeMode("dark")}
                    className={`flex items-center justify-center gap-2 rounded-xl border py-2 font-medium transition ${
                      themeMode === "dark"
                        ? "border-[var(--text-main)] bg-[var(--bg-elevated)] text-[var(--text-main)]"
                        : "border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]/50"
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" /> Dark
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-medium text-[var(--text-main)]">
                    Personal Replica Voice
                  </span>
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    Private to this account
                  </span>
                </div>
                <p className="mb-2 text-[11px] text-[var(--text-muted)]">
                  Describe how you speak, write emails, or sign off—or paste 2–3 short samples. Used whenever you select <strong>Use style → Personal</strong>.
                </p>
                <textarea
                  rows={4}
                  value={replicaProfile}
                  onChange={(e) => setReplicaProfile(e.target.value)}
                  placeholder="e.g. Direct, warm, crisp sentences. Avoid jargon and corporate fluff. Use short bullet points for action items..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--border-strong)]"
                />
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    Synced privately to your Supabase account
                  </span>
                  <button
                    type="button"
                    onClick={saveReplicaProfile}
                    className="rounded-lg bg-[#D97757] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#C46343]"
                  >
                    {replicaSaved ? "Saved" : "Save Replica"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* COLLAPSIBLE CLAUDE-STYLE LEFT SIDEBAR */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-all duration-200 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        } ${desktopSidebarOpen ? "lg:static lg:translate-x-0" : "lg:hidden"}`}
      >
        <div className="flex items-center justify-between px-4 py-3.5">
          <button
            onClick={() => {
              setActiveProjectId(null);
              setProjectFiles([]);
              setActiveView("chat");
            }}
            className="flex items-center gap-2.5 text-left"
          >
            <VirusLogo size={26} />
            <span className="font-claude-serif text-base font-medium tracking-tight text-[var(--text-main)]">
              V.I.R.U.S.
            </span>
          </button>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setDesktopSidebarOpen(false)}
              title="Collapse sidebar"
              className="hidden rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)] lg:block"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
            <button
              onClick={() => setSidebarOpen(false)}
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* New Chat + Search */}
        <div className="space-y-1.5 px-3 pb-3">
          <button
            onClick={() => {
              createNewThread(null);
              setSidebarOpen(false);
            }}
            className="flex w-full items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium text-[var(--text-main)] shadow-2xs transition hover:bg-[var(--bg-elevated)]"
          >
            <MessageSquarePlus className="h-4 w-4 text-[#D97757]" />
            New chat
          </button>

          <button
            onClick={() => setCmdOpen(true)}
            className="flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-xs text-[var(--text-muted)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5" /> Search
            </span>
            <span className="flex items-center gap-0.5 text-[10px] opacity-70">
              <Command className="h-2.5 w-2.5" />K
            </span>
          </button>
        </div>

        {/* Primary Nav */}
        <nav className="space-y-0.5 px-3 pb-3">
          {(
            [
              { id: "chat", label: "Chats", icon: MessageSquare },
              { id: "projects", label: "Projects", icon: FolderKanban, count: projects.length },
              { id: "artifacts", label: "Artifacts", icon: Layers, count: forgeHistory.length },
              { id: "vault", label: "Prompt Vault", icon: BookOpen },
              { id: "memory", label: "Memory", icon: Brain, count: memories.length },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveView(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-[var(--bg-elevated)] text-[var(--text-main)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-main)]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {"count" in item && item.count > 0 && (
                  <span className="text-[10px] text-[var(--text-muted)]">{item.count}</span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Date-Grouped, Starred & Renamable Chats */}
        <div className="flex-1 overflow-y-auto border-t border-[var(--border-subtle)] px-3 py-3">
          <div className="space-y-4">
            {groupedThreads.map((group) => (
              <div key={group.label}>
                <div className="mb-1 px-2 text-[10.5px] font-medium text-[var(--text-muted)]">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((t) => {
                    const isRenaming = renamingThreadId === t.id;
                    return (
                      <div
                        key={t.id}
                        onClick={() => {
                          if (isRenaming) return;
                          setActiveThreadId(t.id);
                          setActiveProjectId(t.node_id || null);
                          if (t.node_id) loadProjectFiles(t.node_id);
                          else setProjectFiles([]);
                          loadMessages(t.id);
                          setActiveView("chat");
                          setSidebarOpen(false);
                        }}
                        className={`group flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-xs transition ${
                          t.id === activeThreadId && activeView === "chat"
                            ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-main)]"
                            : "text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-main)]"
                        }`}
                      >
                        {isRenaming ? (
                          <input
                            autoFocus
                            value={renameDraft}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => saveThreadRename(t.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") saveThreadRename(t.id);
                              if (e.key === "Escape") setRenamingThreadId(null);
                            }}
                            className="w-full rounded bg-[var(--bg-main)] px-1.5 py-0.5 text-xs text-[var(--text-main)] outline-none ring-1 ring-[#D97757]"
                          />
                        ) : (
                          <>
                            <span className="truncate pr-1.5">{t.title}</span>
                            <div className="flex shrink-0 items-center gap-1 opacity-0 transition group-hover:opacity-100">
                              <button
                                onClick={(e) => toggleStarThread(t, e)}
                                title={t.is_starred ? "Unstar" : "Star chat"}
                                className={`hover:text-amber-400 ${
                                  t.is_starred ? "text-amber-400" : ""
                                }`}
                              >
                                <Star
                                  className={`h-3 w-3 ${t.is_starred ? "fill-current" : ""}`}
                                />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRenamingThreadId(t.id);
                                  setRenameDraft(t.title);
                                }}
                                title="Rename"
                                className="hover:text-[var(--text-main)]"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                onClick={(e) => deleteThread(t.id, e)}
                                title="Delete"
                                className="hover:text-rose-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer Controls */}
        <div className="border-t border-[var(--border-subtle)] p-3">
          <div className="flex items-center justify-between gap-1.5">
            <button
              onClick={() => setThemeMode(themeMode === "dark" ? "light" : "dark")}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] py-1.5 text-xs font-medium text-[var(--text-main)] transition hover:bg-[var(--bg-elevated)]"
            >
              {themeMode === "dark" ? (
                <>
                  <Sun className="h-3.5 w-3.5" /> Light
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" /> Dark
                </>
              )}
            </button>
            <button
              onClick={() => setSettingsOpen(true)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] py-1.5 text-xs font-medium text-[var(--text-main)] transition hover:bg-[var(--bg-elevated)]"
            >
              <Sliders className="h-3.5 w-3.5" /> Settings
            </button>
          </div>

          {!localOnlyMode && (
            <div className="mt-2.5 flex items-center justify-between px-1 text-[11px] text-[var(--text-muted)]">
              <span className="truncate">{userEmail}</span>
              <button
                onClick={handleSignOut}
                title="Sign out"
                className="rounded p-1 hover:bg-[var(--bg-elevated)] hover:text-rose-400"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* MAIN WORKSPACE */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* QUIET TOP HEADER */}
        <header className="flex items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            {!desktopSidebarOpen && (
              <button
                onClick={() => setDesktopSidebarOpen(true)}
                title="Open sidebar"
                className="hidden rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)] lg:block"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}

            {activeProject ? (
              <button
                onClick={() => setActiveView("projects")}
                className="flex items-center gap-2 truncate rounded-lg px-2 py-1 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
              >
                <FolderKanban className="h-3.5 w-3.5" />
                <span className="truncate">{activeProject.name}</span>
                {projectFiles.length > 0 && (
                  <span className="opacity-70">· {projectFiles.length} files</span>
                )}
              </button>
            ) : (
              <span className="hidden text-xs font-medium text-[var(--text-muted)] sm:inline">
                V.I.R.U.S.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setSettingsOpen(true)}
              title="Hybrid compute status"
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-[var(--text-muted)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  health.localOnline ? "bg-emerald-500" : "bg-slate-400"
                }`}
              />
              <span className="hidden sm:inline">
                {health.localOnline ? "Local RTX" : "Cloud"}
              </span>
            </button>

            <button
              onClick={() => setForgeOpen(!forgeOpen)}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                forgeOpen
                  ? "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-main)]"
                  : "border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
              }`}
            >
              {forgeOpen ? (
                <PanelRightClose className="h-3.5 w-3.5" />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">Artifacts</span>
              {forgeHistory.length > 0 && (
                <span className="text-[10px] opacity-75">({forgeHistory.length})</span>
              )}
            </button>
          </div>
        </header>

        {/* CONTENT + SPLIT-SCREEN ARTIFACTS */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {/* VIEW 1: CHAT */}
            {activeView === "chat" && (
              <>
                <div className="flex-1 overflow-y-auto px-4 py-6">
                  {messages.length === 0 ? (
                    <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center pb-12 text-center">
                      <VirusLogo size={46} className="mb-5" />
                      <h1 className="font-claude-serif text-3xl font-normal tracking-tight text-[var(--text-main)] sm:text-4xl">
                        {activeProject ? activeProject.name : "How can I help you today?"}
                      </h1>
                      {activeProject?.description && (
                        <p className="mt-2 max-w-md text-xs text-[var(--text-muted)]">
                          {activeProject.description}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="mx-auto max-w-3xl space-y-6 pb-4">
                      {messages.map((msg, mIdx) => {
                        const isLastAssistant =
                          msg.role === "assistant" && mIdx === messages.length - 1;
                        const isEditing = editingMsgId === msg.id;

                        if (msg.role === "user") {
                          return (
                            <div key={msg.id} className="group flex flex-col items-end">
                              <div className="max-w-[85%] rounded-2xl bg-[var(--bg-user-bubble)] px-4 py-3 text-[15px] text-[var(--text-main)]">
                                {msg.attachments && msg.attachments.length > 0 && (
                                  <div className="mb-2 flex flex-wrap gap-2">
                                    {msg.attachments.map((img, i) => (
                                      <img
                                        key={i}
                                        src={img}
                                        alt="Uploaded"
                                        className="max-h-48 rounded-xl border border-[var(--border-subtle)] object-contain"
                                      />
                                    ))}
                                  </div>
                                )}

                                {isEditing ? (
                                  <div className="min-w-[260px] space-y-2">
                                    <textarea
                                      rows={3}
                                      value={editingDraft}
                                      onChange={(e) => setEditingDraft(e.target.value)}
                                      className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-2.5 text-sm text-[var(--text-main)] outline-none"
                                    />
                                    <div className="flex justify-end gap-2">
                                      <button
                                        onClick={() => setEditingMsgId(null)}
                                        className="rounded-lg px-2.5 py-1 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-card)]"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        onClick={() => submitEditedMessage(mIdx)}
                                        className="rounded-lg bg-[#D97757] px-3 py-1 text-xs font-medium text-white hover:bg-[#C46343]"
                                      >
                                        Save &amp; Resend
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="whitespace-pre-wrap leading-relaxed">
                                    {msg.content}
                                  </div>
                                )}
                              </div>

                              {!isEditing && !sending && (
                                <button
                                  onClick={() => {
                                    setEditingMsgId(msg.id);
                                    setEditingDraft(msg.content);
                                  }}
                                  className="mt-1 flex items-center gap-1 px-2 text-[11px] text-[var(--text-muted)] opacity-0 transition hover:text-[var(--text-main)] group-hover:opacity-100"
                                >
                                  <Pencil className="h-3 w-3" /> Edit
                                </button>
                              )}
                            </div>
                          );
                        }

                        const isStreamingThis = sending && isLastAssistant;
                        return (
                          <div key={msg.id} className="group flex items-start gap-3.5">
                            <div className="mt-0.5 shrink-0">
                              <VirusLogo
                                                                size={24}
                                animated={isStreamingThis}
                              />
                            </div>
                            <div className="min-w-0 flex-1 space-y-2.5">
                              {msg.reasoning && (
                                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2">
                                  <button
                                    onClick={() =>
                                      setExpandedThinking((prev) => ({
                                        ...prev,
                                        [msg.id]: !prev[msg.id],
                                      }))
                                    }
                                    className="flex w-full items-center gap-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)]"
                                  >
                                    <Clock className="h-3.5 w-3.5" />
                                    <span>Thought process</span>
                                    {expandedThinking[msg.id] ? (
                                      <ChevronDown className="ml-auto h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronRight className="ml-auto h-3.5 w-3.5" />
                                    )}
                                  </button>
                                  {expandedThinking[msg.id] && (
                                    <pre className="mt-2 whitespace-pre-wrap border-t border-[var(--border-subtle)] pt-2 font-sans text-xs leading-relaxed text-[var(--text-muted)]">
                                      {msg.reasoning}
                                    </pre>
                                  )}
                                </div>
                              )}

                              {((msg.sources && msg.sources.length > 0) ||
                                (msg.tools_used && msg.tools_used.length > 0)) && (
                                <div className="flex flex-wrap gap-1.5">
                                  {msg.tools_used?.map((tool) => (
                                    <span
                                      key={tool}
                                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]"
                                    >
                                      <Wrench className="h-3 w-3" /> {tool}
                                    </span>
                                  ))}
                                  {msg.sources?.map((s, idx) => (
                                    <a
                                      key={idx}
                                      href={s.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex max-w-[220px] items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                                    >
                                      <Globe className="h-3 w-3 shrink-0" />
                                      <span className="truncate">{s.title}</span>
                                      <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                                    </a>
                                  ))}
                                </div>
                              )}

                              {msg.content ? (
                                <RichMessageBody content={msg.content} />
                              ) : (
                                <div className="pt-0.5 text-xs text-[var(--text-muted)]">
                                  {webSearchEnabled
                                    ? "Searching the web..."
                                    : toolsEnabled
                                    ? "Running tools..."
                                    : extendedThinking
                                    ? "Thinking..."
                                    : "Writing..."}
                                </div>
                              )}

                              {msg.image_url && (
                                <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
                                  <img
                                    src={msg.image_url}
                                    alt="Generated"
                                    className="max-h-96 w-full bg-black object-contain"
                                  />
                                  <div className="flex items-center justify-between px-3 py-2 text-xs text-[var(--text-muted)]">
                                    <span>SDXL-Turbo · 512×512</span>
                                    <a
                                      href={msg.image_url}
                                      download="virus-image.png"
                                      className="font-medium text-[var(--text-main)] hover:underline"
                                    >
                                      Download PNG
                                    </a>
                                  </div>
                                </div>
                              )}

                              {msg.forge_artifact && (
                                <button
                                  onClick={() => {
                                    const idx = forgeHistory.findIndex(
                                      (a) => a.id === msg.forge_artifact?.id
                                    );
                                    if (idx >= 0) {
                                      setActiveForgeIdx(idx);
                                    } else {
                                      setForgeHistory((prev) => [...prev, msg.forge_artifact!]);
                                      setActiveForgeIdx(forgeHistory.length);
                                    }
                                    setForgeOpen(true);
                                  }}
                                  className="flex w-full max-w-md items-center justify-between rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] px-4 py-3 text-left transition hover:bg-[var(--bg-elevated)]/50"
                                >
                                  <div className="flex min-w-0 items-center gap-3">
                                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-main)]">
                                      <Layers className="h-4 w-4" />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="truncate text-sm font-medium text-[var(--text-main)]">
                                        {msg.forge_artifact.title}
                                      </div>
                                      <div className="text-[11px] uppercase text-[var(--text-muted)]">
                                        {msg.forge_artifact.type} · v{msg.forge_artifact.version}
                                      </div>
                                    </div>
                                  </div>
                                  <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />
                                </button>
                              )}

                              {msg.content && (
                                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-[var(--text-muted)] opacity-0 transition group-hover:opacity-100">
                                  <div className="flex items-center gap-2">
                                    <button
                                      onClick={() => {
                                        navigator.clipboard.writeText(msg.content);
                                        setCopiedId(msg.id);
                                        setTimeout(() => setCopiedId(null), 1500);
                                      }}
                                      className="flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
                                    >
                                      {copiedId === msg.id ? (
                                        <Check className="h-3.5 w-3.5" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                      <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                                    </button>
                                    {isLastAssistant && !sending && (
                                      <button
                                        onClick={regenerateLastResponse}
                                        className="flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
                                      >
                                        <RotateCcw className="h-3.5 w-3.5" /> Retry
                                      </button>
                                    )}
                                  </div>

                                  {msg.model && (
                                    <span className="text-[10px] opacity-75">
                                      {msg.engine === "local" ? "Local · " : ""}
                                      {msg.model}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      <div ref={messagesEndRef} />
                    </div>
                  )}
                </div>

                {/* COMPOSER FOOTER */}
                <div className="px-4 pb-4 pt-2">{composerBlock}</div>
              </>
            )}

            {/* VIEW 2: CLAUDE PROJECTS WORKSPACE */}
            {activeView === "projects" && (
              <div className="flex-1 overflow-y-auto p-6">
                <div className="mx-auto max-w-5xl space-y-6">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="font-claude-serif text-2xl font-normal">Projects</h2>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        Create dedicated workspaces with custom instructions and PDF or code files.
                      </p>
                    </div>
                    <button
                      onClick={() => setShowNewProjectModal(true)}
                      className="flex items-center gap-1.5 rounded-xl bg-[#D97757] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#C46343]"
                    >
                      <Plus className="h-4 w-4" /> New project
                    </button>
                  </div>

                  {projects.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-card)]/40 px-6 py-16 text-center">
                      <FolderKanban className="mb-3 h-8 w-8 text-[var(--text-muted)]" />
                      <h3 className="text-sm font-medium text-[var(--text-main)]">
                        No projects yet
                      </h3>
                      <p className="mt-1 max-w-sm text-xs text-[var(--text-muted)]">
                        General chats stay in your main Chats list. Create a project whenever you
                        want custom instructions and uploaded PDFs or reference files.
                      </p>
                      <button
                        onClick={() => setShowNewProjectModal(true)}
                        className="mt-5 flex items-center gap-1.5 rounded-xl bg-[#D97757] px-4 py-2 text-xs font-medium text-white hover:bg-[#C46343]"
                      >
                        <Plus className="h-4 w-4" /> Create your first project
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {projects.map((proj) => {
                          const selected = proj.id === activeProjectId;
                          return (
                            <div
                              key={proj.id}
                              onClick={() => {
                                setActiveProjectId(proj.id);
                                loadProjectFiles(proj.id);
                              }}
                              className={`group cursor-pointer rounded-2xl border p-4 text-left transition ${
                                selected
                                  ? "border-[var(--text-main)] bg-[var(--bg-card)] shadow-xs"
                                  : "border-[var(--border-subtle)] bg-[var(--bg-card)]/60 hover:border-[var(--border-strong)]"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="text-sm font-medium text-[var(--text-main)]">
                                  {proj.name}
                                </div>
                                <button
                                  onClick={(e) => deleteProject(proj.id, e)}
                                  title="Delete project"
                                  className="opacity-0 transition hover:text-rose-400 group-hover:opacity-100"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <div className="mt-1 line-clamp-2 text-xs text-[var(--text-muted)]">
                                {proj.description}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {activeProject && (
                        <div className="grid gap-5 lg:grid-cols-5">
                          <div className="space-y-4 lg:col-span-3">
                            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
                              <div className="mb-3 flex items-center justify-between">
                                <h3 className="text-sm font-medium">{activeProject.name}</h3>
                                <button
                                  onClick={() => createNewThread(activeProject.id)}
                                  className="text-xs font-medium text-[#D97757] hover:underline"
                                >
                                  + New chat in project
                                </button>
                              </div>
                              {composerBlock}
                            </div>

                            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
                              <h4 className="mb-2 text-xs font-medium text-[var(--text-muted)]">
                                Chats in this project ({visibleProjectThreads.length})
                              </h4>
                              {visibleProjectThreads.length === 0 ? (
                                <p className="py-3 text-xs text-[var(--text-muted)]">
                                  Start a message above to create your first chat in{" "}
                                  {activeProject.name}.
                                </p>
                              ) : (
                                <div className="divide-y divide-[var(--border-subtle)]">
                                  {visibleProjectThreads.map((t) => (
                                    <button
                                      key={t.id}
                                      onClick={() => {
                                        setActiveThreadId(t.id);
                                        loadMessages(t.id);
                                        setActiveView("chat");
                                      }}
                                      className="flex w-full items-center justify-between py-2.5 text-left text-xs hover:text-[#D97757]"
                                    >
                                      <span className="truncate">{t.title}</span>
                                      <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="space-y-4 lg:col-span-2">
                            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
                              <div className="mb-2 flex items-center justify-between">
                                <h3 className="text-xs font-medium text-[var(--text-muted)]">
                                  Project instructions
                                </h3>
                                <button
                                  onClick={() => {
                                    setDirectiveDraft(activeProject.system_prompt);
                                    setEditingDirective(!editingDirective);
                                  }}
                                  className="text-xs text-[#D97757] hover:underline"
                                >
                                  {editingDirective ? "Cancel" : "Edit"}
                                </button>
                              </div>
                              {editingDirective ? (
                                <div className="space-y-2">
                                  <textarea
                                    rows={5}
                                    value={directiveDraft}
                                    onChange={(e) => setDirectiveDraft(e.target.value)}
                                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5 text-xs outline-none"
                                  />
                                  <button
                                    onClick={saveDirective}
                                    className="w-full rounded-xl bg-[#D97757] py-1.5 text-xs font-medium text-white"
                                  >
                                    Save instructions
                                  </button>
                                </div>
                              ) : (
                                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                                  {activeProject.system_prompt}
                                </p>
                              )}
                            </div>

                            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
                              <h3 className="mb-3 text-xs font-medium text-[var(--text-muted)]">
                                Project knowledge ({projectFiles.length})
                              </h3>

                              <input
                                ref={projectFileInputRef}
                                type="file"
                                multiple
                                accept=".pdf,.txt,.md,.csv,.json,.js,.ts,.tsx,.py,.cpp,.c,.java,.html,.css,.sql"
                                onChange={handleProjectFileUpload}
                                className="hidden"
                              />
                              <button
                                onClick={() => projectFileInputRef.current?.click()}
                                disabled={uploadingFile}
                                className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] py-4 text-xs text-[var(--text-muted)] transition hover:border-[var(--text-main)] hover:text-[var(--text-main)]"
                              >
                                <Paperclip className="h-4 w-4" />
                                {uploadingFile
                                  ? "Extracting text..."
                                  : "Add PDF, notes, or code files"}
                              </button>

                              <div className="space-y-2">
                                {projectFiles.map((f) => (
                                  <div
                                    key={f.id}
                                    className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2 text-xs"
                                  >
                                    <div className="flex min-w-0 items-center gap-2">
                                      <FileText className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                                      <div className="min-w-0">
                                        <div className="truncate font-medium">{f.name}</div>
                                        <div className="text-[10px] text-[var(--text-muted)]">
                                          {Math.max(1, Math.round(f.content.length / 1000))}k chars
                                        </div>
                                      </div>
                                    </div>
                                    <button
                                      onClick={() => deleteProjectFile(f.id)}
                                      className="text-[var(--text-muted)] hover:text-rose-400"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            {/* VIEW 3: ARTIFACTS */}
            {activeView === "artifacts" && (
              <div className="flex-1 overflow-y-auto p-6">
                <div className="mx-auto max-w-4xl space-y-5">
                  <div>
                    <h2 className="font-claude-serif text-2xl font-normal">Artifacts</h2>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Generated HTML apps, React components, SVG graphics, Mermaid diagrams, tables, and code.
                    </p>
                  </div>

                  {forgeHistory.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[var(--border-strong)] p-12 text-center">
                      <Layers className="mx-auto mb-3 h-7 w-7 text-[var(--text-muted)]" />
                      <div className="text-sm font-medium">No artifacts yet</div>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        Ask V.I.R.U.S. to build an interactive React/HTML app, SVG diagram, or Mermaid flowchart.
                      </p>
                    </div>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {forgeHistory.map((art, idx) => (
                        <button
                          key={art.id}
                          onClick={() => {
                            setActiveForgeIdx(idx);
                            setForgeOpen(true);
                            setActiveView("chat");
                          }}
                          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-left transition hover:border-[var(--border-strong)]"
                        >
                          <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                            <span className="uppercase">
                              {art.type} · v{art.version}
                            </span>
                            <ChevronRight className="h-4 w-4" />
                          </div>
                          <div className="mt-1.5 text-sm font-medium">{art.title}</div>
                          <div className="mt-1 line-clamp-2 font-mono text-[11px] text-[var(--text-muted)]">
                            {art.content.slice(0, 120)}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* VIEW 4: PROMPT VAULT */}
            {activeView === "vault" && (
              <div className="flex-1 overflow-y-auto p-6">
                <div className="mx-auto max-w-4xl space-y-5">
                  <div>
                    <h2 className="font-claude-serif text-2xl font-normal">Prompt Vault</h2>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Saved prompt templates for quick reuse.
                    </p>
                  </div>

                  <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <input
                        value={newPromptTitle}
                        onChange={(e) => setNewPromptTitle(e.target.value)}
                        placeholder="Title..."
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2 text-xs outline-none sm:col-span-2"
                      />
                      <input
                        value={newPromptTag}
                        onChange={(e) => setNewPromptTag(e.target.value)}
                        placeholder="Tag"
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2 text-xs outline-none"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={newPromptText}
                      onChange={(e) => setNewPromptText(e.target.value)}
                      placeholder="Prompt text..."
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 text-xs outline-none"
                    />
                    <button
                      onClick={addCustomPrompt}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#D97757] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#C46343]"
                    >
                      <Plus className="h-3.5 w-3.5" /> Save template
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {promptVault.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4"
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                              {p.tag}
                            </span>
                            {p.custom && (
                              <button
                                onClick={() => deletePromptTemplate(p.id)}
                                className="text-[var(--text-muted)] hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="mt-1.5 text-sm font-medium">{p.title}</div>
                          <p className="mt-1 line-clamp-3 text-xs text-[var(--text-muted)]">
                            {p.prompt}
                          </p>
                        </div>
                        <div className="mt-3 flex gap-2">
                          <button
                            onClick={() => {
                              setInput(p.prompt);
                              setActiveView("chat");
                              setTimeout(() => textareaRef.current?.focus(), 60);
                            }}
                            className="flex-1 rounded-xl border border-[var(--border-subtle)] py-1.5 text-xs font-medium hover:bg-[var(--bg-elevated)]"
                          >
                            Use
                          </button>
                          <button
                            onClick={() => sendPrompt(p.prompt)}
                            className="flex-1 rounded-xl bg-[#D97757] py-1.5 text-xs font-medium text-white hover:bg-[#C46343]"
                          >
                            Run
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* VIEW 5: MEMORY */}
            {activeView === "memory" && (
              <div className="flex-1 overflow-y-auto p-6">
                <div className="mx-auto max-w-3xl space-y-5">
                  <div>
                    <h2 className="font-claude-serif text-2xl font-normal">Memory</h2>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Persistent preferences and facts remembered across chats.
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <input
                      value={newMemory}
                      onChange={(e) => setNewMemory(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && addMemory()}
                      placeholder="Add a memory (e.g. 'Prefer concise TypeScript code')..."
                      className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--border-strong)]"
                    />
                    <button
                      onClick={addMemory}
                      className="rounded-xl bg-[#D97757] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#C46343]"
                    >
                      Add
                    </button>
                  </div>

                  <div className="space-y-2">
                    {memories.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                        No saved memories yet.
                      </p>
                    ) : (
                      memories.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 text-sm"
                        >
                          <span>{m.content}</span>
                          <button
                            onClick={() => deleteMemory(m.id)}
                            className="shrink-0 text-[var(--text-muted)] hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT SPLIT-SCREEN ARTIFACTS PANE */}
          {forgeOpen && (
            <section
              className={`fixed inset-0 z-40 flex flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-card)] ${
                forgeExpanded ? "lg:fixed lg:inset-0 lg:w-full" : "lg:static lg:w-[48%]"
              }`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium">
                    {activeForge ? activeForge.title : "Artifacts"}
                  </div>
                  {forgeHistory.length > 1 && (
                    <div className="mt-0.5 flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                      {forgeHistory.map((item, idx) => (
                        <button
                          key={item.id}
                          onClick={() => setActiveForgeIdx(idx)}
                          className={`rounded px-1.5 py-0.5 ${
                            idx === activeForgeIdx
                              ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-main)]"
                              : "hover:bg-[var(--bg-elevated)]/50"
                          }`}
                        >
                          v{item.version}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Upgraded Artifact Header Shortcuts */}
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    onClick={() => setForgeTab(forgeTab === "preview" ? "code" : "preview")}
                    className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-[11px] hover:bg-[var(--bg-elevated)]"
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    {forgeTab === "preview" ? "Code" : "Preview"}
                  </button>
                  {activeForge && (
                    <>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(activeForge.content);
                          setArtifactCopied(true);
                          setTimeout(() => setArtifactCopied(false), 1600);
                        }}
                        title="Copy artifact code"
                        className="rounded-lg border border-[var(--border-subtle)] p-1.5 hover:bg-[var(--bg-elevated)]"
                      >
                        {artifactCopied ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        onClick={openArtifactInNewTab}
                        title="Open in new tab"
                        className="rounded-lg border border-[var(--border-subtle)] p-1.5 hover:bg-[var(--bg-elevated)]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() =>
                          exportForge(
                            activeForge.type === "csv"
                              ? "csv"
                              : activeForge.type === "html"
                              ? "html"
                              : activeForge.type === "react"
                              ? "jsx"
                              : activeForge.type === "svg"
                              ? "svg"
                              : activeForge.type === "mermaid"
                              ? "mmd"
                              : activeForge.type === "markdown"
                              ? "md"
                              : "txt"
                          )
                        }
                        title="Download source"
                        className="rounded-lg border border-[var(--border-subtle)] p-1.5 hover:bg-[var(--bg-elevated)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => exportForge("doc")}
                        title="Export as Word .doc"
                        className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-[10.5px] font-medium hover:bg-[var(--bg-elevated)]"
                      >
                        DOC
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => setForgeExpanded(!forgeExpanded)}
                    title={forgeExpanded ? "Restore split view" : "Expand full screen"}
                    className="hidden rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] lg:block"
                  >
                    {forgeExpanded ? (
                      <Minimize2 className="h-4 w-4" />
                    ) : (
                      <Maximize2 className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    onClick={() => {
                      setForgeExpanded(false);
                      setForgeOpen(false);
                    }}
                    className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-auto bg-[var(--bg-main)]">
                {!activeForge ? (
                  <div className="flex h-full flex-col items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
                    <Layers className="mb-2 h-7 w-7 opacity-40" />
                    Artifacts appear here when you generate interactive React/HTML apps, SVGs, diagrams, or documents.
                  </div>
                ) : (
                  <ArtifactPreview
                    artifact={activeForge}
                    tab={forgeTab}
                    themeMode={themeMode}
                  />
                )}
              </div>

              {activeForge && (
                <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
                  <div className="flex gap-2">
                    <input
                      value={iterateInput}
                      onChange={(e) => setIterateInput(e.target.value)}
                      onKeyDown={(e) =>
                        e.key === "Enter" && iterateInput.trim() && sendPrompt(iterateInput, true)
                      }
                      placeholder="Request changes to this artifact..."
                      className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2 text-xs outline-none focus:border-[var(--border-strong)]"
                    />
                    <button
                      onClick={() => iterateInput.trim() && sendPrompt(iterateInput, true)}
                      disabled={sending || !iterateInput.trim()}
                      className="rounded-xl bg-[#D97757] px-3 py-2 text-xs font-medium text-white hover:bg-[#C46343] disabled:opacity-40"
                    >
                      Update
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
