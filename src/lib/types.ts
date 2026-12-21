export type ThemeMode = "dark" | "light";

export type ModelRoute =
  | "auto"
  | "groq-oss-120b"
  | "groq-qwen-27b"
  | "gemini-hydrogen"
  | "gemini-flash"
  | "openrouter-free";

export type WritingStyle =
  | "normal"
  | "concise"
  | "explanatory"
  | "formal"
  | "founder"
  | "calm";

export type SearchMode = "auto" | "always" | "off";

export type ArtifactType = "html" | "react" | "svg" | "mermaid" | "csv" | "markdown" | "code";

export interface ArtifactItem {
  id: string;
  title: string;
  type: ArtifactType;
  language?: string;
  content: string;
  version: number;
  createdAt: string;
}

export interface WebSource {
  title: string;
  url: string;
  snippet: string;
  provider?: string;
}

export interface ChatAttachment {
  id: string;
  name: string;
  kind: "image" | "pdf" | "text";
  size: number;
  dataUrl?: string;
  textContent?: string;
  warning?: string;
}

export interface ProjectNode {
  id: string;
  name: string;
  slug: string;
  description: string;
  system_prompt: string;
  created_at: string;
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
  starred?: boolean;
  updated_at: string;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  thread_id: string;
  role: "user" | "assistant";
  content: string;
  reasoning?: string | null;
  engine?: string | null;
  model?: string | null;
  image_url?: string | null;
  video_url?: string | null;
  forge_artifact?: ArtifactItem | null;
  sources?: WebSource[] | null;
  search_verified?: boolean | null;
  tools_used?: string[] | null;
  attachments?: { name: string; kind: "image" | "pdf" | "text"; dataUrl?: string }[] | null;
  created_at: string;
}

export interface MemoryItem {
  id: string;
  content: string;
  category: string;
  created_at: string;
}

export interface CloudHealth {
  groq: boolean;
  gemini: boolean;
  openrouter: boolean;
  serper: boolean;
  tavily: boolean;
  firecrawl?: boolean;
  serpapi?: boolean;
  cloudflare: boolean;
  pollinations: boolean;
  elevenlabs: boolean;
}
