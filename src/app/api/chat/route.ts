import { NextRequest, NextResponse } from "next/server";
import { BRAND } from "@/lib/brand";
import { protectApiRoute } from "@/lib/security";
import { runLiveWebSearch, shouldAutoSearch } from "@/lib/webSearch";
import type { ModelRoute, SearchMode, WebSource, WritingStyle } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface IncomingAttachment {
  name: string;
  kind: "image" | "pdf" | "text";
  dataUrl?: string;
  textContent?: string;
}

interface IncomingMessage {
  role: "user" | "assistant" | "system";
  content: string;
  attachments?: IncomingAttachment[];
}

interface ProviderCandidate {
  id: string;
  label: string;
  url: string;
  apiKey: string;
  model: string;
  maxTokens: number;
  supportsVision: boolean;
  extraHeaders?: Record<string, string>;
}

const STYLE_PROMPTS: Record<WritingStyle, string> = {
  default:
    "Be razor-sharp, structured, and deeply helpful. Lead directly with concrete answers. Use clean Markdown tables for comparisons and KaTeX ($...$ / $$...$$) for math.",
  concise: "Be ultra-crisp, direct, and scannable. Zero filler or repetition.",
  explanatory:
    "Teach clearly step-by-step with concrete examples, mental models, and edge cases.",
  formal: "Use polished, executive-ready business tone suitable for leadership documents.",
  replica: "Mirror the user's personal voice instructions faithfully.",
};

const FORGE_SYSTEM_RULES = `
INTERACTIVE ARTIFACTS & 3D WEBGL FORGE PROTOCOL:
When the user asks you to build a website, interactive app, calculator, dashboard, game, 3D WebGL scene, SVG diagram, Mermaid flowchart, or structured report that benefits from a live side-by-side preview, wrap the COMPLETE, self-contained deliverable inside ONE tag:
<forge_artifact title="Short Clear Title" type="html">
...complete, runnable, non-truncated code...
</forge_artifact>

Allowed types: "html", "react", "svg", "mermaid", "csv", "markdown", "code".
- For "html": output a complete <!DOCTYPE html> document with embedded CSS and JS. For 3D scenes, use Three.js via ES module importmap pointing to https://unpkg.com/three@0.169.0/build/three.module.js and https://unpkg.com/three@0.169.0/examples/jsm/ — always include OrbitControls, responsive resize handling, lighting, and smooth animation.
- For "react": export a default React component using React hooks and Tailwind utility classes (no external npm package imports).
- NEVER truncate code with "// ... rest of code". Always deliver complete, working code.
- Outside the <forge_artifact> tag, provide a brief 2-3 sentence summary of what you built.
`;

function isHeavyTask(prompt: string): boolean {
  const p = prompt.toLowerCase();
  if (prompt.length > 500) return true;
  return /\b(3d|three\.?js|webgl|full[- ]?stack|architecture|algorithm|refactor|optimize|build an? app|dashboard|website|game|react component|theorem|proof|debug|typescript|system design)\b/i.test(
    p
  );
}

