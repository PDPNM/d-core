export type RouteMode = "auto" | "groq" | "gemini" | "pro";
export type WritingStyle = "default" | "concise" | "explanatory" | "formal" | "replica";
export type ThemeMode = "dark" | "light";
export type FontPreset = "editorial" | "modern";
export type ComposerMode = "chat" | "image" | "video" | "voice";

export interface NodeSpace {
  id: string;
  name: string;
  slug: string;
  description: string;
  system_prompt: string;
  created_at?: string;
}

export interface Thread {
  id: string;
  node_id: string | null;
  title: string;
  updated_at: string;
}

export interface ForgeArtifact {
  id: string;
  title: string;
  type: "html" | "react" | "svg" | "markdown" | "csv" | "code" | "mermaid";
  language?: string;
  content: string;
  version: number;
}

export interface SourceLink {
  title: string;
  url: string;
  snippet?: string;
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
  audio_url?: string | null;
  sources?: SourceLink[] | null;
  forge_artifact?: ForgeArtifact | null;
  created_at?: string;
}

export interface NodeFile {
  id: string;
  node_id: string;
  name: string;
  content: string;
  size_bytes: number;
}

export interface MemoryItem {
  id: string;
  content: string;
  category: string;
  created_at?: string;
}

export interface PendingAttachment {
  id: string;
  kind: "image" | "document";
  name: string;
  dataUrl?: string;
  mimeType?: string;
  textContent?: string;
  sizeBytes?: number;
}

export interface CloudHealthStatus {
  groqConfigured: boolean;
  groqModel: string;
  geminiConfigured: boolean;
  geminiModel: string;
  geminiProModel: string;
  openRouterConfigured: boolean;
  cloudflareConfigured: boolean;
  pollinationsConfigured: boolean;
  tavilyConfigured: boolean;
  checkedAt: string;
}
