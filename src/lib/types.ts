export type ThemeMode = "dark" | "light";
export type WorkspaceMode = "home" | "canvas" | "verify" | "studio" | "pilot";
export type ModelRoute = "auto" | "spark" | "beam" | "lumen" | "prism" | "halo" | "zenith";
export type WritingStyle = "default" | "concise" | "explanatory" | "formal";
export type SearchMode = "auto" | "always" | "research" | "off";
export type ArtifactType = "html" | "react" | "svg" | "mermaid" | "csv" | "markdown" | "code";

export interface CanvasCardNode {
  id: string;
  parentId?: string | null;
  title: string;
  body: string;
  tag: string;
  x: number;
  y: number;
}

export interface ArtifactItem {
  id: string;
  title: string;
  type: ArtifactType;
  language?: string;
  content: string;
  version: number;
}

export interface WebSource {
  title: string;
  url: string;
  snippet: string;
  provider?: string;
}

export interface VerifyReport {
  query: string;
  architect: string;
  skeptic: string;
  verdict: string;
  confidence: number;
  sources: WebSource[];
  timestamp: string;
}

export interface ChatAttachment {
  id: string;
  name: string;
  kind: "image" | "pdf" | "text";
  size?: number;
  dataUrl?: string;
  textContent?: string;
  warning?: string;
}

export interface PersistedAttachment {
  name: string;
  kind: "image" | "pdf" | "text";
  dataUrl?: string;
  textContent?: string;
}

export interface ProjectNode {
  id: string;
  user_id?: string;
  name: string;
  description: string;
  system_prompt: string;
  created_at: string;
  updated_at?: string;
}

export interface ProjectFile {
  id: string;
  node_id: string;
  name: string;
  content: string;
  size_bytes: number;
  created_at: string;
}

export interface ChatThread {
  id: string;
  node_id: string | null;
  title: string;
  starred: boolean;
  canvas_nodes?: CanvasCardNode[];
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  thread_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  reasoning?: string | null;
  engine?: string;
  model?: string;
  image_url?: string;
  video_url?: string;
  sources?: WebSource[];
  search_verified?: boolean;
  attachments?: PersistedAttachment[];
  forge_artifact?: ArtifactItem | null;
  created_at: string;
}

export interface MemoryItem {
  id: string;
  content: string;
  category: string;
  created_at: string;
}

export interface CloudHealth {
  ok: boolean;
  providers: {
    deepseek: boolean;
    gemini: boolean;
    claude: boolean;
    groq: boolean;
    openrouter: boolean;
  };
  search: {
    serper: boolean;
    tavily: boolean;
    firecrawl: boolean;
    serpapi: boolean;
  };
  media: {
    cloudflareFlux: boolean;
    fal: boolean;
    pollinations: boolean;
    r2Storage: boolean;
  };
  security: {
    supabaseAuth: boolean;
    upstashRateLimit: boolean;
  };
  voice: {
    geminiLive: boolean;
    groqVoice: boolean;
    elevenlabs: boolean;
  };
}
