"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Film,
  Folder,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  Layers,
  LogOut,
  Menu,
  Mic,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  PenLine,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Square,
  Sun,
  Trash2,
  Wand2,
  Wrench,
  X,
} from "lucide-react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { extractPdfText, resizeImageToDataUrl } from "@/lib/pdfExtract";
import { DoomLogo } from "@/components/DoomLogo";
import { RichMessageBody } from "@/components/RichMessageBody";
import { ArtifactPreview, buildStandaloneHtmlForNewTab } from "@/components/ArtifactPreview";
import type {
  ChatMessage,
  CloudHealthStatus,
  ComposerMode,
  FontPreset,
  ForgeArtifact,
  MemoryItem,
  NodeFile,
  NodeSpace,
  PendingAttachment,
  RouteMode,
  SourceLink,
  ThemeMode,
  Thread,
  WritingStyle,
} from "@/lib/types";

const ACTION_PILLS = [
  {
    id: "write",
    label: "Write",
    icon: "pen",
    prefill: "Help me write ",
    mode: "chat" as ComposerMode,
  },
  {
    id: "learn",
    label: "Learn",
    icon: "book",
    prefill: "Explain clearly with examples: ",
    mode: "chat" as ComposerMode,
  },
  {
    id: "code",
    label: "Code",
    icon: "code",
    prefill: "Build an interactive ",
    mode: "chat" as ComposerMode,
  },
  {
    id: "image",
    label: "Create image",
    icon: "image",
    prefill: "",
    mode: "image" as ComposerMode,
  },
  {
    id: "video",
    label: "Create video",
    icon: "video",
    prefill: "",
    mode: "video" as ComposerMode,
  },
];

const ROUTE_OPTIONS: { id: RouteMode; label: string; hint: string }[] = [
  { id: "auto", label: "DOOM Auto", hint: "Fast daily chat + smart vision/PDF routing" },
  { id: "groq", label: "DOOM Fast", hint: "Ultra-fast open weights for chat & coding" },
  { id: "gemini", label: "DOOM Vision", hint: "1M context for long PDFs & screenshots" },
  { id: "pro", label: "DOOM Pro", hint: "Deep reasoning with Gemini 4 Hydrogen" },
];

const STYLE_LABELS: Record<WritingStyle, string> = {
  default: "Balanced",
  concise: "Concise",
  explanatory: "Explanatory",
  formal: "Executive",
  replica: "My Replica",
};

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function deriveFirstName(email: string | null): string {
  if (!email) return "";
  const local = email.split("@")[0].replace(/[0-9._-]+/g, " ").trim();
  const first = local.split(" ")[0] || "";
  if (!first || first.length > 16) return "";
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function extractForgeAndClean(
  raw: string,
  existingVersion = 0
): {
  cleanContent: string;
  forgeArtifact: ForgeArtifact | null;
} {
  let text = raw || "";
  let forgeArtifact: ForgeArtifact | null = null;

  const forgeMatch = text.match(
    /<forge\s+title="([^"]+)"\s+type="(html|react|svg|markdown|csv|code|mermaid)">([\s\S]*?)<\/forge>/i
  );

  if (forgeMatch) {
    forgeArtifact = {
      id:
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `fg-${Date.now()}`,
      title: forgeMatch[1].trim(),
      type: forgeMatch[2].toLowerCase() as ForgeArtifact["type"],
      content: forgeMatch[3].trim(),
      version: existingVersion + 1,
    };
    text = text
      .replace(
        /<forge\s+title="[^"]+"\s+type="(html|react|svg|markdown|csv|code|mermaid)">[\s\S]*?<\/forge>/i,
        ""
      )
      .trim();
    if (!text) {
      text = `Created **${forgeArtifact.title}**. Open the Artifacts panel to preview or download.`;
    }
  }

  return { cleanContent: text, forgeArtifact };
}

