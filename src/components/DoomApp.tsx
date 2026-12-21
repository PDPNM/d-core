"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  AlertTriangle,
  ArrowUp,
  AudioLines,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  FolderKanban,
  Globe,
  Image as ImageIcon,
  Layers,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Star,
  Sun,
  Trash2,
  Upload,
  Video,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from "lucide-react";
import { DoomLogo } from "./DoomLogo";
import { RichMessageBody, extractArtifactFromContent } from "./RichMessageBody";
import { ArtifactPreview } from "./ArtifactPreview";
import { JarvisVoiceOverlay } from "./JarvisVoiceOverlay";
import { extractMediaIntent } from "@/lib/intentRouter";
import { getSupabaseClient } from "@/lib/supabase";
import { extractTextFromPdfFile, resizeImageToDataUrl } from "@/lib/pdfExtract";
import type {
  ArtifactItem,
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
  WebSource,
  WritingStyle,
} from "@/lib/types";

const MODEL_OPTIONS: { id: ModelRoute; label: string; sub: string }[] = [
  { id: "auto", label: "DOOM Auto", sub: "Smart ₹0 Router (Groq 120B + Gemini 1M)" },
  { id: "groq-oss-120b", label: "GPT-OSS 120B", sub: "Groq LPU · ~500 tok/s reasoning" },
  { id: "groq-qwen-27b", label: "Qwen 3.8 27B", sub: "Groq LPU · fast coding & math" },
  { id: "gemini-hydrogen", label: "Gemini 4 Hydrogen", sub: "1M context · PDFs & screenshots" },
  { id: "gemini-flash", label: "Gemini 3.8 Flash", sub: "1M context · fast multimodal" },
  { id: "openrouter-free", label: "OpenRouter Free", sub: "Auto free failover pool" },
];

const STYLE_OPTIONS: { id: WritingStyle; label: string; desc: string }[] = [
  { id: "normal", label: "Normal", desc: "Balanced, clear & direct" },
  { id: "concise", label: "Concise", desc: "Short bullets, zero fluff" },
  { id: "explanatory", label: "Explanatory", desc: "Step-by-step teaching" },
  { id: "formal", label: "Formal", desc: "Executive memos & docs" },
  { id: "founder", label: "Founder", desc: "Candid startup co-founder" },
  { id: "calm", label: "Calm Human", desc: "Patient conversational partner" },
];

const LIQUID_SKILL_PILLS = [
  {
    icon: Globe,
    label: "Live Web Check",
    prompt: "Check live on Google: is the startup name Teenovate India already taken by anyone?",
  },
  {
    icon: Layers,
    label: "Build Interactive App",
    prompt: "Build a clean interactive Startup Runway & Burn Rate Calculator web app as an HTML artifact.",
  },
  {
    icon: Code2,
    label: "Write & Debug Code",
    prompt: "Write a clean TypeScript rate-limiter utility with unit tests and explain edge cases.",
  },
  {
    icon: ImageIcon,
    label: "Generate /img",
    prompt: "/img minimalist emerald glass workspace floating in dark obsidian studio lighting, 4k architectural render",
  },
];

