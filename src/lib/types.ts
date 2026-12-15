export type RouteMode = "auto" | "local" | "cloud" | "pro";
export type WritingStyle = "default" | "concise" | "explanatory" | "formal" | "replica";
export type ThemeMode = "light" | "dark";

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
  is_starred?: boolean;
  updated_at: string;
  created_at?: string;
}

export interface ForgeArtifact {
  id: string;
  title: string;
  type: "html" | "react" | "svg" | "markdown" | "csv" | "code" | "mermaid";
  language?: string;
  content: string;
  version: number;
}

export interface SearchSource {
  title: string;
  url: string;
  snippet: string;
}

export interface PromptTemplate {
  id: string;
  title: string;
  tag: string;
  prompt: string;
  custom?: boolean;
}

export interface PendingDocFile {
  id: string;
  name: string;
  content: string;
  size_bytes: number;
}

export interface ChatMessage {
  id: string;
  thread_id: string;
  role: "user" | "assistant";
  content: string;
  reasoning?: string | null;
  engine?: "local" | "cloud" | "pro" | "image" | null;
  model?: string | null;
  route_reason?: string | null;
  image_url?: string | null;
  attachments?: string[];
  sources?: SearchSource[];
  tools_used?: string[];
  forge_artifact?: ForgeArtifact | null;
  created_at?: string;
}

export interface NodeFile {
  id: string;
  node_id: string | null;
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

export interface HealthStatus {
  localOnline: boolean;
  localModel: string;
  imageModel: string;
  cloudConfigured: boolean;
  tavilyConfigured: boolean;
  webSearchReady: boolean;
  composioConfigured: boolean;
  vramCapGb: number;
  availableLocalModels: string[];
  latencyMs: number | null;
  bridgeHost: string;
  checkedAt: string;
}