function buildProviderChain(
  route: ModelRoute,
  hasImages: boolean,
  heavy: boolean
): ProviderCandidate[] {
  const deepseekKey = (process.env.DEEPSEEK_API_KEY || "").trim();
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  const openrouterKey = (process.env.OPENROUTER_API_KEY || "").trim();

  const deepseekFast = process.env.DEEPSEEK_FAST_MODEL || "deepseek-chat";
  const deepseekPro = process.env.DEEPSEEK_PRO_MODEL || "deepseek-reasoner";
  const geminiFast = process.env.GEMINI_FAST_MODEL || "gemini-2.5-flash";
  const geminiPro = process.env.GEMINI_PRO_MODEL || "gemini-2.5-pro";
  const groqFast = process.env.GROQ_FAST_MODEL || "llama-3.3-70b-versatile";
  const orFast = process.env.OPENROUTER_FAST_MODEL || "openrouter/free";
  const orPro = process.env.OPENROUTER_PRO_MODEL || "deepseek/deepseek-r1:free";

  const makeDeepSeek = (pro: boolean): ProviderCandidate | null =>
    deepseekKey
      ? {
          id: "deepseek",
          label: pro ? "DeepSeek Pro" : "DeepSeek Fast",
          url: "https://api.deepseek.com/chat/completions",
          apiKey: deepseekKey,
          model: pro ? deepseekPro : deepseekFast,
          maxTokens: 8192,
          supportsVision: false,
        }
      : null;

  const makeGemini = (pro: boolean): ProviderCandidate | null =>
    geminiKey
      ? {
          id: "gemini",
          label: pro ? "Gemini Pro" : "Gemini Flash",
          url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
          apiKey: geminiKey,
          model: pro ? geminiPro : geminiFast,
          maxTokens: 8192,
          supportsVision: true,
        }
      : null;

  const makeGroq = (): ProviderCandidate | null =>
    groqKey
      ? {
          id: "groq",
          label: "Groq LPU",
          url: "https://api.groq.com/openai/v1/chat/completions",
          apiKey: groqKey,
          model: groqFast,
          maxTokens: 6144,
          supportsVision: false,
        }
      : null;

  const makeOpenRouter = (pro: boolean): ProviderCandidate | null =>
    openrouterKey
      ? {
          id: "openrouter",
          label: pro ? "OpenRouter Pro" : "OpenRouter Cloud",
          url: "https://openrouter.ai/api/v1/chat/completions",
          apiKey: openrouterKey,
          model: pro ? orPro : orFast,
          maxTokens: 6144,
          supportsVision: true,
          extraHeaders: {
            "HTTP-Referer": "https://d-core.vercel.app",
            "X-Title": BRAND.name,
          },
        }
      : null;

  const list: Array<ProviderCandidate | null> = [];

  if (hasImages || route === "vision") {
    list.push(makeGemini(false), makeOpenRouter(false), makeDeepSeek(false), makeGroq());
  } else if (route === "pro" || (route === "auto" && heavy)) {
    list.push(
      makeDeepSeek(true),
      makeGemini(true),
      makeDeepSeek(false),
      makeGemini(false),
      makeOpenRouter(true),
      makeGroq()
    );
  } else if (route === "fast") {
    list.push(makeGroq(), makeGemini(false), makeDeepSeek(false), makeOpenRouter(false));
  } else {
    list.push(makeGemini(false), makeDeepSeek(false), makeGroq(), makeOpenRouter(false));
  }

  return list.filter((x): x is ProviderCandidate => x !== null);
}

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "chat", 25);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const body = await req.json();
    const {
      messages = [],
      route = "auto",
      style = "default",
      searchMode = "auto",
      forgeMode = false,
      systemPrompt = "",
      replicaVoice = "",
      files = [],
      memories = [],
      existingForge = null,
    } = body as {
      messages: IncomingMessage[];
      route?: ModelRoute;
      style?: WritingStyle;
      searchMode?: SearchMode;
      forgeMode?: boolean;
      systemPrompt?: string;
      replicaVoice?: string;
      files?: Array<{ name: string; content: string }>;
      memories?: string[];
      existingForge?: { title: string; type: string; content: string; version: number } | null;
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: "No messages provided." }, { status: 400 });
    }

    const recentMessages = messages.slice(-20);
    const lastUserMsg = [...recentMessages].reverse().find((m) => m.role === "user");
    const lastPromptText = String(lastUserMsg?.content || "").slice(0, 12000);
    const hasImages = recentMessages.some((m) =>
      (m.attachments || []).some((a) => a.kind === "image" && Boolean(a.dataUrl))
    );

    const heavy = forgeMode || isHeavyTask(lastPromptText);
    const candidates = buildProviderChain(forgeMode ? "pro" : route, hasImages, heavy);

    if (candidates.length === 0) {
      return NextResponse.json(
        {
          error:
            "No cloud AI provider is configured yet. Add GEMINI_API_KEY, DEEPSEEK_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY in Vercel Environment Variables.",
        },
        { status: 400 }
      );
    }

    let webSources: WebSource[] = [];
    let searchProvider = "none";
    if (!forgeMode && shouldAutoSearch(lastPromptText, searchMode)) {
      const searchOut = await runLiveWebSearch(lastPromptText);
      webSources = searchOut.results;
      searchProvider = searchOut.provider;
    }

    const nowStr = new Date().toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "full",
      timeStyle: "short",
    });

    const sysParts: string[] = [
      BRAND.assistantIdentity,
      `Current date and time (India): ${nowStr}.`,
      STYLE_PROMPTS[style] || STYLE_PROMPTS.default,
      FORGE_SYSTEM_RULES,
    ];

    if (forgeMode) {
      sysParts.push(
        "FORGE MODE IS ACTIVE (Architect -> Build -> Verify): First write a concise 3-bullet Architecture Plan (scene/layout, interactions, controls), then immediately emit the COMPLETE runnable deliverable inside <forge_artifact title=\"...\" type=\"html\"> (or react/svg/mermaid). Aim for flagship visual polish and zero runtime errors."
      );
    }

    if (style === "replica" && replicaVoice?.trim()) {
      sysParts.push(
        `USER PERSONAL VOICE PROFILE (Match this tone closely):\n${replicaVoice.slice(0, 2500)}`
      );
    }

    if (systemPrompt?.trim()) {
      sysParts.push(`ACTIVE PROJECT INSTRUCTIONS:\n${systemPrompt.slice(0, 4000)}`);
    }

    if (Array.isArray(memories) && memories.length > 0) {
      sysParts.push(
        `PERSISTENT USER MEMORIES:\n${memories
          .slice(0, 25)
          .map((m) => `- ${String(m).slice(0, 300)}`)
          .join("\n")}`
      );
    }

    if (Array.isArray(files) && files.length > 0) {
      const blocks = files
        .slice(0, 8)
        .map((f) => `--- PROJECT FILE: ${f.name} ---\n${String(f.content || "").slice(0, 14000)}`)
        .join("\n\n");
      sysParts.push(`PROJECT KNOWLEDGE VAULT:\n${blocks}`);
    }

    if (existingForge?.content) {
      sysParts.push(
        `ACTIVE FORGE ARTIFACT (${existingForge.title}, v${existingForge.version}, type=${existingForge.type}):\n${existingForge.content.slice(
          0,
          16000
        )}\nIf the user asks to modify or enhance it, output the complete updated artifact inside <forge_artifact>.`
      );
    }

    if (webSources.length > 0) {
      const formattedSources = webSources
        .map((s, idx) => `[${idx + 1}] ${s.title}\nURL: ${s.url}\nSnippet: ${s.snippet}`)
        .join("\n\n");
      sysParts.push(
        `LIVE WEB SEARCH RESULTS (${searchProvider}) — Use these verified facts for current information and cite clearly when relevant:\n${formattedSources}`
      );
    }

    const systemContent = sysParts.join("\n\n");

    const buildWireMessages = (supportsVision: boolean) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const out: Array<{ role: string; content: any }> = [
        { role: "system", content: systemContent },
      ];

      for (const m of recentMessages) {
        const atts = Array.isArray(m.attachments) ? m.attachments : [];
        const docText = atts
          .filter((a) => a.kind !== "image" && a.textContent)
          .map((a) => `\n\n[Attached File: ${a.name}]\n${String(a.textContent).slice(0, 18000)}`)
          .join("");

        const combinedText = `${String(m.content || "")}${docText}`.trim();
        const imgAtts = atts.filter((a) => a.kind === "image" && a.dataUrl);

        if (m.role === "user" && imgAtts.length > 0 && supportsVision) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const parts: any[] = [
            { type: "text", text: combinedText || "Analyze the attached image(s) in detail." },
          ];
          for (const img of imgAtts.slice(0, 4)) {
            parts.push({ type: "image_url", image_url: { url: img.dataUrl } });
          }
          out.push({ role: "user", content: parts });
        } else {
          out.push({
            role: m.role,
            content:
              combinedText ||
              (imgAtts.length > 0
                ? "[User attached an image — current fallback model is text-only]"
                : ""),
          });
        }
      }
      return out;
    };

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        const emit = (payload: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        };

        try {
          if (webSources.length > 0) {
            emit({ type: "sources", sources: webSources, provider: searchProvider });
          }

          let activeResponse: Response | null = null;
          let activeCandidate: ProviderCandidate | null = null;
          let lastError = "All configured AI providers failed.";

          for (const candidate of candidates) {
            try {
              const wireMessages = buildWireMessages(candidate.supportsVision);
              const payload: Record<string, unknown> = {
                model: candidate.model,
                messages: wireMessages,
                stream: true,
                max_tokens: candidate.maxTokens,
              };

              if (!candidate.model.includes("reasoner")) {
                payload.temperature = 0.6;
              }

              const res = await fetch(candidate.url, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${candidate.apiKey}`,
                  ...(candidate.extraHeaders || {}),
                },
                body: JSON.stringify(payload),
              });

              if (res.ok && res.body) {
                activeResponse = res;
                activeCandidate = candidate;
                break;
              }

              const errBody = await res.text().catch(() => "");
              lastError = `${candidate.label} (${res.status}): ${errBody.slice(0, 180)}`;
            } catch (e) {
              lastError =
                e instanceof Error ? `${candidate.label}: ${e.message}` : `${candidate.label} failed`;
            }
          }

          if (!activeResponse || !activeResponse.body || !activeCandidate) {
            emit({ type: "error", error: lastError });
            controller.close();
            return;
          }

          emit({
            type: "meta",
            engine: activeCandidate.label,
            model: activeCandidate.model,
            searchVerified: webSources.length > 0,
          });

          const reader = activeResponse.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let inThinkTag = false;

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const lines = buffer.split("\n");
            buffer = lines.pop() || "";

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed || !trimmed.startsWith("data:")) continue;
              const dataStr = trimmed.slice(5).trim();
              if (dataStr === "[DONE]") continue;

              try {
                const parsed = JSON.parse(dataStr);
                const delta = parsed?.choices?.[0]?.delta;
                if (!delta) continue;

                const rChunk = delta.reasoning_content || delta.reasoning;
                if (typeof rChunk === "string" && rChunk.length > 0) {
                  emit({ type: "reasoning", text: rChunk });
                }

                const cChunk = delta.content;
                if (typeof cChunk === "string" && cChunk.length > 0) {
                  let remaining = cChunk;
                  while (remaining.length > 0) {
                    if (!inThinkTag) {
                      const startIdx = remaining.indexOf("<think>");
                      if (startIdx === -1) {
                        emit({ type: "token", text: remaining });
                        remaining = "";
                      } else {
                        if (startIdx > 0) emit({ type: "token", text: remaining.slice(0, startIdx) });
                        inThinkTag = true;
                        remaining = remaining.slice(startIdx + 7);
                      }
                    } else {
                      const endIdx = remaining.indexOf("</think>");
                      if (endIdx === -1) {
                        emit({ type: "reasoning", text: remaining });
                        remaining = "";
                      } else {
                        if (endIdx > 0) emit({ type: "reasoning", text: remaining.slice(0, endIdx) });
                        inThinkTag = false;
                        remaining = remaining.slice(endIdx + 8);
                      }
                    }
                  }
                }
              } catch {
                // Skip keepalive SSE frame
              }
            }
          }

          emit({ type: "done" });
          controller.close();
        } catch (err) {
          emit({
            type: "error",
            error: err instanceof Error ? err.message : "Streaming interrupted.",
          });
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unexpected server error" },
      { status: 500 }
    );
  }
}