function groupThreadsByDate(threads: ChatThread[]) {
  const starred: ChatThread[] = [];
  const today: ChatThread[] = [];
  const yesterday: ChatThread[] = [];
  const week: ChatThread[] = [];
  const older: ChatThread[] = [];

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;
  const startOfWeek = startOfToday - 7 * 86400000;

  for (const t of threads) {
    if (t.starred) {
      starred.push(t);
      continue;
    }
    const ts = new Date(t.updated_at || t.created_at).getTime();
    if (ts >= startOfToday) today.push(t);
    else if (ts >= startOfYesterday) yesterday.push(t);
    else if (ts >= startOfWeek) week.push(t);
    else older.push(t);
  }

  return [
    { label: "Starred", items: starred },
    { label: "Today", items: today },
    { label: "Yesterday", items: yesterday },
    { label: "Previous 7 Days", items: week },
    { label: "Older", items: older },
  ].filter((g) => g.items.length > 0);
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export default function DoomApp() {
  const supabase = useMemo(() => getSupabaseClient(), []);

  // Auth & Boot
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [localOnlyMode, setLocalOnlyMode] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  // Theme & Liquid Aura Shell
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeNav, setActiveNav] = useState<"chats" | "projects" | "memory" | "settings">("chats");
  const [searchQuery, setSearchQuery] = useState("");
  const [draggingOver, setDraggingOver] = useState(false);

  // Data State
  const [projects, setProjects] = useState<ProjectNode[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectFiles, setProjectFiles] = useState<Record<string, ProjectFile[]>>({});
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);
  const [activeArtifactId, setActiveArtifactId] = useState<string | null>(null);
  const [studioOpen, setStudioOpen] = useState(false);

  // Composer & Controls
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [sessionDocs, setSessionDocs] = useState<{ name: string; content: string }[]>([]);
  const [modelRoute, setModelRoute] = useState<ModelRoute>("auto");
  const [searchMode, setSearchMode] = useState<SearchMode>("auto");
  const [extendedThinking, setExtendedThinking] = useState(true);
  const [writingStyle, setWritingStyle] = useState<WritingStyle>("normal");
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [styleSubmenuOpen, setStyleSubmenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);

  // Streaming & Feedback
  const [sending, setSending] = useState(false);
  const [statusLabel, setStatusLabel] = useState("");
  const [errorBanner, setErrorBanner] = useState("");
  const [lastFailedPrompt, setLastFailedPrompt] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({});
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [renamingThreadId, setRenamingThreadId] = useState<string | null>(null);
  const [renamingTitle, setRenamingTitle] = useState("");

  // Projects / Memory / Settings Modals
  const [newProjName, setNewProjName] = useState("");
  const [newProjDesc, setNewProjDesc] = useState("");
  const [newProjPrompt, setNewProjPrompt] = useState("");
  const [newMemoryText, setNewMemoryText] = useState("");
  const [health, setHealth] = useState<CloudHealth | null>(null);
  const [previewSpin, setPreviewSpin] = useState(true);

  // Voice & TTS
  const [listening, setListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [jarvisOpen, setJarvisOpen] = useState(false);
  const [wakeWordOn, setWakeWordOn] = useState(false);

  // Refs
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const projFileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const userScrolledUpRef = useRef(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const dictationBaseRef = useRef("");

  // Apply theme
  useEffect(() => {
    const saved = localStorage.getItem("doom_theme") as ThemeMode | null;
    if (saved === "light" || saved === "dark") setTheme(saved);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("doom_theme", theme);
  }, [theme]);

  // Keyboard shortcut Ctrl+K to open Liquid Drawer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setDrawerOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);


  // Optional "Hey DOOM" hands-free wake word listener (pauses automatically during Jarvis or mic dictation)
  useEffect(() => {
    if (!wakeWordOn || jarvisOpen || listening) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;

    let active = true;
    let restartTimer: number | null = null;
    const rec = new SR();
    rec.lang = "en-IN";
    rec.continuous = true;
    rec.interimResults = true;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const heard = String(ev.results[i]?.[0]?.transcript || "").toLowerCase();
        if (/\b(hey doom|okay doom|ok doom|wake up doom|jarvis)\b/.test(heard)) {
          active = false;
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
        restartTimer = window.setTimeout(() => {
          if (!active) return;
          try {
            rec.start();
          } catch {
            // ignore rapid restart errors
          }
        }, 350);
      }
    };

    try {
      rec.start();
    } catch {
      // browser blocked auto-start until user gesture
    }

    return () => {
      active = false;
      if (restartTimer !== null) window.clearTimeout(restartTimer);
      try {
        rec.stop();
      } catch {
        // ignore
      }
    };
  }, [wakeWordOn, jarvisOpen, listening]);

  // Load cloud health status
  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setHealth(d))
      .catch(() => null);
  }, []);

  // Boot Supabase Auth
  useEffect(() => {
    if (!supabase) {
      setLocalOnlyMode(true);
      setAuthReady(true);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  // Load user data from Supabase
  const loadWorkspaceData = useCallback(async () => {
    if (!supabase || !user) return;
    const [nodesRes, threadsRes, memRes, filesRes] = await Promise.all([
      supabase.from("nodes").select("*").order("created_at", { ascending: false }),
      supabase.from("threads").select("*").order("updated_at", { ascending: false }).limit(80),
      supabase.from("memories").select("*").order("created_at", { ascending: false }).limit(60),
      supabase.from("node_files").select("*").order("created_at", { ascending: false }),
    ]);

    if (nodesRes.data) setProjects(nodesRes.data as ProjectNode[]);
    if (threadsRes.data) setThreads(threadsRes.data as ChatThread[]);
    if (memRes.data) setMemories(memRes.data as MemoryItem[]);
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
    if (user) {
      loadWorkspaceData();
    }
  }, [user, loadWorkspaceData]);

  // Load messages when activeThreadId changes
  useEffect(() => {
    if (!activeThreadId) {
      setMessages([]);
      setArtifacts([]);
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
            if (artifact) foundArts.push({ ...artifact, id: `art_${m.id}` });
          }
        }
        setArtifacts(foundArts);
        if (foundArts.length > 0) setActiveArtifactId(foundArts[foundArts.length - 1].id);
      });
  }, [activeThreadId, supabase, user]);

  // Smart Free-Scroll: only auto-scroll if user has not scrolled up
  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    userScrolledUpRef.current = distanceFromBottom > 110;
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || userScrolledUpRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, statusLabel]);

  // Auto-resize composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  // File & Image ingestion (Chat attachments)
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
        setSessionDocs((prev) => [...prev.filter((d) => d.name !== file.name), { name: file.name, content: extracted.text }]);
      } else {
        const text = await file.text();
        setAttachments((prev) => [
          ...prev,
          {
            id: `att_${Date.now()}_${Math.random()}`,
            name: file.name,
            kind: "text",
            size: file.size,
            textContent: text.slice(0, 80000),
          },
        ]);
        setSessionDocs((prev) => [...prev.filter((d) => d.name !== file.name), { name: file.name, content: text.slice(0, 80000) }]);
      }
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData.items || []);
    const imgFiles: File[] = [];
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const f = item.getAsFile();
        if (f) imgFiles.push(f);
      }
    }
    if (imgFiles.length > 0) {
      e.preventDefault();
      await ingestFiles(imgFiles);
    }
  };

  // Speak helper
  const stopSpeaking = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
  };

  const speakMessage = async (msg: ChatMessage, onEnded?: () => void) => {
    stopSpeaking();
    const clean = msg.content
      .replace(/<doom_artifact[\s\S]*?<\/doom_artifact>/gi, "I have prepared an artifact in the studio.")
      .replace(/```[\s\S]*?```/g, "code block")
      .replace(/[#*_`>|]/g, "")
      .trim()
      .slice(0, 1600);
    if (!clean) return;
    setSpeakingMsgId(msg.id);

    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
          onEnded?.();
        };
        audio.play();
        return;
      }
    } catch {
      // fall back to Web Speech
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = 0.98;
      utter.onend = () => {
        setSpeakingMsgId(null);
        onEnded?.();
      };
      utter.onerror = () => setSpeakingMsgId(null);
      window.speechSynthesis.speak(utter);
    } else {
      setSpeakingMsgId(null);
    }
  };

  // Real-time streaming voice dictation (instant interim words as you speak — zero lag)
  const toggleVoice = () => {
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
      setErrorBanner("Live voice dictation requires Chrome, Edge, or Safari.");
      return;
    }
    dictationBaseRef.current = input.trim();
    const rec = new SR();
    rec.lang = "en-IN";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => {
      let finals = "";
      let interim = "";
      for (let i = 0; i < ev.results.length; i++) {
        const res = ev.results[i];
        const txt = String(res?.[0]?.transcript || "");
        if (res.isFinal) finals += txt + " ";
        else interim += txt;
      }
      const combined = [dictationBaseRef.current, finals.trim(), interim.trim()]
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ");
      setInput(combined);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };

  // Persistence Helpers (gracefully handles older Supabase schema too)
  const persistMessage = useCallback(async (msg: ChatMessage) => {
    if (!supabase || !user) return;
    const fullRow = {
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
      forge_artifact: msg.forge_artifact || null,
      sources: msg.sources || null,
      search_verified: Boolean(msg.search_verified),
      tools_used: msg.tools_used || null,
      attachments: msg.attachments || null,
    };
    const { error } = await supabase.from("messages").insert(fullRow);
    if (error) {
      // Fallback for older schema without new columns
      await supabase.from("messages").insert({
        id: msg.id,
        user_id: user.id,
        thread_id: msg.thread_id,
        role: msg.role,
        content: msg.content,
        reasoning: msg.reasoning || null,
        engine: msg.engine || null,
        model: msg.model || null,
        image_url: msg.image_url || null,
        forge_artifact: msg.forge_artifact || null,
      });
    }
  }, [supabase, user]);

  // Start a new chat
  const startNewChat = (projectId: string | null = activeProjectId) => {
    abortRef.current?.abort();
    setSending(false);
    setActiveThreadId(null);
    setActiveProjectId(projectId);
    setMessages([]);
    setSessionDocs([]);
    setAttachments([]);
    setArtifacts([]);
    setStudioOpen(false);
    setErrorBanner("");
    setDrawerOpen(false);
  };

  // Create Project
  const handleCreateProject = async () => {
    const name = newProjName.trim();
    if (!name) return;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const newProj: ProjectNode = {
      id: crypto.randomUUID(),
      name,
      slug,
      description: newProjDesc.trim(),
      system_prompt: newProjPrompt.trim(),
      created_at: new Date().toISOString(),
    };

    if (supabase && user) {
      const { data } = await supabase
        .from("nodes")
        .insert({
          id: newProj.id,
          user_id: user.id,
          name: newProj.name,
          slug: newProj.slug,
          description: newProj.description,
          system_prompt: newProj.system_prompt,
        })
        .select()
        .single();
      if (data) setProjects((p) => [data as ProjectNode, ...p]);
    } else {
      setProjects((p) => [newProj, ...p]);
    }

    setActiveProjectId(newProj.id);
    setNewProjName("");
    setNewProjDesc("");
    setNewProjPrompt("");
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

      const item: ProjectFile = {
        id: crypto.randomUUID(),
        node_id: projId,
        name: file.name,
        content,
        size_bytes: file.size,
        created_at: new Date().toISOString(),
      };

      if (supabase && user) {
        await supabase.from("node_files").insert({
          id: item.id,
          user_id: user.id,
          node_id: projId,
          name: item.name,
          content: item.content,
          size_bytes: item.size_bytes,
        });
      }
      setProjectFiles((prev) => ({
        ...prev,
        [projId]: [item, ...(prev[projId] || [])],
      }));
    }
  };

  // Memories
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

  // Thread actions
  const toggleStarThread = async (t: ChatThread) => {
    const next = !t.starred;
    setThreads((prev) => prev.map((x) => (x.id === t.id ? { ...x, starred: next } : x)));
    if (supabase && user) {
      await supabase.from("threads").update({ starred: next }).eq("id", t.id);
    }
  };

  const commitRenameThread = async (id: string) => {
    const clean = renamingTitle.trim();
    setRenamingThreadId(null);
    if (!clean) return;
    setThreads((prev) => prev.map((x) => (x.id === id ? { ...x, title: clean } : x)));
    if (supabase && user) {
      await supabase.from("threads").update({ title: clean }).eq("id", id);
    }
  };

  const deleteThread = async (id: string) => {
    setThreads((prev) => prev.filter((x) => x.id !== id));
    if (activeThreadId === id) startNewChat(activeProjectId);
    if (supabase && user) await supabase.from("threads").delete().eq("id", id);
  };

  // Core Send Message Engine
  const sendMessage = async (overridePrompt?: string, baseHistory?: ChatMessage[]) => {
    const rawPrompt = (overridePrompt !== undefined ? overridePrompt : input).trim();
    if ((!rawPrompt && attachments.length === 0) || sending) return;

    setErrorBanner("");
    setPlusMenuOpen(false);
    setModelMenuOpen(false);
    userScrolledUpRef.current = false;

    const currentAttachments = [...attachments];
    if (overridePrompt === undefined) {
      setInput("");
      setAttachments([]);
    }

    // Ensure thread exists
    let threadId = activeThreadId;
    const isBrandNewThread = !threadId;
    if (!threadId) {
      threadId = crypto.randomUUID();
      const initialTitle = rawPrompt.slice(0, 48) || currentAttachments[0]?.name || "New Chat";
      const newThread: ChatThread = {
        id: threadId,
        node_id: activeProjectId,
        title: initialTitle,
        starred: false,
        updated_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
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
      content: rawPrompt || `Analyze attached file(s): ${currentAttachments.map((a) => a.name).join(", ")}`,
      attachments: currentAttachments.map((a) => ({
        name: a.name,
        kind: a.kind,
        dataUrl: a.dataUrl,
      })),
      created_at: new Date().toISOString(),
    };

    const assistantId = crypto.randomUUID();
    const placeholderAssistant: ChatMessage = {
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
    const nextMessages = [...historyBefore, userMsg, placeholderAssistant];
    setMessages(nextMessages);
    setSending(true);
    setStatusLabel("Connecting to DOOM Core...");
    persistMessage(userMsg);

    // Unified natural-language intent detection (handles layman phrasing like "generate an image of...", "generate a video of...", "/generate...", "/img", "/video")
    const mediaIntent = currentAttachments.length === 0 ? extractMediaIntent(rawPrompt) : { kind: "chat" as const, prompt: rawPrompt };

    if (mediaIntent.kind === "image") {
      const imgPrompt = mediaIntent.prompt;
      const imgCtrl = new AbortController();
      abortRef.current = imgCtrl;
      const imgTimer = window.setTimeout(() => imgCtrl.abort(), 50000);
      setStatusLabel("Designing visual scene & rendering with FLUX...");
      try {
        const res = await fetch("/api/image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: imgCtrl.signal,
          body: JSON.stringify({ prompt: imgPrompt }),
        });
        const rawText = await res.text();
        let data: { imageUrl?: string; model?: string; error?: string; promptUsed?: string } = {};
        try {
          data = rawText ? JSON.parse(rawText) : {};
        } catch {
          throw new Error(`Image server returned an invalid response (HTTP ${res.status}). Please retry.`);
        }
        if (!res.ok || !data.imageUrl) {
          throw new Error(data.error || `Image generation failed (HTTP ${res.status})`);
        }
        const completed: ChatMessage = {
          ...placeholderAssistant,
          content: `Generated image for: **${data.promptUsed || imgPrompt}**`,
          image_url: data.imageUrl,
          engine: "Cloud Image",
          model: data.model || "FLUX.1 Schnell",
        };
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? completed : m)));
        persistMessage(completed);
      } catch (err) {
        const isAbort = err instanceof Error && err.name === "AbortError";
        const msgErr = isAbort
          ? "Image generation stopped or timed out. Tap Restore prompt to try again."
          : err instanceof Error
          ? err.message
          : "Image generation failed";
        setErrorBanner(msgErr);
        setLastFailedPrompt(rawPrompt);
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      } finally {
        window.clearTimeout(imgTimer);
        abortRef.current = null;
        setSending(false);
        setStatusLabel("");
      }
      return;
    }

    if (mediaIntent.kind === "video") {
      const vidPrompt = mediaIntent.prompt;
      const vidCtrl = new AbortController();
      abortRef.current = vidCtrl;
      const vidTimer = window.setTimeout(() => vidCtrl.abort(), 55000);
      setStatusLabel("Generating cloud video...");
      try {
        const res = await fetch("/api/video", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: vidCtrl.signal,
          body: JSON.stringify({ prompt: vidPrompt }),
        });
        const rawText = await res.text();
        let data: { videoUrl?: string; model?: string; error?: string; promptUsed?: string } = {};
        try {
          data = rawText ? JSON.parse(rawText) : {};
        } catch {
          throw new Error(`Video server returned an invalid response (HTTP ${res.status}).`);
        }
        if (!res.ok || !data.videoUrl) {
          throw new Error(data.error || `Video generation failed (HTTP ${res.status})`);
        }
        const completed: ChatMessage = {
          ...placeholderAssistant,
          content: `Generated video for: **${data.promptUsed || vidPrompt}**`,
          video_url: data.videoUrl,
          engine: "Cloud Video",
          model: data.model || "Wan Video",
        };
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? completed : m)));
        persistMessage(completed);
      } catch (err) {
        const isAbort = err instanceof Error && err.name === "AbortError";
        const msgErr = isAbort
          ? "Video generation stopped or timed out."
          : err instanceof Error
          ? err.message
          : "Video generation failed";
        setErrorBanner(msgErr);
        setLastFailedPrompt(rawPrompt);
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      } finally {
        window.clearTimeout(vidTimer);
        abortRef.current = null;
        setSending(false);
        setStatusLabel("");
      }
      return;
    }

    // Normal streaming AI chat with Live Grounding + PDF Memory
    const controller = new AbortController();
    abortRef.current = controller;

    const activeProject = projects.find((p) => p.id === activeProjectId) || null;
    const projFilesList = activeProjectId ? projectFiles[activeProjectId] || [] : [];

    // Combine persistent session PDFs/docs with current turn's uploaded docs
    const mergedActiveDocs = [...sessionDocs];
    for (const att of currentAttachments) {
      if (att.textContent && !mergedActiveDocs.some((d) => d.name === att.name)) {
        mergedActiveDocs.push({ name: att.name, content: att.textContent });
      }
    }

    let accContent = "";
    let accReasoning = "";
    let metaEngine = "";
    let metaModel = "";
    let metaSources: WebSource[] = [];
    let metaVerified = false;
    let metaTools: string[] = [];

    try {
      const payloadMessages = [...historyBefore, userMsg].map((m) => ({
        role: m.role,
        content: m.content,
        attachments: m.attachments || undefined,
      }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          messages: payloadMessages,
          route: modelRoute,
          searchMode,
          extendedThinking,
          style: writingStyle,
          projectPrompt: activeProject?.system_prompt || "",
          projectFiles: projFilesList.map((f) => ({ name: f.name, content: f.content })),
          activeFiles: mergedActiveDocs,
          memories: memories.map((m) => m.content),
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Chat server returned HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let rafId: number | null = null;

      // Smooth frame-batched flush so ultra-fast Groq LPU streams never lag the browser
      const flushStreamUi = () => {
        rafId = null;
        let displayContent = accContent;
        let extractedThink = accReasoning;
        const thinkMatch = accContent.match(/<think>([\s\S]*?)(?:<\/think>|$)/i);
        if (thinkMatch) {
          extractedThink = (accReasoning ? accReasoning + "\n" : "") + thinkMatch[1].trim();
          displayContent = accContent.replace(thinkMatch[0], "").trim();
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: displayContent, reasoning: extractedThink }
              : m
          )
        );
      };

      const scheduleFlush = () => {
        if (rafId === null) {
          rafId = window.requestAnimationFrame(flushStreamUi);
        }
      };

      try {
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
              if (parsed.type === "status" && parsed.label) {
                setStatusLabel(parsed.label);
              } else if (parsed.type === "meta") {
                if (parsed.engine) metaEngine = parsed.engine;
                if (parsed.model) metaModel = parsed.model;
                if (Array.isArray(parsed.sources)) metaSources = parsed.sources;
                if (typeof parsed.searchVerified === "boolean") metaVerified = parsed.searchVerified;
                if (Array.isArray(parsed.toolsUsed)) metaTools = parsed.toolsUsed;

                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId
                      ? {
                          ...m,
                          engine: metaEngine || m.engine,
                          model: metaModel || m.model,
                          sources: metaSources,
                          search_verified: metaVerified,
                          tools_used: metaTools,
                        }
                      : m
                  )
                );
              } else if (parsed.type === "reasoning" && parsed.delta) {
                accReasoning += parsed.delta;
                scheduleFlush();
              } else if (parsed.type === "delta" && parsed.delta) {
                accContent += parsed.delta;
                scheduleFlush();
              } else if (parsed.type === "error") {
                throw new Error(parsed.error || "Model stream failed");
              }
            } catch (innerErr) {
              if (innerErr instanceof Error && innerErr.message !== "Unexpected end of JSON input") {
                if (innerErr.message.includes("All configured") || innerErr.message.includes("No AI provider")) {
                  throw innerErr;
                }
              }
            }
          }
        }
      } finally {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      }

      // Finalize assistant message & artifact extraction
      let finalText = accContent;
      let finalThink = accReasoning;
      const tm = accContent.match(/<think>([\s\S]*?)(?:<\/think>|$)/i);
      if (tm) {
        finalThink = (accReasoning ? accReasoning + "\n" : "") + tm[1].trim();
        finalText = accContent.replace(tm[0], "").trim();
      }
      if (!finalText) {
        finalText = "I received an empty reply from the cloud model. Click Regenerate to retry.";
      }

      const { artifact } = extractArtifactFromContent(finalText);
      let savedArt: ArtifactItem | null = null;
      if (artifact) {
        savedArt = { ...artifact, id: `art_${assistantId}`, version: artifacts.length + 1 };
        setArtifacts((prev) => [...prev, savedArt!]);
        setActiveArtifactId(savedArt.id);
        setStudioOpen(true);
      }

      const finalMsg: ChatMessage = {
        ...placeholderAssistant,
        content: finalText,
        reasoning: finalThink || null,
        engine: metaEngine || "DOOM Cloud",
        model: metaModel || modelRoute,
        sources: metaSources,
        search_verified: metaVerified,
        tools_used: metaTools,
        forge_artifact: savedArt,
      };

      setMessages((prev) => prev.map((m) => (m.id === assistantId ? finalMsg : m)));
      persistMessage(finalMsg);

      // Update thread timestamp & auto-title on first turn
      if (supabase && user) {
        supabase
          .from("threads")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", threadId);
      }
      if (isBrandNewThread && rawPrompt.length >= 6) {
        fetch("/api/title", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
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
          .catch(() => null);
      }


    } catch (err) {
      if (controller.signal.aborted) {
        setStatusLabel("");
      } else {
        const msgErr = err instanceof Error ? err.message : "Request failed";
        setErrorBanner(msgErr);
        setLastFailedPrompt(rawPrompt);
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      }
    } finally {
      setSending(false);
      setStatusLabel("");
      abortRef.current = null;
    }
  };

  // Edit & Branch any earlier user prompt
  const submitEditedPrompt = (msgIndex: number) => {
    const clean = editingText.trim();
    if (!clean) return;
    setEditingMsgId(null);
    const trimmedHistory = messages.slice(0, msgIndex);
    sendMessage(clean, trimmedHistory);
  };

  // Sync Gemini 4 Live spoken turns straight into the active DOOM chat thread & Supabase
  const commitVoiceTurn = useCallback(
    async (userText: string, assistantText: string, engineLabel: string) => {
      let threadId = activeThreadId;
      if (!threadId) {
        threadId = crypto.randomUUID();
        const newThread: ChatThread = {
          id: threadId,
          node_id: activeProjectId,
          title: userText.slice(0, 48) || "Jarvis Voice Chat",
          starred: false,
          updated_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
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
        engine: "Jarvis Live",
        model: engineLabel,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, uMsg, aMsg]);
      persistMessage(uMsg);
      persistMessage(aMsg);
    },
    [activeProjectId, activeThreadId, persistMessage, supabase, user]
  );

  // Grounded Voice Mode turn: sends spoken query through full /api/chat (PDFs + Google + Memories)
  const runGroundedVoiceTurn = useCallback(
    async (spokenPrompt: string): Promise<string> => {
      const activeProj = projects.find((p) => p.id === activeProjectId) || null;
      const projFilesList = activeProjectId ? projectFiles[activeProjectId] || [] : [];
      const payloadMessages = [
        ...messages.slice(-12).map((m) => ({ role: m.role, content: m.content })),
        { role: "user" as const, content: spokenPrompt },
      ];

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: payloadMessages,
          route: modelRoute,
          searchMode,
          extendedThinking: false,
          style: "concise",
          projectPrompt: activeProj?.system_prompt || "",
          projectFiles: projFilesList.map((f) => ({ name: f.name, content: f.content })),
          activeFiles: sessionDocs,
          memories: memories.map((m) => m.content),
        }),
      });

      if (!res.ok || !res.body) throw new Error("Grounded voice chat failed");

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
            if (parsed.type === "delta" && parsed.delta) acc += parsed.delta;
          } catch {
            // ignore partial JSON
          }
        }
      }

      const finalReply = acc.replace(/<think>[\s\S]*?<\/think>/gi, "").trim() || "I heard you, but got an empty reply.";
      await commitVoiceTurn(spokenPrompt, finalReply, "Grounded Voice (Groq + Web)");
      return finalReply;
    },
    [activeProjectId, commitVoiceTurn, memories, messages, modelRoute, projectFiles, projects, searchMode, sessionDocs]
  );

  // Regenerate latest assistant reply
  const regenerateLast = () => {
    const lastUserIdx = [...messages].map((m) => m.role).lastIndexOf("user");
    if (lastUserIdx === -1) return;
    const prompt = messages[lastUserIdx].content;
    const historyBefore = messages.slice(0, lastUserIdx);
    sendMessage(prompt, historyBefore);
  };

  // Auth submit
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setAuthError("");
    setAuthBusy(true);
    try {
      const fn =
        authMode === "signin"
          ? supabase.auth.signInWithPassword({ email: authEmail, password: authPassword })
          : supabase.auth.signUp({ email: authEmail, password: authPassword });
      const { error } = await fn;
      if (error) setAuthError(error.message);
    } finally {
      setAuthBusy(false);
    }
  };

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;
  const filteredThreads = threads.filter((t) => {
    if (activeProjectId && t.node_id !== activeProjectId) return false;
    if (searchQuery.trim() && !t.title.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });
  const groupedThreads = useMemo(() => groupThreadsByDate(filteredThreads), [filteredThreads]);
  const activeModelMeta = MODEL_OPTIONS.find((m) => m.id === modelRoute) || MODEL_OPTIONS[0];
  const hasSearchKey = Boolean(health?.serper || health?.tavily || health?.firecrawl || health?.serpapi);

  // Loading Splash
  if (!authReady) {
    return (
      <div className="relative flex h-screen w-screen flex-col items-center justify-center gap-4 bg-[var(--bg-canvas)] text-[var(--text-main)]">
        <div className="liquid-aura-orb-1 pointer-events-none absolute -top-24 left-1/3 h-96 w-96 rounded-full blur-3xl" />
        <DoomLogo size={54} thinking theme={theme} />
        <div className="text-sm font-medium tracking-wide text-[var(--text-muted)]">
          Awakening DOOM Liquid Aura...
        </div>
      </div>
    );
  }

  // Supabase Auth Gate (Liquid Aura Glass Card)
  if (!user && !localOnlyMode) {
    return (
      <div className="relative flex h-screen w-screen items-center justify-center overflow-hidden bg-[var(--bg-canvas)] p-4">
        <div className="liquid-aura-orb-1 pointer-events-none absolute -left-24 -top-24 h-[440px] w-[440px] rounded-full blur-3xl" />
        <div className="liquid-aura-orb-2 pointer-events-none absolute -bottom-24 -right-24 h-[460px] w-[460px] rounded-full blur-3xl" />

        <div className="glass-dock relative z-10 w-full max-w-md rounded-3xl p-8">
          <div className="mb-6 flex flex-col items-center text-center">
            <DoomLogo size={56} thinking theme={theme} className="mb-3" />
            <h1 className="font-serif text-3xl font-semibold tracking-tight text-[var(--text-main)]">
              DOOM
            </h1>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Liquid Aura · Emerald Intelligence Workspace
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-3.5">
            <input
              type="email"
              required
              placeholder="Email address"
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              className="w-full rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] px-4 py-3 text-sm text-[var(--text-main)] outline-none focus:border-[var(--accent)]"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Password"
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              className="w-full rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] px-4 py-3 text-sm text-[var(--text-main)] outline-none focus:border-[var(--accent)]"
            />
            {authError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {authError}
              </div>
            )}
            <button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-950/40 transition hover:brightness-110 disabled:opacity-60"
            >
              {authBusy ? "Authenticating..." : authMode === "signin" ? "Enter DOOM" : "Create Private Account"}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between text-xs text-[var(--text-muted)]">
            <button
              type="button"
              onClick={() => setAuthMode((m) => (m === "signin" ? "signup" : "signin"))}
              className="hover:text-[var(--accent)]"
            >
              {authMode === "signin" ? "Need an account? Sign up" : "Already have an account? Sign in"}
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              className="flex items-center gap-1 hover:text-[var(--text-main)]"
            >
              {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {theme === "dark" ? "Light" : "Dark"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative flex h-screen w-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-main)]"
      onDragOver={(e) => {
        e.preventDefault();
        setDraggingOver(true);
      }}
      onDragLeave={() => setDraggingOver(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setDraggingOver(false);
        if (e.dataTransfer.files?.length) await ingestFiles(e.dataTransfer.files);
      }}
    >
      {/* Ambient Liquid Aura Emerald Background Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="liquid-aura-orb-1 absolute -left-28 -top-28 h-[520px] w-[520px] rounded-full blur-3xl" />
        <div className="liquid-aura-orb-2 absolute -bottom-36 right-[-8%] h-[560px] w-[560px] rounded-full blur-3xl" />
        <div className="liquid-aura-orb-3 absolute left-1/3 top-1/3 h-[380px] w-[380px] rounded-full blur-3xl" />
      </div>

      {/* Drag & Drop Glass Overlay */}
      {draggingOver && (
        <div className="fixed inset-4 z-50 flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-emerald-400 bg-emerald-950/70 backdrop-blur-xl">
          <Upload className="h-10 w-10 text-emerald-300" />
          <div className="text-lg font-semibold text-white">Drop PDFs, code, or screenshots into DOOM</div>
        </div>
      )}

      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.pdf,.txt,.md,.csv,.json,.js,.ts,.tsx,.py,.html,.css,.sql,.java,.cpp,.c"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) ingestFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* SLIM FLOATING LIQUID ICON RAIL (Desktop — NOT a Claude sidebar!) */}
      <aside className="relative z-20 hidden w-[74px] shrink-0 flex-col items-center justify-between py-4 pl-3 sm:flex">
        <div className="glass-panel flex flex-col items-center gap-2 rounded-3xl px-2 py-3 shadow-xl">
          <button
            type="button"
            title="New Chat"
            onClick={() => startNewChat(null)}
            className="group relative rounded-2xl p-1 transition hover:scale-105"
          >
            <DoomLogo size={34} thinking={sending} theme={theme} />
          </button>

          <div className="my-1 h-px w-7 bg-[var(--border-glass)]" />

          <button
            type="button"
            title="New Chat"
            onClick={() => startNewChat(activeProjectId)}
            className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-[var(--accent)] transition hover:bg-emerald-500/25"
          >
            <Plus className="h-4 w-4" />
          </button>

          <button
            type="button"
            title="Chat History (Ctrl+K)"
            onClick={() => {
              setActiveNav("chats");
              setDrawerOpen(true);
            }}
            className={`flex h-10 w-10 items-center justify-center rounded-2xl transition ${
              drawerOpen && activeNav === "chats"
                ? "bg-emerald-500/20 text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:bg-emerald-500/10 hover:text-[var(--text-main)]"
            }`}
          >
            <MessageSquare className="h-4 w-4" />
          </button>

          <button
            type="button"
            title="Projects & PDF Vault"
            onClick={() => {
              setActiveNav("projects");
              setDrawerOpen(true);
            }}
            className={`flex h-10 w-10 items-center justify-center rounded-2xl transition ${
              drawerOpen && activeNav === "projects"
                ? "bg-emerald-500/20 text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:bg-emerald-500/10 hover:text-[var(--text-main)]"
            }`}
          >
            <FolderKanban className="h-4 w-4" />
          </button>

          <button
            type="button"
            title="Memory Vault"
            onClick={() => {
              setActiveNav("memory");
              setDrawerOpen(true);
            }}
            className={`flex h-10 w-10 items-center justify-center rounded-2xl transition ${
              drawerOpen && activeNav === "memory"
                ? "bg-emerald-500/20 text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:bg-emerald-500/10 hover:text-[var(--text-main)]"
            }`}
          >
            <Brain className="h-4 w-4" />
          </button>

          {artifacts.length > 0 && (
            <button
              type="button"
              title="Toggle Artifacts Studio"
              onClick={() => setStudioOpen((v) => !v)}
              className={`flex h-10 w-10 items-center justify-center rounded-2xl transition ${
                studioOpen
                  ? "bg-emerald-500/25 text-[var(--accent)]"
                  : "text-[var(--text-muted)] hover:bg-emerald-500/10"
              }`}
            >
              <Layers className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="glass-panel flex flex-col items-center gap-2 rounded-3xl px-2 py-3 shadow-xl">
          <button
            type="button"
            title="Switch Dark / Light Aura"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            className="flex h-10 w-10 items-center justify-center rounded-2xl text-[var(--text-muted)] transition hover:bg-emerald-500/10 hover:text-[var(--text-main)]"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            title="DOOM Settings & Cloud Health"
            onClick={() => {
              setActiveNav("settings");
              setDrawerOpen(true);
            }}
            className="flex h-10 w-10 items-center justify-center rounded-2xl text-[var(--text-muted)] transition hover:bg-emerald-500/10 hover:text-[var(--text-main)]"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* FLOATING LIQUID SLIDE-OVER DRAWER (Chats · Projects · Memory · Settings) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="glass-strong relative z-10 m-3 flex w-[340px] max-w-[90vw] flex-col overflow-hidden rounded-3xl shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border-glass)] px-4 py-3.5">
              <div className="flex items-center gap-2.5">
                <DoomLogo size={28} theme={theme} />
                <div>
                  <div className="text-sm font-semibold tracking-wide">DOOM</div>
                  <div className="text-[10px] text-[var(--accent)]">Liquid Aura · Emerald</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-xl p-1.5 text-[var(--text-muted)] hover:bg-emerald-500/10 hover:text-[var(--text-main)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Drawer Nav Tabs */}
            <div className="grid grid-cols-4 gap-1 border-b border-[var(--border-glass)] p-2 text-[11px]">
              {(
                [
                  ["chats", "Chats"],
                  ["projects", "Projects"],
                  ["memory", "Memory"],
                  ["settings", "Settings"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveNav(id)}
                  className={`rounded-xl py-1.5 font-medium transition ${
                    activeNav === id
                      ? "bg-emerald-500/20 text-[var(--accent)]"
                      : "text-[var(--text-muted)] hover:bg-emerald-500/10"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-3.5">
              {activeNav === "chats" && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
                      <input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search chats..."
                        className="w-full rounded-xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] py-2 pl-8 pr-3 text-xs outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => startNewChat(null)}
                      className="rounded-xl bg-emerald-500/20 px-3 py-2 text-xs font-medium text-[var(--accent)] hover:bg-emerald-500/30"
                    >
                      + New
                    </button>
                  </div>

                  {activeProject && (
                    <div className="flex items-center justify-between rounded-xl border border-[var(--border-strong)] bg-[var(--accent-soft)] px-3 py-2 text-xs">
                      <span className="truncate font-medium">Project: {activeProject.name}</span>
                      <button
                        type="button"
                        onClick={() => setActiveProjectId(null)}
                        className="text-[11px] text-[var(--accent)] underline"
                      >
                        Show all
                      </button>
                    </div>
                  )}

                  {groupedThreads.length === 0 ? (
                    <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                      No conversations yet. Start fresh in the Liquid Aura canvas.
                    </div>
                  ) : (
                    groupedThreads.map((grp) => (
                      <div key={grp.label} className="space-y-1">
                        <div className="px-2 pt-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          {grp.label}
                        </div>
                        {grp.items.map((t) => (
                          <div
                            key={t.id}
                            className={`group flex items-center justify-between gap-1 rounded-xl px-2.5 py-2 text-xs transition ${
                              activeThreadId === t.id
                                ? "bg-emerald-500/20 font-medium text-[var(--text-main)]"
                                : "text-[var(--text-muted)] hover:bg-emerald-500/10 hover:text-[var(--text-main)]"
                            }`}
                          >
                            {renamingThreadId === t.id ? (
                              <input
                                autoFocus
                                value={renamingTitle}
                                onChange={(e) => setRenamingTitle(e.target.value)}
                                onBlur={() => commitRenameThread(t.id)}
                                onKeyDown={(e) => e.key === "Enter" && commitRenameThread(t.id)}
                                className="w-full rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-xs outline-none"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveThreadId(t.id);
                                  setActiveProjectId(t.node_id);
                                  setDrawerOpen(false);
                                }}
                                className="flex-1 truncate text-left"
                              >
                                {t.title}
                              </button>
                            )}
                            <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                              <button
                                type="button"
                                title="Star"
                                onClick={() => toggleStarThread(t)}
                                className="rounded p-1 hover:bg-emerald-500/15"
                              >
                                <Star
                                  className={`h-3 w-3 ${
                                    t.starred ? "fill-amber-400 text-amber-400" : ""
                                  }`}
                                />
                              </button>
                              <button
                                type="button"
                                title="Rename"
                                onClick={() => {
                                  setRenamingThreadId(t.id);
                                  setRenamingTitle(t.title);
                                }}
                                className="rounded p-1 hover:bg-emerald-500/15"
                              >
                                <Edit3 className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                title="Delete"
                                onClick={() => deleteThread(t.id)}
                                className="rounded p-1 hover:text-rose-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeNav === "projects" && (
                <div className="space-y-4">
                  <div className="space-y-2 rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] p-3">
                    <div className="text-xs font-semibold">Create New Project</div>
                    <input
                      value={newProjName}
                      onChange={(e) => setNewProjName(e.target.value)}
                      placeholder="Project name (e.g. Teenovate India)"
                      className="w-full rounded-xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                    />
                    <input
                      value={newProjDesc}
                      onChange={(e) => setNewProjDesc(e.target.value)}
                      placeholder="Short description (optional)"
                      className="w-full rounded-xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                    />
                    <textarea
                      rows={2}
                      value={newProjPrompt}
                      onChange={(e) => setNewProjPrompt(e.target.value)}
                      placeholder="Custom instructions for every chat in this project..."
                      className="w-full resize-none rounded-xl border border-[var(--border-glass)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={handleCreateProject}
                      className="w-full rounded-xl bg-emerald-500 py-2 text-xs font-semibold text-white hover:bg-emerald-400"
                    >
                      + Create Project
                    </button>
                  </div>

                  {projects.length === 0 ? (
                    <div className="py-6 text-center text-xs text-[var(--text-muted)]">
                      No projects yet. Create one above to keep persistent PDFs & instructions.
                    </div>
                  ) : (
                    projects.map((proj) => {
                      const files = projectFiles[proj.id] || [];
                      return (
                        <div
                          key={proj.id}
                          className={`space-y-2 rounded-2xl border p-3 transition ${
                            activeProjectId === proj.id
                              ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                              : "border-[var(--border-glass)] bg-[var(--bg-elevated)]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                startNewChat(proj.id);
                              }}
                              className="truncate text-left text-xs font-semibold hover:text-[var(--accent)]"
                            >
                              {proj.name}
                            </button>
                            <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-[var(--accent)]">
                              {files.length} files
                            </span>
                          </div>
                          {proj.description && (
                            <div className="text-[11px] text-[var(--text-muted)]">{proj.description}</div>
                          )}
                          <div className="flex flex-wrap gap-1">
                            {files.map((f) => (
                              <span
                                key={f.id}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-glass)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px]"
                              >
                                <FileText className="h-2.5 w-2.5 text-[var(--accent)]" />
                                {f.name.slice(0, 20)}
                              </span>
                            ))}
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            <label className="cursor-pointer rounded-lg border border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] hover:bg-emerald-500/15">
                              + Add PDF / Doc
                              <input
                                ref={projFileInputRef}
                                type="file"
                                multiple
                                accept=".pdf,.txt,.md,.csv,.json,.js,.ts,.py"
                                className="hidden"
                                onChange={(e) => {
                                  handleUploadProjectFile(proj.id, e.target.files);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => startNewChat(proj.id)}
                              className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-medium text-[var(--text-main)]"
                            >
                              New chat
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {activeNav === "memory" && (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <input
                      value={newMemoryText}
                      onChange={(e) => setNewMemoryText(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleAddMemory()}
                      placeholder="Save a persistent memory..."
                      className="flex-1 rounded-xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={handleAddMemory}
                      className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-white"
                    >
                      Save
                    </button>
                  </div>
                  {memories.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                      Memories added here are remembered across every chat.
                    </div>
                  ) : (
                    memories.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] p-3 text-xs"
                      >
                        <span className="leading-relaxed">{m.content}</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemory(m.id)}
                          className="shrink-0 text-[var(--text-muted)] hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeNav === "settings" && (
                <div className="space-y-4 text-xs">
                  {/* Live Cipher Preview */}
                  <div className="flex items-center justify-between rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] p-3.5">
                    <div className="flex items-center gap-3">
                      <DoomLogo size={44} thinking={previewSpin} theme={theme} />
                      <div>
                        <div className="font-semibold">Dual-D Cipher</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Liquid Aura · Emerald
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewSpin((v) => !v)}
                      className="rounded-xl border border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-medium"
                    >
                      {previewSpin ? "Pause" : "Spin"}
                    </button>
                  </div>

                  {/* Cloud Key Health Matrix */}
                  <div className="space-y-2 rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] p-3.5">
                    <div className="font-semibold">₹0 Cloud Connectors</div>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      {[
                        ["Groq LPU", health?.groq],
                        ["Gemini 1M", health?.gemini],
                        ["OpenRouter", health?.openrouter],
                        ["Serper Google", health?.serper],
                        ["Tavily Web", health?.tavily],
                        ["Firecrawl Web", health?.firecrawl],
                        ["SerpApi Google", health?.serpapi],
                        ["Cloudflare FLUX", health?.cloudflare],
                        ["Pollinations", health?.pollinations],
                        ["ElevenLabs", health?.elevenlabs],
                      ].map(([label, ok]) => (
                        <div
                          key={String(label)}
                          className="flex items-center justify-between rounded-lg bg-[var(--bg-canvas)] px-2.5 py-1.5"
                        >
                          <span>{label}</span>
                          <span
                            className={`h-2 w-2 rounded-full ${
                              ok ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-zinc-600"
                            }`}
                          />
                        </div>
                      ))}
                    </div>
                    {!hasSearchKey && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                        Add free <strong>SERPER_API_KEY</strong> (serper.dev) or{" "}
                        <strong>TAVILY_API_KEY</strong> (tavily.com) in Vercel for guaranteed Google
                        verification on brand/fact checks.
                      </div>
                    )}
                  </div>

                  {/* Sign Out */}
                  {user && supabase && (
                    <div className="flex items-center justify-between border-t border-[var(--border-glass)] pt-3">
                      <span className="truncate text-[11px] text-[var(--text-muted)]">
                        {user.email}
                      </span>
                      <button
                        type="button"
                        onClick={() => supabase.auth.signOut()}
                        className="flex items-center gap-1 rounded-xl border border-rose-500/30 px-3 py-1.5 text-[11px] font-medium text-rose-400 hover:bg-rose-500/10"
                      >
                        <LogOut className="h-3.5 w-3.5" /> Sign out
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MAIN LIQUID AURA WORKSPACE */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col p-2.5 sm:p-4">
        {/* TOP TRANSLUCENT AURA HEADER PILL */}
        <header className="glass-panel mb-3 flex shrink-0 items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 shadow-lg">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-emerald-500/10 hover:text-[var(--text-main)] sm:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="hidden items-center gap-2 rounded-xl px-2 py-1 text-left transition hover:bg-emerald-500/10 sm:flex"
            >
              <span className="font-serif text-lg font-semibold tracking-tight">DOOM</span>
              <span className="rounded-full border border-[var(--border-strong)] bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                Liquid Aura
              </span>
            </button>
            {activeProject && (
              <span className="truncate rounded-xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium">
                {activeProject.name}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {/* Search Mode Telemetry Pill */}
            <button
              type="button"
              onClick={() =>
                setSearchMode((m) => (m === "auto" ? "always" : m === "always" ? "off" : "auto"))
              }
              title="Cycle Web Search: Auto / Always On / Off"
              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
                searchMode === "off"
                  ? "border-[var(--border-glass)] text-[var(--text-muted)]"
                  : "border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)]"
              }`}
            >
              {searchMode === "off" ? (
                <WifiOff className="h-3.5 w-3.5" />
              ) : (
                <Globe className="h-3.5 w-3.5" />
              )}
              <span className="hidden md:inline">
                Web: {searchMode === "auto" ? "Auto" : searchMode === "always" ? "Always" : "Off"}
              </span>
            </button>

            {/* Optional "Hey DOOM" Wake Word Toggle */}
            <button
              type="button"
              title='Say "Hey DOOM" hands-free to launch Jarvis Voice'
              onClick={() => setWakeWordOn((v) => !v)}
              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
                wakeWordOn
                  ? "border-emerald-400 bg-emerald-500/20 text-[var(--accent)]"
                  : "border-[var(--border-glass)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              <span className="hidden md:inline">{wakeWordOn ? '"Hey DOOM" On' : "Hey DOOM"}</span>
            </button>

            {/* Launch Jarvis Real-Time Voice Orb */}
            <button
              type="button"
              onClick={() => setJarvisOpen(true)}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--accent)] transition hover:bg-emerald-500/25"
            >
              <AudioLines className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Jarvis Voice</span>
            </button>

            {/* Artifacts Studio Toggle */}
            {artifacts.length > 0 && (
              <button
                type="button"
                onClick={() => setStudioOpen((v) => !v)}
                className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
                  studioOpen
                    ? "border-emerald-400 bg-emerald-500/20 text-[var(--accent)]"
                    : "border-[var(--border-glass)] text-[var(--text-main)]"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Studio ({artifacts.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-glass)] text-[var(--text-muted)] hover:text-[var(--text-main)] sm:hidden"
            >
              {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </header>

        {/* SPLIT BODY: CHAT STREAM + LIQUID ARTIFACTS STUDIO */}
        <div className="flex min-h-0 flex-1 gap-3.5 overflow-hidden">
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {/* Messages or Centered Liquid Aura Home */}
            <div
              ref={scrollRef}
              onScroll={handleScroll}
              className="flex-1 overflow-y-auto px-2 pb-4 sm:px-6"
            >
              {messages.length === 0 ? (
                <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center py-10 text-center">
                  <div className="relative mb-5">
                    <div className="absolute -inset-6 rounded-full bg-emerald-500/20 blur-2xl" />
                    <DoomLogo size={72} thinking={sending} theme={theme} className="relative" />
                  </div>
                  <h2 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
                    What shall we verify or build?
                  </h2>
                  <p className="mt-2 max-w-md text-xs leading-relaxed text-[var(--text-muted)] sm:text-sm">
                    Live Google/Web grounding prevents hallucinations. Drop PDFs, paste screenshots
                    with <kbd className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px]">Ctrl+V</kbd>, or launch interactive apps in Liquid Studio.
                  </p>

                  {/* 1-Click Liquid Skill Pills */}
                  <div className="mt-7 grid w-full max-w-xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {LIQUID_SKILL_PILLS.map((pill) => {
                      const Icon = pill.icon;
                      return (
                        <button
                          key={pill.label}
                          type="button"
                          onClick={() => sendMessage(pill.prompt)}
                          className="glass-panel group flex items-center gap-3 rounded-2xl px-4 py-3 text-left transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]"
                        >
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-[var(--accent)] transition group-hover:scale-105">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[var(--text-main)]">
                              {pill.label}
                            </div>
                            <div className="truncate text-[11px] text-[var(--text-muted)]">
                              {pill.prompt}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="mx-auto max-w-3xl space-y-6 py-4">
                  {messages.map((msg, idx) => {
                    const isLastAssistant =
                      msg.role === "assistant" && idx === messages.length - 1;
                    const isStreamingThis = sending && isLastAssistant;

                    if (msg.role === "user") {
                      return (
                        <div key={msg.id} className="group flex flex-col items-end gap-1.5">
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="flex flex-wrap justify-end gap-2">
                              {msg.attachments.map((att, ai) =>
                                att.kind === "image" && att.dataUrl ? (
                                  <img
                                    key={ai}
                                    src={att.dataUrl}
                                    alt={att.name}
                                    className="h-28 w-auto rounded-2xl border border-[var(--border-strong)] object-cover shadow-md"
                                  />
                                ) : (
                                  <span
                                    key={ai}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-glass)] bg-[var(--bg-glass)] px-3 py-1.5 text-xs"
                                  >
                                    <FileText className="h-3.5 w-3.5 text-[var(--accent)]" />
                                    {att.name}
                                  </span>
                                )
                              )}
                            </div>
                          )}

                          {editingMsgId === msg.id ? (
                            <div className="glass-strong w-full max-w-xl rounded-2xl p-3">
                              <textarea
                                rows={3}
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                className="w-full resize-none bg-transparent text-sm outline-none"
                              />
                              <div className="mt-2 flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingMsgId(null)}
                                  className="rounded-xl px-3 py-1 text-xs text-[var(--text-muted)]"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => submitEditedPrompt(idx)}
                                  className="rounded-xl bg-emerald-500 px-3 py-1 text-xs font-semibold text-white"
                                >
                                  Save & Branch
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="relative max-w-[85%] rounded-3xl rounded-tr-md border border-[var(--border-strong)] bg-[var(--bg-user-pill)] px-4 py-3 text-sm leading-relaxed backdrop-blur-md">
                              <div className="whitespace-pre-wrap">{msg.content}</div>
                              <button
                                type="button"
                                title="Edit & Branch"
                                onClick={() => {
                                  setEditingMsgId(msg.id);
                                  setEditingText(msg.content);
                                }}
                                className="absolute -left-8 top-2 rounded-lg p-1.5 text-[var(--text-muted)] opacity-0 transition hover:bg-emerald-500/10 hover:text-[var(--text-main)] group-hover:opacity-100"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    }

                    const sources = msg.sources || [];
                    const isVerified = Boolean(msg.search_verified && sources.length > 0);

                    return (
                      <div key={msg.id} className="flex items-start gap-3.5">
                        <div className="mt-1 shrink-0">
                          <DoomLogo size={30} thinking={isStreamingThis} theme={theme} />
                        </div>

                        <div className="min-w-0 flex-1 space-y-2.5">
                          {/* Verification & Model Telemetry Strip */}
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            {isVerified ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSources((prev) => ({
                                    ...prev,
                                    [msg.id]: !prev[msg.id],
                                  }))
                                }
                                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 font-medium text-[var(--accent)] transition hover:bg-emerald-500/25"
                              >
                                <ShieldCheck className="h-3 w-3" />
                                Web Verified ({sources.length} sources)
                                {expandedSources[msg.id] ? (
                                  <ChevronDown className="h-3 w-3" />
                                ) : (
                                  <ChevronRight className="h-3 w-3" />
                                )}
                              </button>
                            ) : !isStreamingThis ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-glass)] bg-[var(--bg-glass)] px-2.5 py-0.5 text-[var(--text-muted)]">
                                <Sparkles className="h-3 w-3" />
                                Offline Memory
                              </span>
                            ) : null}

                            {msg.model && (
                              <span className="text-[10px] text-[var(--text-muted)]">
                                {msg.engine ? `${msg.engine} · ` : ""}
                                {msg.model}
                              </span>
                            )}
                          </div>

                          {/* Expandable Live Google/Web Source Cards */}
                          {isVerified && expandedSources[msg.id] && (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {sources.map((src, si) => (
                                <a
                                  key={si}
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="glass-panel flex flex-col gap-1 rounded-2xl p-3 text-xs transition hover:border-[var(--accent)]"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="truncate font-semibold text-[var(--text-main)]">
                                      {src.title}
                                    </span>
                                    <ExternalLink className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                                  </div>
                                  <span className="truncate text-[10px] text-[var(--accent)]">
                                    {getHostname(src.url)}
                                  </span>
                                  {src.snippet && (
                                    <span className="line-clamp-2 text-[11px] text-[var(--text-muted)]">
                                      {src.snippet}
                                    </span>
                                  )}
                                </a>
                              ))}
                            </div>
                          )}

                          {/* Collapsible Extended Thinking Drawer */}
                          {msg.reasoning && (
                            <div className="rounded-2xl border border-[var(--border-glass)] bg-[var(--bg-glass)]">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedThinking((prev) => ({
                                    ...prev,
                                    [msg.id]: !prev[msg.id],
                                  }))
                                }
                                className="flex w-full items-center justify-between px-3.5 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)]"
                              >
                                <span className="flex items-center gap-2">
                                  <Brain className="h-3.5 w-3.5 text-[var(--accent)]" />
                                  Thought process
                                </span>
                                {expandedThinking[msg.id] ? (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" />
                                )}
                              </button>
                              {expandedThinking[msg.id] && (
                                <div className="border-t border-[var(--border-glass)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text-muted)] whitespace-pre-wrap">
                                  {msg.reasoning}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Generated Cloud Image or Video */}
                          {msg.image_url && (
                            <div className="overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-black/30">
                              <img
                                src={msg.image_url}
                                alt="DOOM Generated"
                                className="max-h-[460px] w-auto object-contain"
                              />
                            </div>
                          )}
                          {msg.video_url && (
                            <video
                              src={msg.video_url}
                              controls
                              className="max-h-[420px] w-full rounded-2xl border border-[var(--border-strong)]"
                            />
                          )}

                          {/* Main Message Body or Live Status */}
                          {msg.content ? (
                            <RichMessageBody
                              content={msg.content}
                              artifact={msg.forge_artifact}
                              onOpenArtifact={(art) => {
                                setArtifacts((prev) =>
                                  prev.some((a) => a.id === art.id) ? prev : [...prev, art]
                                );
                                setActiveArtifactId(art.id);
                                setStudioOpen(true);
                              }}
                            />
                          ) : isStreamingThis ? (
                            <div className="flex items-center gap-2.5 py-2 text-xs font-medium text-[var(--accent)]">
                              <span className="h-2 w-2 animate-ping rounded-full bg-emerald-400" />
                              <span>{statusLabel || "Synthesizing response..."}</span>
                            </div>
                          ) : null}

                          {/* Action Row */}
                          {!isStreamingThis && msg.content && (
                            <div className="flex items-center gap-1 pt-1 text-[11px] text-[var(--text-muted)]">
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(msg.content);
                                  setCopiedId(msg.id);
                                  setTimeout(() => setCopiedId(null), 1500);
                                }}
                                className="flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-emerald-500/10 hover:text-[var(--text-main)]"
                              >
                                {copiedId === msg.id ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                {copiedId === msg.id ? "Copied" : "Copy"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  speakingMsgId === msg.id ? stopSpeaking() : speakMessage(msg)
                                }
                                className="flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-emerald-500/10 hover:text-[var(--text-main)]"
                              >
                                {speakingMsgId === msg.id ? (
                                  <VolumeX className="h-3.5 w-3.5 text-emerald-400" />
                                ) : (
                                  <Volume2 className="h-3.5 w-3.5" />
                                )}
                                {speakingMsgId === msg.id ? "Stop" : "Listen"}
                              </button>
                              {isLastAssistant && (
                                <button
                                  type="button"
                                  onClick={regenerateLast}
                                  className="flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-emerald-500/10 hover:text-[var(--text-main)]"
                                >
                                  <RefreshCw className="h-3.5 w-3.5" /> Regenerate
                                </button>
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

            {/* Error Banner with 1-Click Prompt Recovery */}
            {errorBanner && (
              <div className="mx-auto mb-2 flex w-full max-w-3xl items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200 backdrop-blur-md">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                  <span>{errorBanner}</span>
                </div>
                <div className="flex items-center gap-2">
                  {lastFailedPrompt && (
                    <button
                      type="button"
                      onClick={() => {
                        setInput(lastFailedPrompt);
                        setErrorBanner("");
                        textareaRef.current?.focus();
                      }}
                      className="rounded-lg bg-rose-500/25 px-2.5 py-1 font-medium text-white hover:bg-rose-500/40"
                    >
                      Restore prompt
                    </button>
                  )}
                  <button type="button" onClick={() => setErrorBanner("")}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* FLOATING LIQUID GLASS COMPOSER DOCK */}
            <div className="mx-auto w-full max-w-3xl shrink-0 px-1 pb-1">
              <div className="glass-dock relative rounded-3xl p-2.5 transition focus-within:border-[var(--accent)]">
                {/* Attachment Previews */}
                {attachments.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-2 px-1.5 pt-1">
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
                      >
                        {att.kind === "image" && att.dataUrl ? (
                          <img
                            src={att.dataUrl}
                            alt={att.name}
                            className="h-7 w-7 rounded-lg object-cover"
                          />
                        ) : (
                          <FileText className="h-4 w-4 text-[var(--accent)]" />
                        )}
                        <div className="max-w-[160px] truncate">
                          <div className="truncate font-medium">{att.name}</div>
                          {att.warning && (
                            <div className="truncate text-[10px] text-amber-400">{att.warning}</div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setAttachments((p) => p.filter((x) => x.id !== att.id))}
                          className="text-[var(--text-muted)] hover:text-rose-400"
                        >
                          <X className="h-3.5 w-3.5" />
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
                  placeholder="Ask DOOM anything, say 'generate an image of...', drop a PDF, or tap Talk..."
                  className="max-h-44 w-full resize-none bg-transparent px-3 py-2 text-sm text-[var(--text-main)] placeholder:text-[var(--text-muted)] outline-none"
                />

                {/* Bottom Action Bar inside Liquid Dock */}
                <div className="mt-1 flex items-center justify-between gap-2 px-1">
                  <div className="relative flex flex-wrap items-center gap-1.5">
                    {/* + Menu Button */}
                    <button
                      type="button"
                      onClick={() => {
                        setPlusMenuOpen((v) => !v);
                        setStyleSubmenuOpen(false);
                        setModelMenuOpen(false);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] text-[var(--text-main)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      <Plus className="h-4 w-4" />
                    </button>

                    {/* + Floating Popover */}
                    {plusMenuOpen && (
                      <div className="glass-strong absolute bottom-11 left-0 z-30 w-64 rounded-2xl p-2 shadow-2xl">
                        <button
                          type="button"
                          onClick={() => {
                            setPlusMenuOpen(false);
                            fileInputRef.current?.click();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs hover:bg-[var(--accent-soft)]"
                        >
                          <Paperclip className="h-3.5 w-3.5 text-[var(--accent)]" />
                          Add PDF, Code, or Photo
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSearchMode((m) => (m === "off" ? "auto" : m === "auto" ? "always" : "off"));
                          }}
                          className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs hover:bg-[var(--accent-soft)]"
                        >
                          <span className="flex items-center gap-2.5">
                            <Globe className="h-3.5 w-3.5 text-[var(--accent)]" />
                            Live Web Search
                          </span>
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--accent)]">
                            {searchMode}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setExtendedThinking((v) => !v)}
                          className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs hover:bg-[var(--accent-soft)]"
                        >
                          <span className="flex items-center gap-2.5">
                            <Brain className="h-3.5 w-3.5 text-[var(--accent)]" />
                            Extended Thinking
                          </span>
                          <span className="text-[10px] font-semibold text-[var(--accent)]">
                            {extendedThinking ? "ON" : "OFF"}
                          </span>
                        </button>

                        {/* Style Submenu */}
                        <button
                          type="button"
                          onClick={() => setStyleSubmenuOpen((v) => !v)}
                          className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs hover:bg-[var(--accent-soft)]"
                        >
                          <span className="flex items-center gap-2.5">
                            <BookOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
                            Writing Style ({writingStyle})
                          </span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                        {styleSubmenuOpen && (
                          <div className="my-1 space-y-0.5 rounded-xl bg-[var(--bg-canvas)] p-1.5">
                            {STYLE_OPTIONS.map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => {
                                  setWritingStyle(st.id);
                                  setPlusMenuOpen(false);
                                }}
                                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] ${
                                  writingStyle === st.id
                                    ? "bg-emerald-500/20 font-semibold text-[var(--accent)]"
                                    : "hover:bg-emerald-500/10"
                                }`}
                              >
                                <span>{st.label}</span>
                                <span className="text-[10px] text-[var(--text-muted)]">{st.desc}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="my-1 h-px bg-[var(--border-glass)]" />
                        <button
                          type="button"
                          onClick={() => {
                            setInput("/img ");
                            setPlusMenuOpen(false);
                            textareaRef.current?.focus();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs hover:bg-[var(--accent-soft)]"
                        >
                          <ImageIcon className="h-3.5 w-3.5 text-[var(--accent)]" />
                          Generate Cloud Image (/img)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setInput("/video ");
                            setPlusMenuOpen(false);
                            textareaRef.current?.focus();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs hover:bg-[var(--accent-soft)]"
                        >
                          <Video className="h-3.5 w-3.5 text-[var(--accent)]" />
                          Generate Cloud Video (/video)
                        </button>
                      </div>
                    )}

                    {/* Active Compact Chips */}
                    {writingStyle !== "normal" && (
                      <span className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-glass)] bg-[var(--accent-soft)] px-2 py-1 text-[11px] text-[var(--accent)]">
                        {writingStyle}
                        <button type="button" onClick={() => setWritingStyle("normal")}>
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    )}
                    {sessionDocs.length > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] text-[var(--text-muted)]">
                        <FileText className="h-3 w-3 text-[var(--accent)]" />
                        {sessionDocs.length} doc{sessionDocs.length > 1 ? "s" : ""} in memory
                      </span>
                    )}
                  </div>

                  {/* Right Side Controls: Model Picker + Mic + Send/Stop */}
                  <div className="relative flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setModelMenuOpen((v) => !v);
                        setPlusMenuOpen(false);
                      }}
                      className="flex items-center gap-1 rounded-xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-main)] transition hover:border-[var(--accent)]"
                    >
                      <span className="max-w-[115px] truncate">{activeModelMeta.label}</span>
                      <ChevronDown className="h-3 w-3 text-[var(--text-muted)]" />
                    </button>

                    {modelMenuOpen && (
                      <div className="glass-strong absolute bottom-11 right-10 z-30 w-64 rounded-2xl p-1.5 shadow-2xl">
                        {MODEL_OPTIONS.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setModelRoute(m.id);
                              setModelMenuOpen(false);
                            }}
                            className={`flex w-full flex-col rounded-xl px-3 py-2 text-left transition ${
                              modelRoute === m.id
                                ? "bg-emerald-500/20 text-[var(--accent)]"
                                : "hover:bg-emerald-500/10"
                            }`}
                          >
                            <span className="text-xs font-semibold">{m.label}</span>
                            <span className="text-[10px] text-[var(--text-muted)]">{m.sub}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      title="Voice Dictation"
                      onClick={toggleVoice}
                      className={`flex h-8 w-8 items-center justify-center rounded-xl border transition ${
                        listening
                          ? "border-rose-400 bg-rose-500/20 text-rose-400"
                          : "border-[var(--border-glass)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                      }`}
                    >
                      {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    </button>

                    {sending ? (
                      <button
                        type="button"
                        title="Stop Generating"
                        onClick={() => abortRef.current?.abort()}
                        className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500 text-white shadow-md transition hover:bg-rose-400"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" />
                      </button>
                    ) : input.trim() || attachments.length > 0 ? (
                      <button
                        type="button"
                        title="Send Message"
                        onClick={() => sendMessage()}
                        className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-md shadow-emerald-950/40 transition hover:brightness-110"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        title="Talk with DOOM (Jarvis Live Voice)"
                        onClick={() => setJarvisOpen(true)}
                        className="flex h-8 items-center gap-1.5 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 px-3 text-xs font-semibold text-white shadow-md shadow-emerald-950/40 transition hover:brightness-110"
                      >
                        <AudioLines className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Talk</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="mt-1.5 flex items-center justify-between px-3 text-[10px] text-[var(--text-muted)]">
                <span>
                  {messages.length} msgs · Ctrl+K Drawer · Ctrl+V Screenshot Vision
                </span>
                <span>Zero-Hallucination Guardrail Active</span>
              </div>
            </div>
          </div>

          {/* SPLIT-SCREEN LIQUID ARTIFACTS STUDIO */}
          {studioOpen && artifacts.length > 0 && (
            <div className="hidden w-[48%] max-w-[680px] shrink-0 lg:block">
              <ArtifactPreview
                artifacts={artifacts}
                activeId={activeArtifactId}
                onSelect={setActiveArtifactId}
                onClose={() => setStudioOpen(false)}
              />
            </div>
          )}
        </div>
      </div>

      {/* Mobile Fullscreen Artifacts Studio Modal */}
      {studioOpen && artifacts.length > 0 && (
        <div className="fixed inset-2 z-40 lg:hidden">
          <ArtifactPreview
            artifacts={artifacts}
            activeId={activeArtifactId}
            onSelect={setActiveArtifactId}
            onClose={() => setStudioOpen(false)}
          />
        </div>
      )}

      {/* Full-Screen Liquid Aura Jarvis Voice Overlay (Gemini 4 Live + Grounded Groq Fallback) */}
      <JarvisVoiceOverlay
        open={jarvisOpen}
        theme={theme}
        memories={memories.map((m) => m.content)}
        projectContext={
          activeProject
            ? `${activeProject.name}: ${activeProject.system_prompt}\n${(
                projectFiles[activeProject.id] || []
              )
                .map((f) => `[${f.name}] ${f.content.slice(0, 1500)}`)
                .join("\n")}`
            : ""
        }
        recentTranscript={messages
          .slice(-6)
          .map((m) => `${m.role === "user" ? "User" : "DOOM"}: ${m.content.slice(0, 400)}`)
          .join("\n")}
        onClose={() => setJarvisOpen(false)}
        onCommitTurn={commitVoiceTurn}
        onGroundedTurn={runGroundedVoiceTurn}
      />
    </div>
  );
}