export default function DoomApp() {
  const supabase = getSupabase();

  // Appearance
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [fontPreset, setFontPreset] = useState<FontPreset>("editorial");
  const [previewThinking, setPreviewThinking] = useState(true);

  // Auth
  const [authChecked, setAuthChecked] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);
  const [localOnlyMode, setLocalOnlyMode] = useState(!isSupabaseConfigured);
  const [showPasswordLogin, setShowPasswordLogin] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Workspace Data (Clean Claude model: General chats + user-created Projects)
  const [projects, setProjects] = useState<NodeSpace[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [projectFiles, setProjectFiles] = useState<NodeFile[]>([]);
  const [sessionDocs, setSessionDocs] = useState<{ name: string; content: string }[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [replicaVoice, setReplicaVoice] = useState("");
  const [replicaSaved, setReplicaSaved] = useState(false);

  // Routing & Composer state
  const [routeMode, setRouteMode] = useState<RouteMode>("auto");
  const [composerMode, setComposerMode] = useState<ComposerMode>("chat");
  const [writingStyle, setWritingStyle] = useState<WritingStyle>("default");
  const [enableSearch, setEnableSearch] = useState(false);
  const [enableTools, setEnableTools] = useState(false);
  const [health, setHealth] = useState<CloudHealthStatus>({
    groqConfigured: false,
    groqModel: "openai/gpt-oss-120b",
    geminiConfigured: false,
    geminiModel: "gemini-3.8-flash",
    geminiProModel: "gemini-4-hydrogen",
    openRouterConfigured: false,
    cloudflareConfigured: false,
    pollinationsConfigured: false,
    tavilyConfigured: false,
    checkedAt: "",
  });
  const [checkingHealth, setCheckingHealth] = useState(false);

  // UI controls
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showNewProject, setShowNewProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [projectPanelOpen, setProjectPanelOpen] = useState(false);
  const [directiveDraft, setDirectiveDraft] = useState("");
  const [composerMenuOpen, setComposerMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"general" | "replica" | "memory" | "services">(
    "general"
  );
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");

  // Artifacts / Right Pane
  const [forgeOpen, setForgeOpen] = useState(false);
  const [forgeTab, setForgeTab] = useState<"preview" | "code">("preview");
  const [forgeHistory, setForgeHistory] = useState<ForgeArtifact[]>([]);
  const [activeForgeIdx, setActiveForgeIdx] = useState(0);
  const [iterateInput, setIterateInput] = useState("");

  // Messaging & Smart Scroll
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [sending, setSending] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [statusLabel, setStatusLabel] = useState("");
  const [renderSeconds, setRenderSeconds] = useState(0);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgText, setEditingMsgText] = useState("");
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [newMemory, setNewMemory] = useState("");

  // Refs
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const abortControllerRef = useRef<AbortController | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const chatAttachRef = useRef<HTMLInputElement>(null);
  const projectFileRef = useRef<HTMLInputElement>(null);

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;
  const activeForge = forgeHistory[activeForgeIdx] || null;
  const visibleThreads = activeProjectId
    ? threads.filter((t) => t.node_id === activeProjectId)
    : threads;

  // Hydrate theme & font preferences
  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem("doom_theme");
      if (savedTheme === "light" || savedTheme === "dark") setTheme(savedTheme);
      const savedFont = localStorage.getItem("doom_font");
      if (savedFont === "editorial" || savedFont === "modern") setFontPreset(savedFont);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("doom_theme", theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem("doom_font", fontPreset);
    } catch {
      // ignore
    }
  }, [fontPreset]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setPaletteOpen(false);
        setComposerMenuOpen(false);
        setModelMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!sending) {
      setRenderSeconds(0);
      return;
    }
    const timer = setInterval(() => setRenderSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [sending]);

  // SMART SCROLL: Never hijack scrolling up during streaming
  const handleChatScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = dist < 120;
    isNearBottomRef.current = nearBottom;
    setShowScrollToBottom(!nearBottom && messages.length > 0);
  };

  useEffect(() => {
    if (isNearBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "auto" });
    }
  }, [messages]);

  const scrollToBottomNow = () => {
    isNearBottomRef.current = true;
    setShowScrollToBottom(false);
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const checkHealth = async () => {
    setCheckingHealth(true);
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (res.ok) setHealth(await res.json());
    } catch {
      // ignore
    } finally {
      setCheckingHealth(false);
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  async function verifyAllowedEmail(email: string | null) {
    if (!email) return true;
    try {
      const res = await fetch("/api/auth/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (res.ok) {
        const data = await res.json();
        return Boolean(data.allowed);
      }
    } catch {
      // allow on transient error
    }
    return true;
  }

  // Auth listener
  useEffect(() => {
    if (!supabase) {
      setLocalOnlyMode(true);
      setAuthChecked(true);
      return;
    }

    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session?.user) {
        const email = data.session.user.email || null;
        const ok = await verifyAllowedEmail(email);
        if (!ok) {
          setAccessDenied(true);
          await supabase.auth.signOut();
        } else {
          setAccessDenied(false);
          setUserId(data.session.user.id);
          setUserEmail(email);
        }
      }
      setAuthChecked(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        const email = session.user.email || null;
        const ok = await verifyAllowedEmail(email);
        if (!ok) {
          setAccessDenied(true);
          await supabase.auth.signOut();
          setUserId(null);
          return;
        }
        setAccessDenied(false);
        setUserId(session.user.id);
        setUserEmail(email);
      } else {
        setUserId(null);
        setUserEmail(null);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (userId && supabase && !localOnlyMode) {
      loadSupabaseWorkspace(userId);
    }
  }, [userId, localOnlyMode]);

  async function loadSupabaseWorkspace(uid: string) {
    if (!supabase) return;
    const [{ data: nodeData }, { data: threadData }, { data: memData }] = await Promise.all([
      supabase
        .from("nodes")
        .select("*")
        .eq("user_id", uid)
        .order("created_at", { ascending: true }),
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

    const userNodes = ((nodeData as NodeSpace[]) || []).filter((n) => n.slug !== "__general__");
    setProjects(userNodes);
    setThreads((threadData as Thread[]) || []);

    const allMems = (memData as MemoryItem[]) || [];
    const replicaEntry = allMems.find((m) => m.category === "replica_profile");
    if (replicaEntry) setReplicaVoice(replicaEntry.content);
    setMemories(allMems.filter((m) => m.category !== "replica_profile"));
  }

  async function loadProjectFiles(projectId: string | null) {
    if (!projectId || localOnlyMode || !supabase) {
      setProjectFiles([]);
      return;
    }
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
    isNearBottomRef.current = true;
  }

  function startFreshChat(keepProject = true) {
    if (!keepProject) {
      setActiveProjectId(null);
      setProjectFiles([]);
    }
    setActiveThreadId(null);
    setMessages([]);
    setSessionDocs([]);
    setForgeHistory([]);
    setForgeOpen(false);
    setComposerMode("chat");
    setMobileSidebarOpen(false);
    setTimeout(() => composerInputRef.current?.focus(), 60);
  }

  // Ensures a thread row exists in Supabase (gracefully handles older DBs where threads.node_id is NOT NULL!)
  async function ensureActiveThread(initialTitle: string): Promise<string> {
    if (activeThreadId) return activeThreadId;

    if (localOnlyMode || !supabase || !userId) {
      const localId = `local-thread-${Date.now()}`;
      const nt: Thread = {
        id: localId,
        node_id: activeProjectId,
        title: initialTitle,
        updated_at: new Date().toISOString(),
      };
      setThreads((prev) => [nt, ...prev]);
      setActiveThreadId(localId);
      return localId;
    }

    const { data, error } = await supabase
      .from("threads")
      .insert({
        user_id: userId,
        node_id: activeProjectId,
        title: initialTitle,
      })
      .select("*")
      .single();

    if (data && !error) {
      const created = data as Thread;
      setThreads((prev) => [created, ...prev]);
      setActiveThreadId(created.id);
      return created.id;
    }

    // Backwards-compatibility fallback if existing Supabase schema still has node_id NOT NULL
    let fallbackNodeId = activeProjectId;
    if (!fallbackNodeId) {
      const { data: existingGen } = await supabase
        .from("nodes")
        .select("id")
        .eq("user_id", userId)
        .eq("slug", "__general__")
        .maybeSingle();

      if (existingGen?.id) {
        fallbackNodeId = existingGen.id;
      } else {
        const { data: createdGen } = await supabase
          .from("nodes")
          .insert({
            user_id: userId,
            name: "General",
            slug: "__general__",
            description: "",
            system_prompt: "",
          })
          .select("id")
          .single();
        fallbackNodeId = createdGen?.id || null;
      }
    }

    const { data: retryData } = await supabase
      .from("threads")
      .insert({
        user_id: userId,
        node_id: fallbackNodeId,
        title: initialTitle,
      })
      .select("*")
      .single();

    if (retryData) {
      const created = retryData as Thread;
      setThreads((prev) => [created, ...prev]);
      setActiveThreadId(created.id);
      return created.id;
    }

    const fallbackId = `local-thread-${Date.now()}`;
    setActiveThreadId(fallbackId);
    return fallbackId;
  }

  async function deleteThread(threadId: string, e: React.MouseEvent) {
    e.stopPropagation();
    setThreads((prev) => prev.filter((t) => t.id !== threadId));
    if (!localOnlyMode && supabase) {
      await supabase.from("threads").delete().eq("id", threadId);
    }
    if (activeThreadId === threadId) {
      startFreshChat(true);
    }
  }

  async function createProject() {
    if (!newProjectName.trim()) return;
    const name = newProjectName.trim();
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const payload = {
      name,
      slug,
      description: "",
      system_prompt: "",
    };

    if (localOnlyMode || !supabase || !userId) {
      const created: NodeSpace = { ...payload, id: `local-proj-${Date.now()}` };
      setProjects((prev) => [...prev, created]);
      setActiveProjectId(created.id);
      setProjectFiles([]);
      setActiveThreadId(null);
      setMessages([]);
      setNewProjectName("");
      setShowNewProject(false);
      return;
    }

    const { data } = await supabase
      .from("nodes")
      .insert({ ...payload, user_id: userId })
      .select("*")
      .single();

    if (data) {
      const created = data as NodeSpace;
      setProjects((prev) => [...prev, created]);
      setActiveProjectId(created.id);
      await loadProjectFiles(created.id);
      setActiveThreadId(null);
      setMessages([]);
    }
    setNewProjectName("");
    setShowNewProject(false);
  }

  async function deleteProject(projId: string, e: React.MouseEvent) {
    e.stopPropagation();
    setProjects((prev) => prev.filter((p) => p.id !== projId));
    if (!localOnlyMode && supabase) {
      await supabase.from("nodes").delete().eq("id", projId);
    }
    if (activeProjectId === projId) {
      startFreshChat(false);
    }
  }

  async function saveProjectDirective() {
    if (!activeProject) return;
    setProjects((prev) =>
      prev.map((p) => (p.id === activeProject.id ? { ...p, system_prompt: directiveDraft } : p))
    );
    if (!localOnlyMode && supabase) {
      await supabase
        .from("nodes")
        .update({ system_prompt: directiveDraft })
        .eq("id", activeProject.id);
    }
    setProjectPanelOpen(false);
  }

  async function saveDocumentToContext(name: string, textContent: string, sizeBytes: number) {
    // Always remember in active session docs (works even outside a Project!)
    setSessionDocs((prev) => [
      { name, content: textContent },
      ...prev.filter((d) => d.name !== name),
    ]);

    // If inside a Project, also persist permanently to Supabase node_files
    if (!activeProjectId) return;
    const existing = projectFiles.find((f) => f.name === name);
    if (existing) {
      if (!localOnlyMode && supabase) {
        await supabase
          .from("node_files")
          .update({ content: textContent, size_bytes: sizeBytes })
          .eq("id", existing.id);
      }
      setProjectFiles((prev) =>
        prev.map((f) =>
          f.id === existing.id ? { ...f, content: textContent, size_bytes: sizeBytes } : f
        )
      );
      return;
    }

    if (localOnlyMode || !supabase || !userId) {
      setProjectFiles((prev) => [
        {
          id: `file-${Date.now()}-${Math.random()}`,
          node_id: activeProjectId,
          name,
          content: textContent,
          size_bytes: sizeBytes,
        },
        ...prev,
      ]);
    } else {
      const { data } = await supabase
        .from("node_files")
        .insert({
          user_id: userId,
          node_id: activeProjectId,
          name,
          content: textContent,
          size_bytes: sizeBytes,
        })
        .select("*")
        .single();
      if (data) setProjectFiles((prev) => [data as NodeFile, ...prev]);
    }
  }

  async function handleFileUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    addToComposerChips: boolean
  ) {
    const fileList = e.target.files;
    if (!fileList) return;
    setUploadingFile(true);
    try {
      for (const file of Array.from(fileList)) {
        if (file.type.startsWith("image/") && addToComposerChips) {
          const { dataUrl, mimeType } = await resizeImageToDataUrl(file);
          setAttachments((prev) => [
            ...prev,
            {
              id: `att-${Date.now()}-${Math.random()}`,
              kind: "image",
              name: file.name,
              dataUrl,
              mimeType,
            },
          ]);
        } else if (file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf") {
          if (file.size > 15 * 1024 * 1024) {
            alert(`${file.name} exceeds 15 MB.`);
            continue;
          }
          const extracted = await extractPdfText(file, 65000);
          await saveDocumentToContext(file.name, extracted, file.size);
          if (addToComposerChips) {
            setAttachments((prev) => [
              ...prev,
              {
                id: `att-${Date.now()}-${Math.random()}`,
                kind: "document",
                name: file.name,
                textContent: extracted,
                sizeBytes: file.size,
              },
            ]);
          }
        } else {
          if (file.size > 2 * 1024 * 1024) {
            alert(`${file.name} exceeds 2 MB.`);
            continue;
          }
          const text = await file.text();
          await saveDocumentToContext(file.name, text.slice(0, 65000), file.size);
          if (addToComposerChips) {
            setAttachments((prev) => [
              ...prev,
              {
                id: `att-${Date.now()}-${Math.random()}`,
                kind: "document",
                name: file.name,
                textContent: text.slice(0, 65000),
                sizeBytes: file.size,
              },
            ]);
          }
        }
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not read file.");
    } finally {
      setUploadingFile(false);
      e.target.value = "";
    }
  }

  async function handleComposerPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        e.preventDefault();
        const blob = item.getAsFile();
        if (!blob) continue;
        try {
          const { dataUrl, mimeType } = await resizeImageToDataUrl(blob);
          setAttachments((prev) => [
            ...prev,
            {
              id: `paste-${Date.now()}`,
              kind: "image",
              name: `screenshot-${new Date().toLocaleTimeString().replace(/:/g, "-")}.jpg`,
              dataUrl,
              mimeType,
            },
          ]);
        } catch {
          // ignore
        }
      }
    }
  }

  async function deleteProjectFile(id: string) {
    setProjectFiles((prev) => prev.filter((f) => f.id !== id));
    if (!localOnlyMode && supabase) {
      await supabase.from("node_files").delete().eq("id", id);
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

  async function saveReplicaProfile() {
    setReplicaSaved(false);
    if (!localOnlyMode && supabase && userId) {
      await supabase
        .from("memories")
        .delete()
        .eq("user_id", userId)
        .eq("category", "replica_profile");
      if (replicaVoice.trim()) {
        await supabase.from("memories").insert({
          user_id: userId,
          content: replicaVoice.trim(),
          category: "replica_profile",
        });
      }
    }
    setReplicaSaved(true);
    setTimeout(() => setReplicaSaved(false), 2000);
  }

  function exportBackupJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: "DOOM Cloud Core",
      projects,
      threads,
      messages,
      memories,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `doom-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleGoogleSignIn() {
    if (!supabase) return;
    setAuthError(null);
    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
        },
      });
      if (error) setAuthError(error.message);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setAuthError(null);
    setAuthNotice(null);
    setAuthLoading(true);
    try {
      if (authMode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: authEmail.trim(),
          password: authPassword,
        });
        if (error) setAuthError(error.message);
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: authEmail.trim(),
          password: authPassword,
        });
        if (error) {
          setAuthError(error.message);
        } else if (!data.session) {
          setAuthNotice("Account created. Confirm via email, then sign in.");
          setAuthMode("signin");
        }
      }
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSignOut() {
    if (supabase) await supabase.auth.signOut();
    setUserId(null);
    setMessages([]);
  }

  function stopStreaming() {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setSending(false);
    setStreamingMsgId(null);
    setStatusLabel("");
  }

  async function updateThreadTitle(threadId: string, userText: string, assistantText: string) {
    try {
      const res = await fetch("/api/title", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userMessage: userText, assistantMessage: assistantText }),
      });
      if (!res.ok) return;
      const { title } = await res.json();
      if (!title) return;
      setThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, title } : t)));
      if (!localOnlyMode && supabase) {
        await supabase
          .from("threads")
          .update({ title, updated_at: new Date().toISOString() })
          .eq("id", threadId);
      }
    } catch {
      // non-fatal
    }
  }

  async function sendPrompt(
    overrideText?: string,
    iterateForge = false,
    baseHistory?: ChatMessage[],
    forcedMode?: ComposerMode
  ) {
    const rawText = (overrideText ?? input).trim();
    const pendingImages = attachments.filter((a) => a.kind === "image" && a.dataUrl);
    const pendingDocs = attachments.filter((a) => a.kind === "document");

    if (!rawText && pendingImages.length === 0 && pendingDocs.length === 0) return;
    if (sending) return;

    const text =
      rawText ||
      (pendingImages.length > 0
        ? "Analyze this image."
        : `Summarize the key insights from ${pendingDocs.map((d) => d.name).join(", ")}.`);

    // Determine effective intent (handles both clean UI mode pills AND slash commands)
    let effectiveMode: ComposerMode = forcedMode ?? composerMode;
    let promptBody = text;

    if (text.toLowerCase().startsWith("/img ")) {
      effectiveMode = "image";
      promptBody = text.slice(5).trim();
    } else if (text.toLowerCase().startsWith("/video ")) {
      effectiveMode = "video";
      promptBody = text.slice(7).trim();
    } else if (text.toLowerCase().startsWith("/voice ")) {
      effectiveMode = "voice";
      promptBody = text.slice(7).trim();
    }

    setSending(true);
    setComposerMenuOpen(false);
    setModelMenuOpen(false);
    if (!overrideText) setInput("");
    if (iterateForge) setIterateInput("");

    const capturedImages = pendingImages.map((img) => ({
      dataUrl: img.dataUrl!,
      mimeType: img.mimeType || "image/jpeg",
    }));
    const capturedDocNames = pendingDocs.map((d) => d.name);
    setAttachments([]);

    const historySeed = baseHistory ?? messages;
    const isFirstTurn = historySeed.length === 0;
    const initialTitle = promptBody.slice(0, 44) || "New chat";
    const threadId = await ensureActiveThread(initialTitle);

    const displayUserContent =
      capturedDocNames.length > 0
        ? `${text}\n\n[Attached: ${capturedDocNames.join(", ")}]`
        : text;

    const userMsg: ChatMessage = {
      id: `msg-u-${Date.now()}`,
      thread_id: threadId,
      role: "user",
      content: displayUserContent,
      image_url: capturedImages[0]?.dataUrl || null,
      created_at: new Date().toISOString(),
    };

    const nextMessages = [...historySeed, userMsg];
    isNearBottomRef.current = true;
    setMessages(nextMessages);

    if (!localOnlyMode && supabase && userId) {
      await supabase.from("messages").insert({
        user_id: userId,
        thread_id: threadId,
        role: "user",
        content: displayUserContent,
      });
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      // 1. IMAGE GENERATION
      if (effectiveMode === "image") {
        setStatusLabel("Creating image...");
        const res = await fetch("/api/image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: promptBody }),
          signal: controller.signal,
        });
        const data = await res.json();

        const assistantMsg: ChatMessage = {
          id: `msg-a-${Date.now()}`,
          thread_id: threadId,
          role: "assistant",
          content: res.ok ? `> ${promptBody}` : `**Image Error:** ${data.error}`,
          engine: "image",
          model: data.model || "FLUX.1-schnell",
          image_url: res.ok ? data.imageUrl : null,
          created_at: new Date().toISOString(),
        };

        setMessages((prev) => [...prev, assistantMsg]);
        setComposerMode("chat");
        if (!localOnlyMode && supabase && userId) {
          await supabase.from("messages").insert({
            user_id: userId,
            thread_id: threadId,
            role: "assistant",
            content: assistantMsg.content,
            engine: assistantMsg.engine,
            model: assistantMsg.model,
            image_url: assistantMsg.image_url,
          });
        }
        return;
      }

      // 2. VIDEO GENERATION
      if (effectiveMode === "video") {
        setStatusLabel("Rendering video clip...");
        const res = await fetch("/api/video", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: promptBody, duration: 4, aspectRatio: "16:9" }),
          signal: controller.signal,
        });
        const data = await res.json();

        const assistantMsg: ChatMessage = {
          id: `msg-a-${Date.now()}`,
          thread_id: threadId,
          role: "assistant",
          content: res.ok ? `> ${promptBody}` : `**Video Notice:** ${data.error}`,
          engine: "video",
          model: data.model || "Cloud Video",
          video_url: res.ok ? data.videoUrl : null,
          created_at: new Date().toISOString(),
        };

        setMessages((prev) => [...prev, assistantMsg]);
        setComposerMode("chat");
        if (!localOnlyMode && supabase && userId) {
          await supabase.from("messages").insert({
            user_id: userId,
            thread_id: threadId,
            role: "assistant",
            content: assistantMsg.content,
            engine: assistantMsg.engine,
            model: assistantMsg.model,
          });
        }
        return;
      }

      // 3. VOICEOVER GENERATION
      if (effectiveMode === "voice") {
        setStatusLabel("Synthesizing voiceover...");
        const res = await fetch("/api/audio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: promptBody, voice: "nova" }),
          signal: controller.signal,
        });
        const data = await res.json();

        const assistantMsg: ChatMessage = {
          id: `msg-a-${Date.now()}`,
          thread_id: threadId,
          role: "assistant",
          content: res.ok ? `> ${promptBody}` : `**Voice Notice:** ${data.error}`,
          engine: "audio",
          model: data.model || "Voice Studio",
          audio_url: res.ok ? data.audioUrl : null,
          created_at: new Date().toISOString(),
        };

        setMessages((prev) => [...prev, assistantMsg]);
        setComposerMode("chat");
        return;
      }

      // 4. STREAMING CHAT
      const assistantId = `msg-a-${Date.now()}`;
      setStreamingMsgId(assistantId);
      setStatusLabel("");

      setMessages((prev) => [
        ...prev,
        {
          id: assistantId,
          thread_id: threadId,
          role: "assistant",
          content: "",
          reasoning: null,
          engine: "DOOM",
          model: "",
          created_at: new Date().toISOString(),
        },
      ]);

      // Merge Project files + Session docs + freshly attached docs so follow-ups ALWAYS remember PDFs
      const mergedMap = new Map<string, string>();
      for (const f of projectFiles) mergedMap.set(f.name, f.content);
      for (const d of sessionDocs) mergedMap.set(d.name, d.content);
      for (const pd of pendingDocs) {
        if (pd.textContent) mergedMap.set(pd.name, pd.textContent);
      }
      const mergedFiles = Array.from(mergedMap.entries()).map(([name, content]) => ({
        name,
        content,
      }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map((m) => ({ role: m.role, content: m.content })),
          mode: routeMode,
          style: writingStyle,
          replicaVoice,
          systemPrompt: activeProject?.system_prompt || "",
          files: mergedFiles,
          memories: memories.map((m) => m.content),
          images: capturedImages,
          enableSearch,
          enableTools,
          existingForge: iterateForge && activeForge ? activeForge : null,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const errText = await res.text();
        throw new Error(errText || `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = "";
      let accumulatedText = "";
      let accumulatedReasoning = "";
      let finalEngine = "DOOM";
      let finalModel = "";
      let finalSources: SourceLink[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });
        const events = sseBuffer.split("\n\n");
        sseBuffer = events.pop() || "";

        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith("data:")) continue;
          try {
            const payload = JSON.parse(line.slice(5).trim());
            if (payload.type === "status") {
              setStatusLabel(payload.text || "");
            } else if (payload.type === "meta") {
              finalEngine = payload.engine || finalEngine;
              finalModel = payload.model || finalModel;
              setStatusLabel("");
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, engine: finalEngine, model: finalModel } : m
                )
              );
            } else if (payload.type === "sources") {
              finalSources = payload.sources || [];
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, sources: finalSources } : m))
              );
            } else if (payload.type === "reasoning") {
              accumulatedReasoning += payload.text || "";
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, reasoning: accumulatedReasoning } : m
                )
              );
            } else if (payload.type === "token") {
              accumulatedText += payload.text || "";
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: accumulatedText } : m
                )
              );
            } else if (payload.type === "done") {
              finalEngine = payload.engine || finalEngine;
              finalModel = payload.model || finalModel;
              if (payload.sources) finalSources = payload.sources;
            } else if (payload.type === "error") {
              accumulatedText = `**Notice:** ${payload.error}`;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: accumulatedText } : m
                )
              );
            }
          } catch {
            // ignore partial frames
          }
        }
      }

      const { cleanContent, forgeArtifact } = extractForgeAndClean(
        accumulatedText,
        iterateForge && activeForge ? activeForge.version : 0
      );

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: cleanContent,
                reasoning: accumulatedReasoning || null,
                engine: finalEngine,
                model: finalModel,
                sources: finalSources.length > 0 ? finalSources : null,
                forge_artifact: forgeArtifact,
              }
            : m
        )
      );

      if (forgeArtifact) {
        setForgeHistory((prev) => {
          const updated = [...prev, forgeArtifact];
          setActiveForgeIdx(updated.length - 1);
          return updated;
        });
        setForgeOpen(true);
        setForgeTab("preview");
      }

      if (!localOnlyMode && supabase && userId && cleanContent) {
        await supabase.from("messages").insert({
          user_id: userId,
          thread_id: threadId,
          role: "assistant",
          content: cleanContent,
          reasoning: accumulatedReasoning || null,
          engine: finalEngine,
          model: finalModel,
          forge_artifact: forgeArtifact,
        });
      }

      if (isFirstTurn && cleanContent) {
        updateThreadTitle(threadId, promptBody, cleanContent);
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        const errMsg = err instanceof Error ? err.message : "Connection interrupted";
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            thread_id: threadId,
            role: "assistant",
            content: `**Connection Error:** ${errMsg}`,
          },
        ]);
      }
    } finally {
      abortControllerRef.current = null;
      setSending(false);
      setStreamingMsgId(null);
      setStatusLabel("");
    }
  }

  function handleSaveEditResend(msgIndex: number) {
    if (!editingMsgText.trim()) return;
    const priorHistory = messages.slice(0, msgIndex);
    setEditingMsgId(null);
    sendPrompt(editingMsgText.trim(), false, priorHistory, "chat");
  }

  function exportForge(format: "html" | "md" | "csv" | "mmd" | "svg" | "jsx" | "doc") {
    if (!activeForge) return;
    const safeName = activeForge.title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    let mime = "text/plain;charset=utf-8";
    let body = activeForge.content;
    if (format === "html") mime = "text/html;charset=utf-8";
    if (format === "csv") mime = "text/csv;charset=utf-8";
    if (format === "svg") mime = "image/svg+xml;charset=utf-8";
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
    const html = buildStandaloneHtmlForNewTab(activeForge, theme);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
  }

  const firstName = deriveFirstName(userEmail);
  const activeRouteObj = ROUTE_OPTIONS.find((r) => r.id === routeMode) || ROUTE_OPTIONS[0];
  const totalRememberedDocs = projectFiles.length + sessionDocs.length;

  // Boot screen
  if (!authChecked) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-[var(--bg-app)] text-[var(--text-muted)]">
        <DoomLogo size={48} thinking theme={theme} />
        <div className="font-serif text-lg tracking-wide text-[var(--text-main)]">DOOM</div>
      </div>
    );
  }

  // Calm Executive Login Screen
  if (!localOnlyMode && !userId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-app)] p-5">
        <div className="w-full max-w-[400px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 shadow-xl">
          <div className="mb-7 flex flex-col items-center text-center">
            <DoomLogo size={54} theme={theme} />
            <h1 className="mt-4 font-serif text-3xl font-medium tracking-tight text-[var(--text-main)]">
              DOOM
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-muted)]">
              Sign in to continue to your workspace
            </p>
          </div>

          {accessDenied && (
            <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400">
              This account is not permitted on this private workspace.
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={authLoading}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--text-main)] py-2.5 text-sm font-medium text-[var(--bg-app)] transition hover:opacity-90 disabled:opacity-50"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24">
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
                d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            Continue with Google
          </button>

          <div className="my-5 flex items-center gap-3 text-xs text-[var(--text-muted)]">
            <div className="h-px flex-1 bg-[var(--border-subtle)]" />
            <button
              type="button"
              onClick={() => setShowPasswordLogin(!showPasswordLogin)}
              className="hover:text-[var(--text-main)]"
            >
              {showPasswordLogin ? "Hide email login" : "Continue with email"}
            </button>
            <div className="h-px flex-1 bg-[var(--border-subtle)]" />
          </div>

          {showPasswordLogin && (
            <form onSubmit={handleAuthSubmit} className="space-y-3">
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="Email address"
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] px-3.5 py-2.5 text-sm text-[var(--text-main)] outline-none focus:border-[var(--accent)]"
              />
              <input
                type="password"
                required
                minLength={6}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] px-3.5 py-2.5 text-sm text-[var(--text-main)] outline-none focus:border-[var(--accent)]"
              />
              {authError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-400">
                  {authError}
                </div>
              )}
              {authNotice && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-400">
                  {authNotice}
                </div>
              )}
              <button
                type="submit"
                disabled={authLoading}
                className="w-full rounded-xl bg-[var(--accent)] py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
              >
                {authLoading
                  ? "Signing in..."
                  : authMode === "signin"
                  ? "Sign in"
                  : "Create account"}
              </button>
              <button
                type="button"
                onClick={() => setAuthMode(authMode === "signin" ? "signup" : "signin")}
                className="block w-full text-center text-xs text-[var(--text-muted)] hover:text-[var(--text-main)]"
              >
                {authMode === "signin" ? "Need an account? Sign up" : "Have an account? Sign in"}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // Reusable Claude-style Composer Box
  const composerBlock = (
    <div className="w-full">
      {/* Pending Attachments */}
      {attachments.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs text-[var(--text-main)]"
            >
              {att.kind === "image" && att.dataUrl ? (
                <img src={att.dataUrl} alt={att.name} className="h-6 w-6 rounded object-cover" />
              ) : (
                <FileText className="h-4 w-4 text-[var(--accent-text)]" />
              )}
              <span className="max-w-[170px] truncate">{att.name}</span>
              <button
                type="button"
                onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                className="text-[var(--text-muted)] hover:text-rose-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Main Composer Card */}
      <div className="relative rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] shadow-sm transition focus-within:border-[var(--accent)]">
        {/* Active Media Mode Pill (Image / Video / Voice) */}
        {composerMode !== "chat" && (
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3.5 py-2 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-[var(--accent-text)]">
              {composerMode === "image" && <ImageIcon className="h-3.5 w-3.5" />}
              {composerMode === "video" && <Film className="h-3.5 w-3.5" />}
              {composerMode === "voice" && <Mic className="h-3.5 w-3.5" />}
              {composerMode === "image"
                ? "Image creation mode"
                : composerMode === "video"
                ? "Video generation mode"
                : "Voiceover studio mode"}
            </span>
            <button
              type="button"
              onClick={() => setComposerMode("chat")}
              className="rounded px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
            >
              Exit
            </button>
          </div>
        )}

        <textarea
          ref={composerInputRef}
          rows={messages.length === 0 ? 3 : 2}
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
            uploadingFile
              ? "Reading file..."
              : composerMode === "image"
              ? "Describe the image you want to create..."
              : composerMode === "video"
              ? "Describe the video scene and camera motion..."
              : composerMode === "voice"
              ? "Paste the narration script to render as MP3..."
              : "How can I help you today?"
          }
          className="max-h-48 w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] leading-relaxed text-[var(--text-main)] placeholder-[var(--text-muted)] outline-none"
        />

        {/* Bottom Controls Bar inside Composer (exact Claude rhythm) */}
        <div className="flex items-center justify-between gap-2 px-3 pb-2.5 pt-1">
          <div className="flex items-center gap-1.5">
            <input
              ref={chatAttachRef}
              type="file"
              multiple
              accept="image/*,.pdf,.txt,.md,.csv,.json,.js,.ts,.tsx,.py,.html,.css,.sql"
              onChange={(e) => handleFileUpload(e, true)}
              className="hidden"
            />

            {/* + Action Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setComposerMenuOpen((v) => !v);
                  setModelMenuOpen(false);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-muted)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
                title="Add files, search, or media mode"
              >
                <Plus className="h-4 w-4" />
              </button>

              {composerMenuOpen && (
                <div className="absolute bottom-11 left-0 z-30 w-60 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-1.5 text-xs shadow-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      setComposerMenuOpen(false);
                      chatAttachRef.current?.click();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                  >
                    <Paperclip className="h-4 w-4 text-[var(--text-muted)]" />
                    Add files or photos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEnableSearch((v) => !v);
                      setComposerMenuOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Globe className="h-4 w-4 text-[var(--text-muted)]" />
                      Web search
                    </span>
                    <span className={enableSearch ? "text-[var(--accent-text)] font-medium" : "text-[var(--text-muted)]"}>
                      {enableSearch ? "On" : "Off"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEnableTools((v) => !v);
                      setComposerMenuOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Wrench className="h-4 w-4 text-[var(--text-muted)]" />
                      Tools
                    </span>
                    <span className={enableTools ? "text-[var(--accent-text)] font-medium" : "text-[var(--text-muted)]"}>
                      {enableTools ? "On" : "Off"}
                    </span>
                  </button>

                  <div className="my-1 border-t border-[var(--border-subtle)]" />

                  <div className="px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Create Media
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setComposerMode("image");
                      setComposerMenuOpen(false);
                      composerInputRef.current?.focus();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                  >
                    <ImageIcon className="h-4 w-4 text-[var(--text-muted)]" />
                    Create image
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setComposerMode("video");
                      setComposerMenuOpen(false);
                      composerInputRef.current?.focus();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                  >
                    <Film className="h-4 w-4 text-[var(--text-muted)]" />
                    Create video
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setComposerMode("voice");
                      setComposerMenuOpen(false);
                      composerInputRef.current?.focus();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                  >
                    <Mic className="h-4 w-4 text-[var(--text-muted)]" />
                    Generate voiceover
                  </button>

                  <div className="my-1 border-t border-[var(--border-subtle)]" />
                  <div className="px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Writing Style
                  </div>
                  <div className="grid grid-cols-2 gap-1 px-1.5 pb-1">
                    {(Object.keys(STYLE_LABELS) as WritingStyle[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setWritingStyle(st);
                          setComposerMenuOpen(false);
                        }}
                        className={`rounded-lg px-2 py-1.5 text-left text-[11px] transition ${
                          writingStyle === st
                            ? "bg-[var(--accent-soft)] font-medium text-[var(--accent-text)]"
                            : "text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
                        }`}
                      >
                        {STYLE_LABELS[st]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Quiet Active Toggle Pills */}
            {enableSearch && (
              <button
                type="button"
                onClick={() => setEnableSearch(false)}
                className="flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-medium text-[var(--accent-text)]"
              >
                <Globe className="h-3 w-3" /> Search
                <X className="h-3 w-3 opacity-70" />
              </button>
            )}
            {writingStyle !== "default" && (
              <button
                type="button"
                onClick={() => setWritingStyle("default")}
                className="hidden items-center gap-1 rounded-lg bg-[var(--bg-elevated)] px-2 py-1 text-[11px] text-[var(--text-muted)] sm:flex"
              >
                {STYLE_LABELS[writingStyle]}
                <X className="h-3 w-3 opacity-70" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Quiet Model Selector inside Composer (Claude-style) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setModelMenuOpen((v) => !v);
                  setComposerMenuOpen(false);
                }}
                className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
              >
                <span>{activeRouteObj.label}</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
              </button>

              {modelMenuOpen && (
                <div className="absolute bottom-10 right-0 z-30 w-64 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-1.5 shadow-2xl">
                  {ROUTE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setRouteMode(opt.id);
                        setModelMenuOpen(false);
                      }}
                      className={`flex w-full items-start justify-between rounded-xl px-3 py-2 text-left transition ${
                        routeMode === opt.id
                          ? "bg-[var(--accent-soft)]"
                          : "hover:bg-[var(--bg-elevated)]"
                      }`}
                    >
                      <div>
                        <div className="text-xs font-medium text-[var(--text-main)]">
                          {opt.label}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">{opt.hint}</div>
                      </div>
                      {routeMode === opt.id && (
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {sending ? (
              <button
                type="button"
                onClick={stopStreaming}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--text-main)] text-[var(--bg-app)] transition hover:opacity-85"
                title="Stop generating"
              >
                <Square className="h-3 w-3 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => sendPrompt()}
                disabled={uploadingFile || (!input.trim() && attachments.length === 0)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-white transition hover:opacity-90 disabled:opacity-30"
                title="Send"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={`flex h-[100dvh] w-full overflow-hidden bg-[var(--bg-app)] text-[var(--text-main)] ${
        fontPreset === "modern" ? "font-sans" : ""
      }`}
    >
      {/* Mobile Sidebar Backdrop */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* LEFT SIDEBAR (Calm, Minimal Claude Structure) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-all duration-200 lg:static ${
          mobileSidebarOpen ? "translate-x-0 w-64" : "-translate-x-full w-64 lg:translate-x-0"
        } ${sidebarCollapsed ? "lg:w-0 lg:overflow-hidden lg:border-r-0" : "lg:w-64"}`}
      >
        {/* Sidebar Brand Header */}
        <div className="flex items-center justify-between px-3.5 py-3">
          <button
            type="button"
            onClick={() => startFreshChat(false)}
            className="flex items-center gap-2.5 rounded-lg px-1 py-1 text-left transition hover:opacity-85"
          >
            <DoomLogo size={26} thinking={sending} theme={theme} />
            <span className="font-serif text-[18px] font-medium tracking-wide text-[var(--text-main)]">
              DOOM
            </span>
          </button>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
              title="Search (Ctrl+K)"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              className="hidden rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)] lg:block"
              title="Close sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Primary New Chat Button */}
        <div className="px-3 pb-2">
          <button
            type="button"
            onClick={() => startFreshChat(true)}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-medium text-[var(--text-main)] transition hover:bg-[var(--bg-elevated)]"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-white">
              <Plus className="h-3.5 w-3.5" />
            </span>
            New chat
          </button>
        </div>

        {/* Scrollable Projects + Recents */}
        <div className="flex-1 overflow-y-auto px-3 py-1">
          {/* Projects Section (Zero pre-made clutter — inline + New project) */}
          <div className="mb-4">
            <div className="mb-1 flex items-center justify-between px-2">
              <span className="text-[11px] font-medium text-[var(--text-muted)]">Projects</span>
              <button
                type="button"
                onClick={() => setShowNewProject((v) => !v)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
                title="New project"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
            </div>

            {showNewProject && (
              <div className="mb-2 flex gap-1.5 px-1">
                <input
                  autoFocus
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && createProject()}
                  placeholder="Project name..."
                  className="min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-app)] px-2.5 py-1 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={createProject}
                  className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-white"
                >
                  Add
                </button>
              </div>
            )}

            {projects.length === 0 && !showNewProject ? (
              <button
                type="button"
                onClick={() => setShowNewProject(true)}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-[var(--text-muted)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
              >
                <Plus className="h-3.5 w-3.5" />
                New project
              </button>
            ) : (
              <div className="space-y-0.5">
                {activeProjectId && (
                  <button
                    type="button"
                    onClick={() => startFreshChat(false)}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
                  >
                    All chats
                  </button>
                )}
                {projects.map((proj) => {
                  const active = proj.id === activeProjectId;
                  return (
                    <div
                      key={proj.id}
                      onClick={() => {
                        setActiveProjectId(proj.id);
                        loadProjectFiles(proj.id);
                        setActiveThreadId(null);
                        setMessages([]);
                        setMobileSidebarOpen(false);
                      }}
                      className={`group flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-[13px] transition ${
                        active
                          ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-main)]"
                          : "text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-main)]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Folder className="h-3.5 w-3.5 shrink-0 opacity-75" />
                        <span className="truncate">{proj.name}</span>
                      </span>
                      <button
                        type="button"
                        onClick={(e) => deleteProject(proj.id, e)}
                        className="opacity-0 transition group-hover:opacity-100 text-[var(--text-muted)] hover:text-rose-400"
                        title="Delete project"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recents Section */}
          <div>
            <div className="mb-1 px-2 text-[11px] font-medium text-[var(--text-muted)]">
              {activeProject ? `${activeProject.name} chats` : "Recents"}
            </div>
            {visibleThreads.length === 0 ? (
              <div className="px-2 py-2 text-xs text-[var(--text-muted)] opacity-70">
                No conversations yet
              </div>
            ) : (
              <div className="space-y-0.5">
                {visibleThreads.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => {
                      setActiveThreadId(t.id);
                      loadMessages(t.id);
                      setMobileSidebarOpen(false);
                    }}
                    className={`group flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-[13px] transition ${
                      t.id === activeThreadId
                        ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-main)]"
                        : "text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-main)]"
                    }`}
                  >
                    <span className="truncate">{t.title}</span>
                    <button
                      type="button"
                      onClick={(e) => deleteThread(t.id, e)}
                      className="opacity-0 transition group-hover:opacity-100 text-[var(--text-muted)] hover:text-rose-400"
                      title="Delete chat"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Account Footer */}
        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-3 py-2.5 text-xs text-[var(--text-muted)]">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1 text-left transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[11px] font-semibold text-[var(--accent-text)]">
              {(firstName || "D").charAt(0)}
            </span>
            <span className="truncate">{userEmail || "Personal Workspace"}</span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="rounded-lg p-1.5 hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
            title="Settings"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* MAIN WORKSPACE */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Ultra-Clean Top Header */}
        <header className="flex h-12 shrink-0 items-center justify-between px-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                className="hidden rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)] lg:block"
                title="Open sidebar"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}

            {activeProject && (
              <button
                type="button"
                onClick={() => {
                  setDirectiveDraft(activeProject.system_prompt || "");
                  setProjectPanelOpen((v) => !v);
                }}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-[var(--text-main)] transition hover:border-[var(--border-strong)]"
              >
                <Folder className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>{activeProject.name}</span>
                {projectFiles.length > 0 && (
                  <span className="text-[11px] text-[var(--text-muted)]">
                    · {projectFiles.length} {projectFiles.length === 1 ? "file" : "files"}
                  </span>
                )}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {totalRememberedDocs > 0 && !activeProject && (
              <span className="hidden rounded-lg bg-[var(--bg-card)] px-2.5 py-1 text-[11px] text-[var(--text-muted)] sm:inline">
                {totalRememberedDocs} doc{totalRememberedDocs > 1 ? "s" : ""} active
              </span>
            )}

            <button
              type="button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
              title="Switch theme"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {forgeHistory.length > 0 && (
              <button
                type="button"
                onClick={() => setForgeOpen((v) => !v)}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-[var(--text-main)] transition hover:border-[var(--border-strong)]"
              >
                {forgeOpen ? (
                  <PanelRightClose className="h-3.5 w-3.5" />
                ) : (
                  <PanelRightOpen className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">Artifacts</span>
              </button>
            )}
          </div>
        </header>

        {/* Optional Project Knowledge & Instructions Drawer */}
        {activeProject && projectPanelOpen && (
          <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-5 py-4">
            <div className="mx-auto grid max-w-3xl gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 text-xs font-medium text-[var(--text-main)]">
                  Project instructions
                </div>
                <textarea
                  rows={3}
                  value={directiveDraft}
                  onChange={(e) => setDirectiveDraft(e.target.value)}
                  placeholder="Custom tone, goals, or rules for every chat in this project..."
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-2.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={saveProjectDirective}
                  className="mt-2 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white"
                >
                  Save instructions
                </button>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-main)]">
                    Project knowledge ({projectFiles.length})
                  </span>
                  <input
                    ref={projectFileRef}
                    type="file"
                    multiple
                    accept=".pdf,.txt,.md,.csv,.json,.js,.ts,.tsx,.py,.html,.css,.sql"
                    onChange={(e) => handleFileUpload(e, false)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => projectFileRef.current?.click()}
                    className="text-xs font-medium text-[var(--accent-text)] hover:underline"
                  >
                    + Add files
                  </button>
                </div>
                <div className="max-h-28 space-y-1.5 overflow-y-auto">
                  {projectFiles.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-3 text-xs text-[var(--text-muted)]">
                      Upload PDFs or notes to share across all chats in this project.
                    </div>
                  ) : (
                    projectFiles.map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate text-[var(--text-main)]">{f.name}</span>
                        <button
                          type="button"
                          onClick={() => deleteProjectFile(f.id)}
                          className="text-[var(--text-muted)] hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* CONTENT + SPLIT ARTIFACTS */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="relative flex min-w-0 flex-1 flex-col">
            {messages.length === 0 ? (
              /* CALM CLAUDE-INSPIRED EMPTY HOME SCREEN */
              <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 pb-16">
                <div className="w-full max-w-[680px]">
                  <div className="mb-7 flex flex-col items-center text-center">
                    <DoomLogo size={46} theme={theme} />
                    <h1
                      className={`mt-4 text-3xl font-normal tracking-tight text-[var(--text-main)] sm:text-[38px] ${
                        fontPreset === "editorial" ? "font-serif" : "font-sans font-medium"
                      }`}
                    >
                      {getGreeting()}
                      {firstName ? `, ${firstName}` : ""}
                    </h1>
                  </div>

                  {composerBlock}

                  {/* 5 Understated Action Pills */}
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    {ACTION_PILLS.map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => {
                          setComposerMode(pill.mode);
                          if (pill.prefill) setInput(pill.prefill);
                          composerInputRef.current?.focus();
                        }}
                        className="flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-main)]"
                      >
                        {pill.icon === "pen" && <PenLine className="h-3.5 w-3.5" />}
                        {pill.icon === "book" && <BookOpen className="h-3.5 w-3.5" />}
                        {pill.icon === "code" && <Code2 className="h-3.5 w-3.5" />}
                        {pill.icon === "image" && <ImageIcon className="h-3.5 w-3.5" />}
                        {pill.icon === "video" && <Film className="h-3.5 w-3.5" />}
                        {pill.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              /* ACTIVE CONVERSATION VIEW */
              <>
                <div
                  ref={scrollContainerRef}
                  onScroll={handleChatScroll}
                  className="flex-1 overflow-y-auto px-4 py-6"
                >
                  <div className="mx-auto max-w-[740px] space-y-7">
                    {messages.map((msg, msgIdx) => {
                      const isStreamingThis = streamingMsgId === msg.id;

                      if (msg.role === "user") {
                        return (
                          <div key={msg.id} className="group flex justify-end">
                            <div className="max-w-[85%] rounded-2xl bg-[var(--bg-user-bubble)] px-4 py-3 text-[15px] leading-relaxed text-[var(--text-main)]">
                              {editingMsgId === msg.id ? (
                                <div className="space-y-2">
                                  <textarea
                                    rows={3}
                                    value={editingMsgText}
                                    onChange={(e) => setEditingMsgText(e.target.value)}
                                    className="w-full min-w-[260px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] p-2.5 text-sm text-[var(--text-main)] outline-none focus:border-[var(--accent)]"
                                  />
                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingMsgId(null)}
                                      className="rounded-lg px-2.5 py-1 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSaveEditResend(msgIdx)}
                                      className="rounded-lg bg-[var(--accent)] px-3 py-1 text-xs font-medium text-white"
                                    >
                                      Save & resend
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <div className="whitespace-pre-wrap break-words">
                                    {msg.content}
                                  </div>
                                  {msg.image_url && (
                                    <img
                                      src={msg.image_url}
                                      alt="Uploaded"
                                      className="mt-2.5 max-h-64 rounded-xl border border-[var(--border-subtle)] object-contain"
                                    />
                                  )}
                                  {!sending && (
                                    <div className="mt-1 flex justify-end opacity-0 transition group-hover:opacity-100">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingMsgId(msg.id);
                                          setEditingMsgText(msg.content);
                                        }}
                                        className="flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                                      >
                                        <Edit3 className="h-3 w-3" /> Edit
                                      </button>
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      }

                      // Borderless, Executive Assistant Prose (Claude-native)
                      return (
                        <div key={msg.id} className="group flex items-start gap-3.5">
                          <div className="mt-1 hidden sm:block">
                            <DoomLogo size={26} thinking={isStreamingThis} theme={theme} />
                          </div>

                          <div className="min-w-0 flex-1">
                            {/* Web Sources */}
                            {msg.sources && msg.sources.length > 0 && (
                              <div className="mb-3 flex flex-wrap gap-1.5">
                                {msg.sources.map((src, sIdx) => (
                                  <a
                                    key={sIdx}
                                    href={src.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex max-w-[230px] items-center gap-1.5 truncate rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-main)]"
                                  >
                                    <Globe className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />
                                    <span className="truncate">{src.title}</span>
                                  </a>
                                ))}
                              </div>
                            )}

                            {/* Collapsible Thinking Trace */}
                            {msg.reasoning && (
                              <div className="mb-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedThinking((prev) => ({
                                      ...prev,
                                      [msg.id]: !prev[msg.id],
                                    }))
                                  }
                                  className="flex w-full items-center gap-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)]"
                                >
                                  <Brain className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                                  Thought process
                                  {expandedThinking[msg.id] ? (
                                    <ChevronDown className="ml-auto h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronRight className="ml-auto h-3.5 w-3.5" />
                                  )}
                                </button>
                                {expandedThinking[msg.id] && (
                                  <pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-relaxed text-[var(--text-muted)]">
                                    {msg.reasoning}
                                  </pre>
                                )}
                              </div>
                            )}

                            {/* Prose Body */}
                            {msg.content ? (
                              <RichMessageBody content={msg.content} />
                            ) : isStreamingThis ? (
                              <div className="flex items-center gap-2 py-1 text-xs text-[var(--text-muted)]">
                                <span className="sm:hidden">
                                  <DoomLogo size={22} thinking theme={theme} />
                                </span>
                                <span>Thinking...</span>
                              </div>
                            ) : null}

                            {/* Generated Image Card */}
                            {msg.image_url && (
                              <div className="mt-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
                                <img
                                  src={msg.image_url}
                                  alt="Generated artwork"
                                  className="max-h-[460px] w-full bg-black/40 object-contain"
                                />
                                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-[var(--text-muted)]">
                                  <span>{msg.model || "FLUX · 1024×1024"}</span>
                                  <div className="flex items-center gap-3.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const quote =
                                          msg.content.replace(/^>\s*/, "").trim() ||
                                          "cinematic scene";
                                        sendPrompt(
                                          `smooth slow camera motion of ${quote}`,
                                          false,
                                          undefined,
                                          "video"
                                        );
                                      }}
                                      className="flex items-center gap-1 font-medium text-[var(--accent-text)] hover:underline"
                                    >
                                      <Film className="h-3.5 w-3.5" /> Animate
                                    </button>
                                    <a
                                      href={msg.image_url}
                                      download={`doom-image-${Date.now()}.jpg`}
                                      className="hover:text-[var(--text-main)] hover:underline"
                                    >
                                      Download
                                    </a>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Generated Video Player */}
                            {msg.video_url && (
                              <div className="mt-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
                                <video
                                  src={msg.video_url}
                                  controls
                                  playsInline
                                  loop
                                  className="max-h-[440px] w-full bg-black"
                                />
                                <div className="flex items-center justify-between px-3.5 py-2.5 text-xs text-[var(--text-muted)]">
                                  <span>{msg.model || "Cloud Video"}</span>
                                  <a
                                    href={msg.video_url}
                                    download={`doom-video-${Date.now()}.mp4`}
                                    className="font-medium text-[var(--accent-text)] hover:underline"
                                  >
                                    Download MP4
                                  </a>
                                </div>
                              </div>
                            )}

                            {/* Generated Voiceover Audio */}
                            {msg.audio_url && (
                              <div className="mt-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5">
                                <audio src={msg.audio_url} controls className="w-full" />
                                <div className="mt-2 flex items-center justify-between text-xs text-[var(--text-muted)]">
                                  <span>{msg.model || "Voice Studio"}</span>
                                  <a
                                    href={msg.audio_url}
                                    download={`doom-voice-${Date.now()}.mp3`}
                                    className="font-medium text-[var(--accent-text)] hover:underline"
                                  >
                                    Download MP3
                                  </a>
                                </div>
                              </div>
                            )}

                            {/* Clickable Artifact Card */}
                            {msg.forge_artifact && (
                              <button
                                type="button"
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
                                className="mt-3.5 flex w-full max-w-md items-center justify-between rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] px-4 py-3 text-left transition hover:border-[var(--accent)]"
                              >
                                <div className="flex items-center gap-3">
                                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)]">
                                    <Layers className="h-4 w-4" />
                                  </div>
                                  <div>
                                    <div className="text-sm font-medium text-[var(--text-main)]">
                                      {msg.forge_artifact.title}
                                    </div>
                                    <div className="text-[11px] text-[var(--text-muted)]">
                                      Click to open · {msg.forge_artifact.type.toUpperCase()} · v
                                      {msg.forge_artifact.version}
                                    </div>
                                  </div>
                                </div>
                                <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />
                              </button>
                            )}

                            {/* Quiet Action Footer below reply */}
                            {!isStreamingThis && msg.content && (
                              <div className="mt-2.5 flex items-center gap-3 text-[11px] text-[var(--text-muted)] opacity-0 transition group-hover:opacity-100">
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(msg.content);
                                    setCopiedId(msg.id);
                                    setTimeout(() => setCopiedId(null), 1500);
                                  }}
                                  className="flex items-center gap-1 hover:text-[var(--text-main)]"
                                >
                                  {copiedId === msg.id ? (
                                    <Check className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                  {copiedId === msg.id ? "Copied" : "Copy"}
                                </button>
                                {msg.model && <span className="opacity-65">{msg.model}</span>}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* Quiet Status Line */}
                    {sending && statusLabel && (
                      <div className="flex items-center gap-2.5 text-xs text-[var(--text-muted)]">
                        <DoomLogo size={22} thinking theme={theme} />
                        <span>
                          {statusLabel} {renderSeconds > 1 ? `(${renderSeconds}s)` : ""}
                        </span>
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                </div>

                {/* Floating Jump to Latest */}
                {showScrollToBottom && (
                  <button
                    type="button"
                    onClick={scrollToBottomNow}
                    className="absolute bottom-32 right-6 z-20 flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-main)] shadow-lg transition hover:border-[var(--accent)]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                    Latest
                  </button>
                )}

                {/* Bottom Docked Composer */}
                <div className="px-4 pb-4 pt-2">
                  <div className="mx-auto max-w-[740px]">{composerBlock}</div>
                </div>
              </>
            )}
          </div>

          {/* RIGHT PANE: ARTIFACTS */}
          {forgeOpen && activeForge && (
            <section className="fixed inset-0 z-40 flex flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-sidebar)] lg:static lg:w-[47%]">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-[var(--text-main)]">
                    {activeForge.title}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                    {forgeHistory.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveForgeIdx(idx)}
                        className={`rounded px-1.5 py-0.5 ${
                          idx === activeForgeIdx
                            ? "bg-[var(--accent-soft)] font-medium text-[var(--accent-text)]"
                            : "hover:bg-[var(--bg-elevated)]"
                        }`}
                      >
                        v{item.version}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setForgeTab(forgeTab === "preview" ? "code" : "preview")}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-xs text-[var(--text-main)] hover:border-[var(--border-strong)]"
                  >
                    {forgeTab === "preview" ? "Code" : "Preview"}
                  </button>
                  <button
                    type="button"
                    onClick={openArtifactInNewTab}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 text-[var(--text-muted)] hover:text-[var(--text-main)]"
                    title="Open in new tab"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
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
                          : "md"
                      )
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 text-[var(--text-muted)] hover:text-[var(--text-main)]"
                    title="Download"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setForgeOpen(false)}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-main)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-auto bg-[var(--bg-app)]">
                <ArtifactPreview artifact={activeForge} tab={forgeTab} themeMode={theme} />
              </div>

              <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-3">
                <div className="flex gap-2">
                  <input
                    value={iterateInput}
                    onChange={(e) => setIterateInput(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === "Enter" && iterateInput.trim() && sendPrompt(iterateInput, true)
                    }
                    placeholder="Ask DOOM to refine this artifact..."
                    className="flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => iterateInput.trim() && sendPrompt(iterateInput, true)}
                    disabled={sending || !iterateInput.trim()}
                    className="rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-white disabled:opacity-35"
                  >
                    Update
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      </main>

      {/* SETTINGS MODAL (Quiet, Organized — All Developer Details Tucked Cleanly Here) */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <DoomLogo size={24} theme={theme} />
                <h3 className="text-sm font-semibold text-[var(--text-main)]">Settings</h3>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Settings Navigation */}
            <div className="flex gap-1 border-b border-[var(--border-subtle)] px-5 pt-2 text-xs">
              {(
                [
                  { id: "general", label: "Appearance" },
                  { id: "replica", label: "My Replica" },
                  { id: "memory", label: "Memory" },
                  { id: "services", label: "Connected Services" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setSettingsTab(tab.id);
                    if (tab.id === "services") checkHealth();
                  }}
                  className={`border-b-2 px-3 py-2 font-medium transition ${
                    settingsTab === tab.id
                      ? "border-[var(--accent)] text-[var(--text-main)]"
                      : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="max-h-[68vh] overflow-y-auto p-5 text-sm">
              {settingsTab === "general" && (
                <div className="space-y-5">
                  <div>
                    <div className="mb-2 text-xs font-medium text-[var(--text-muted)]">Theme</div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {(["dark", "light"] as ThemeMode[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setTheme(t)}
                          className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition ${
                            theme === t
                              ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-main)]"
                              : "border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--border-strong)]"
                          }`}
                        >
                          {t === "dark" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
                          {t === "dark" ? "Dark Charcoal" : "Warm Alabaster"}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 text-xs font-medium text-[var(--text-muted)]">
                      Typography
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setFontPreset("editorial")}
                        className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                          fontPreset === "editorial"
                            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                            : "border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        <div className="font-serif text-sm text-[var(--text-main)]">Editorial</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Newsreader serif + Inter
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setFontPreset("modern")}
                        className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                          fontPreset === "modern"
                            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                            : "border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        <div className="font-sans text-sm font-medium text-[var(--text-main)]">
                          Modern Sans
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Clean Inter throughout
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5">
                    <div className="flex items-center gap-3">
                      <DoomLogo size={42} thinking={previewThinking} theme={theme} />
                      <div>
                        <div className="text-xs font-medium text-[var(--text-main)]">
                          Cipher thinking animation
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Dual-D counter-rotation & rejoin while generating
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewThinking((v) => !v)}
                      className="rounded-lg border border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                    >
                      {previewThinking ? "Pause" : "Play"}
                    </button>
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
                    <button
                      type="button"
                      onClick={exportBackupJson}
                      className="flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-3 py-2 text-xs font-medium text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                    >
                      <Download className="h-3.5 w-3.5" /> Export data backup
                    </button>
                    {!localOnlyMode && (
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/10"
                      >
                        <LogOut className="h-3.5 w-3.5" /> Sign out
                      </button>
                    )}
                  </div>
                </div>
              )}

              {settingsTab === "replica" && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-main)]">
                    <Wand2 className="h-4 w-4 text-[var(--accent-text)]" />
                    Personal Replica Voice ({userEmail || "This account"})
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                    Describe how you write or paste 2–3 real messages. Choose{" "}
                    <strong>+ → Writing Style → My Replica</strong> whenever you want DOOM to write
                    in your personal voice. Each logged-in account keeps its own private Replica.
                  </p>
                  <textarea
                    rows={5}
                    value={replicaVoice}
                    onChange={(e) => setReplicaVoice(e.target.value)}
                    placeholder="Example: Crisp, confident, warm, short paragraphs, zero corporate buzzwords..."
                    className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] p-3 text-xs leading-relaxed text-[var(--text-main)] outline-none focus:border-[var(--accent)]"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[var(--accent-text)]">
                      {replicaSaved ? "Saved privately to your account." : ""}
                    </span>
                    <button
                      type="button"
                      onClick={saveReplicaProfile}
                      className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white"
                    >
                      Save Replica
                    </button>
                  </div>
                </div>
              )}

              {settingsTab === "memory" && (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <input
                      value={newMemory}
                      onChange={(e) => setNewMemory(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && addMemory()}
                      placeholder="Add a persistent fact DOOM should remember..."
                      className="flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 py-2 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={addMemory}
                      className="rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-white"
                    >
                      Save
                    </button>
                  </div>
                  <div className="space-y-2">
                    {memories.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-4 text-center text-xs text-[var(--text-muted)]">
                        No memories saved yet.
                      </div>
                    ) : (
                      memories.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 text-xs text-[var(--text-main)]"
                        >
                          <span>{m.content}</span>
                          <button
                            type="button"
                            onClick={() => deleteMemory(m.id)}
                            className="shrink-0 text-[var(--text-muted)] hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {settingsTab === "services" && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[var(--text-muted)]">
                      24/7 Cloud engines configured in Vercel
                    </span>
                    <button
                      type="button"
                      onClick={checkHealth}
                      className="flex items-center gap-1 text-xs font-medium text-[var(--accent-text)] hover:underline"
                    >
                      <RefreshCw className={`h-3 w-3 ${checkingHealth ? "animate-spin" : ""}`} />
                      Refresh
                    </button>
                  </div>

                  <div className="space-y-2">
                    {[
                      { name: "Groq", sub: health.groqModel, ok: health.groqConfigured },
                      {
                        name: "Google Gemini",
                        sub: `${health.geminiModel} · ${health.geminiProModel}`,
                        ok: health.geminiConfigured,
                      },
                      {
                        name: "OpenRouter Failover",
                        sub: "openrouter/free",
                        ok: health.openRouterConfigured,
                      },
                      {
                        name: "Cloudflare Image Studio",
                        sub: "FLUX.1-schnell (10k Neurons/day)",
                        ok: health.cloudflareConfigured,
                      },
                      {
                        name: "Pollinations Media",
                        sub: "Video, Voiceover & Backup Image",
                        ok: health.pollinationsConfigured,
                      },
                    ].map((svc) => (
                      <div
                        key={svc.name}
                        className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3.5 py-2.5"
                      >
                        <div>
                          <div className="text-xs font-medium text-[var(--text-main)]">
                            {svc.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">{svc.sub}</div>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                            svc.ok
                              ? "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                              : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"
                          }`}
                        >
                          {svc.ok ? "Connected" : "Not set"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CTRL+K QUICK SEARCH */}
      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-20"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3">
              <Search className="h-4 w-4 text-[var(--text-muted)]" />
              <input
                autoFocus
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                placeholder="Search conversations..."
                className="flex-1 bg-transparent text-sm text-[var(--text-main)] outline-none"
              />
              <kbd className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                ESC
              </kbd>
            </div>
            <div className="max-h-72 overflow-y-auto p-2 text-xs">
              {threads
                .filter((t) => t.title.toLowerCase().includes(paletteQuery.toLowerCase()))
                .slice(0, 10)
                .map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveThreadId(t.id);
                      loadMessages(t.id);
                      setPaletteOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                  >
                    <span className="truncate">{t.title}</span>
                  </button>
                ))}
              {threads.length === 0 && (
                <div className="p-4 text-center text-[var(--text-muted)]">No chats yet.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
