import { NextRequest } from "next/server";
import { verifyAllowedRequest } from "@/lib/authGuard";
import { runLiveWebSearch } from "@/lib/webSearch";
import { runExternalTools } from "@/lib/toolsRunner";
import type { SearchSource } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface IncomingMessage {
  role: "user" | "assistant" | "system";
  content: string;
  images?: string[];
}

type UpstreamContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

interface UpstreamMessage {
  role: "user" | "assistant" | "system";
  content: string | UpstreamContentPart[];
}

const STYLE_INSTRUCTIONS: Record<string, string> = {
  default: "Speak like a calm, warm, patient human collaborator. Never sound robotic, rushed, or lecturing. Listen carefully, take your time explaining step-by-step when something is tricky, and keep everyday conversation natural and grounded.",
  concise: "Keep answers ultra-concise, scannable, and direct. Zero fluff.",
  explanatory: "Explain concepts thoroughly with clear step-by-step logic and examples.",
  formal: "Use polished, executive-ready professional tone.",
  replica:
    "Write in a natural, punchy, founder-mindset tone: direct, energetic, practical, hands-on, no robotic corporate filler.",
};

const FORGE_PROTOCOL = `
When the user asks you to build an interactive app, React component, calculator, dashboard, webpage, SVG illustration, flowchart/diagram, report, document, table, or substantial standalone code file that benefits from a side-by-side preview, wrap the deliverable inside a single <forge> tag like this:
<forge title="Short Clear Title" type="html">
...complete self-contained code or document...
</forge>
Allowed types:
- "html" (complete self-contained interactive HTML/CSS/JS page)
- "react" (single self-contained React JSX component using Tailwind CSS classes, exporting default function App() — use React.useState/useEffect, no external imports)
- "svg" (clean, self-contained scalable <svg xmlns="http://www.w3.org/2000/svg" viewBox="...">...</svg> graphic or architecture visual)
- "mermaid" (clean Mermaid.js diagram syntax, e.g. flowchart TD / sequenceDiagram / mindmap — no markdown backticks inside the tag)
- "markdown" (structured document, guide, or execution plan)
- "csv" (clean comma-separated spreadsheet table)
- "code" (standalone source code file in Python, C++, Java, TypeScript, SQL, etc.)
Outside the <forge> tag, write a concise 2-3 sentence summary of what you created.
`;

async function pingLocal(baseUrl: string, apiKey: string): Promise<string[] | null> {
  if (!baseUrl || baseUrl.includes("your-laptop")) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1600);
    const headers: Record<string, string> = {};
    if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
    const res = await fetch(`${baseUrl}/v1/models`, {
      headers,
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = await res.json();
    if (Array.isArray(json?.data)) {
      return json.data
        .map((m: { id?: string }) => m.id)
        .filter((id: string | undefined): id is string => Boolean(id));
    }
    return [];
  } catch {
    return null;
  }
}

function resolveLocalModel(preferred: string, available: string[]): string {
  if (!available.length) return preferred;
  const exact = available.find((m) => m.toLowerCase() === preferred.toLowerCase());
  if (exact) return exact;
  const partial = available.find(
    (m) => m.toLowerCase().includes("qwen3.5-4b") || m.toLowerCase().includes("4b")
  );
  if (partial) return partial;
  const chatModel = available.find((m) => !m.toLowerCase().includes("sd"));
  return chatModel || preferred;
}

function isHeavyCodingOrLongContext(
  latestPrompt: string,
  totalContextChars: number
): boolean {
  if (totalContextChars > 10000) return true;
  const heavyPattern =
    /\b(full[- ]?stack|multi[- ]?file|refactor|microservice|architecture|system design|debug complex|next\.?js app|react app|database schema|production[- ]?ready|optimize algorithm)\b/i;
  return heavyPattern.test(latestPrompt) && latestPrompt.length > 90;
}

function buildUpstreamMessages(
  systemContent: string,
  history: IncomingMessage[]
): UpstreamMessage[] {
  const result: UpstreamMessage[] = [{ role: "system", content: systemContent }];

  for (const msg of history.slice(-16)) {
    if (msg.role === "user" && Array.isArray(msg.images) && msg.images.length > 0) {
      const parts: UpstreamContentPart[] = [
        { type: "text", text: msg.content || "Analyze the attached image(s) in detail." },
      ];
      for (const img of msg.images.slice(0, 3)) {
        parts.push({ type: "image_url", image_url: { url: img } });
      }
      result.push({ role: "user", content: parts });
    } else {
      result.push({ role: msg.role, content: msg.content });
    }
  }
  return result;
}

async function fetchUpstreamStream(
  targetEngine: "local" | "cloud" | "pro",
  upstreamMessages: UpstreamMessage[],
  config: {
    lemonadeBase: string;
    lemonadeKey: string;
    localModel: string;
    openRouterKey: string;
    openRouterFree: string;
    openRouterPro: string;
  }
): Promise<{ response: Response; model: string }> {
  if (targetEngine === "local") {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (config.lemonadeKey) headers["Authorization"] = `Bearer ${config.lemonadeKey}`;

    const response = await fetch(`${config.lemonadeBase}/v1/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: config.localModel,
        messages: upstreamMessages,
        temperature: 0.6,
        max_tokens: 2048,
        stream: true,
      }),
    });
    return { response, model: config.localModel };
  }

  const cloudModel = targetEngine === "pro" ? config.openRouterPro : config.openRouterFree;
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.openRouterKey}`,
      "HTTP-Referer": "https://v-core.vercel.app",
      "X-Title": "V.I.R.U.S. Hybrid Core v3.2",
    },
    body: JSON.stringify({
      model: cloudModel,
      messages: upstreamMessages,
      temperature: 0.65,
      max_tokens: 3072,
      stream: true,
    }),
  });
  return { response, model: cloudModel };
}

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  const sseEvent = (payload: Record<string, unknown>) =>
    encoder.encode(`data: ${JSON.stringify(payload)}\n\n`);

  try {
    const authCheck = await verifyAllowedRequest(req);
    if (!authCheck.allowed) {
      return new Response(JSON.stringify({ error: authCheck.reason || "Unauthorized account." }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const {
      messages = [],
      mode = "auto",
      style = "default",
      extendedThinking = true,
      webSearch = false,
      toolsEnabled = false,
      systemPrompt = "",
      replicaProfile = "",
      files = [],
      attachedFiles = [],
      memories = [],
      existingForge = null,
    } = body as {
      messages: IncomingMessage[];
      mode: "auto" | "local" | "cloud" | "pro";
      style: string;
      extendedThinking?: boolean;
      webSearch?: boolean;
      toolsEnabled?: boolean;
      systemPrompt: string;
      replicaProfile?: string;
      files: { name: string; content: string }[];
      attachedFiles?: { name: string; content: string }[];
      memories: string[];
      existingForge?: { title: string; type: string; content: string; version: number } | null;
    };

    const lemonadeBase = (process.env.LEMONADE_BASE_URL || "").replace(/\/$/, "");
    const lemonadeKey = process.env.LEMONADE_API_KEY || "";
    const lemonadeChatModel = process.env.LEMONADE_CHAT_MODEL || "Qwen3.5-4B-GGUF-Q4_K_M";
    const openRouterKey = process.env.OPENROUTER_API_KEY || "";
    const openRouterFree = process.env.OPENROUTER_FREE_MODEL || "openrouter/free";
    const openRouterPro = process.env.OPENROUTER_PRO_MODEL || openRouterFree;
    const hasOpenRouter = Boolean(openRouterKey && !openRouterKey.includes("your-key-here"));

    const latestUserMsg = [...messages].reverse().find((m) => m.role === "user");
    const latestPrompt = latestUserMsg?.content || "";
    const hasImages = messages.some((m) => Array.isArray(m.images) && m.images.length > 0);

    let sources: SearchSource[] = [];
    let toolsUsed: string[] = [];
    const sysParts: string[] = [
      "You are V.I.R.U.S., a personal hybrid AI partner. Talk like a real, patient, supportive human—warm, steady, clear, never robotic or impatient. Take your time to explain things gently without talking down to the user. You also write clean, production-quality code in all programming languages (Python, C/C++, Java, TypeScript/JavaScript, React, SQL, Rust, Go, HTML/CSS), using Markdown tables and LaTeX ($...$ or $$...$$) when helpful.",
      style === "replica" && replicaProfile?.trim()
        ? `Write as the user's Personal Replica using their exact tone, vocabulary, and style instructions below:\n${replicaProfile.trim()}`
        : STYLE_INSTRUCTIONS[style] || STYLE_INSTRUCTIONS.default,
      FORGE_PROTOCOL,
    ];

    if (extendedThinking) {
      sysParts.push(
        "Extended Thinking is enabled: carefully reason through complex problems step-by-step before giving your final answer."
      );
    }

    if (systemPrompt?.trim()) {
      sysParts.push(`Active Project Instructions:\n${systemPrompt.trim()}`);
    }

    if (memories.length > 0) {
      sysParts.push(
        `Persistent User Memories:\n${memories.map((m) => `- ${m}`).join("\n")}`
      );
    }

    const combinedFiles = [...files, ...attachedFiles];
    if (combinedFiles.length > 0) {
      const fileBlocks = combinedFiles
        .slice(0, 8)
        .map((f) => `--- ATTACHED FILE: ${f.name} ---\n${f.content.slice(0, 9000)}`)
        .join("\n\n");
      sysParts.push(`Attached Knowledge & Documents:\n${fileBlocks}`);
    }

    if (webSearch && latestPrompt.trim()) {
      sources = await runLiveWebSearch(latestPrompt);
      if (sources.length > 0) {
        const searchBlock = sources
          .map((s, idx) => `[${idx + 1}] ${s.title} (${s.url})\n${s.snippet}`)
          .join("\n\n");
        sysParts.push(
          `Live Web Search Results (use these up-to-date facts and cite naturally):\n${searchBlock}`
        );
      }
    }

    if (toolsEnabled) {
      const toolResult = await runExternalTools(latestPrompt);
      toolsUsed = toolResult.toolsUsed;
      if (toolResult.contextBlock) {
        sysParts.push(`Live Tool Context:\n${toolResult.contextBlock}`);
      }
    }

    if (existingForge) {
      sysParts.push(
        `Current Active Artifact (${existingForge.title}, v${existingForge.version}, type=${existingForge.type}):\n${existingForge.content.slice(0, 12000)}\nIf the user asks to modify or iterate on it, output the updated full artifact inside a <forge> tag.`
      );
    }

    const systemContent = sysParts.join("\n\n");
    const slicedHistory = messages.slice(-16);
    const totalContextChars =
      systemContent.length + slicedHistory.reduce((acc, m) => acc + (m.content?.length || 0), 0);

    let targetEngine: "local" | "cloud" | "pro" = "cloud";
    let routeReason = "Cloud";
    let localModels: string[] | null = null;

    if (mode === "local") {
      localModels = await pingLocal(lemonadeBase, lemonadeKey);
      if (localModels === null) {
        return new Response(
          JSON.stringify({
            error:
              "Laptop GPU is offline or unreachable via Tailscale Funnel. Switch to Auto or Cloud to continue.",
          }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        );
      }
      targetEngine = "local";
      routeReason = hasImages ? "Local RTX Vision" : "Local RTX 6GB";
    } else if (mode === "auto") {
      localModels = await pingLocal(lemonadeBase, lemonadeKey);
      if (localModels !== null) {
        if (hasImages) {
          targetEngine = "local";
          routeReason = "Auto -> Local Vision (4B mmproj)";
        } else if (hasOpenRouter && isHeavyCodingOrLongContext(latestPrompt, totalContextChars)) {
          targetEngine = "cloud";
          routeReason = "Auto -> Cloud Escalation (Heavy Code/Context)";
        } else {
          targetEngine = "local";
          routeReason = "Auto -> Local RTX 6GB";
        }
      } else {
        targetEngine = "cloud";
        routeReason = "Auto -> Cloud Failover (Laptop Offline)";
      }
    } else if (mode === "pro") {
      targetEngine = "pro";
      routeReason = "Pro Route";
    } else {
      targetEngine = "cloud";
      routeReason = "Cloud Route";
    }

    if ((targetEngine === "cloud" || targetEngine === "pro") && !hasOpenRouter) {
      return new Response(
        JSON.stringify({
          error:
            "OpenRouter API key is missing. Add OPENROUTER_API_KEY in your Vercel Environment Variables.",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const resolvedLocalModel = resolveLocalModel(lemonadeChatModel, localModels || []);
    const upstreamMessages = buildUpstreamMessages(systemContent, slicedHistory);

    let { response: upstreamRes, model: usedModel } = await fetchUpstreamStream(
      targetEngine,
      upstreamMessages,
      {
        lemonadeBase,
        lemonadeKey,
        localModel: resolvedLocalModel,
        openRouterKey,
        openRouterFree,
        openRouterPro,
      }
    );

    if (!upstreamRes.ok && targetEngine === "local" && mode === "auto" && hasOpenRouter) {
      targetEngine = "cloud";
      routeReason = "Auto -> Cloud Failover (Local Busy)";
      const fallback = await fetchUpstreamStream("cloud", upstreamMessages, {
        lemonadeBase,
        lemonadeKey,
        localModel: resolvedLocalModel,
        openRouterKey,
        openRouterFree,
        openRouterPro,
      });
      upstreamRes = fallback.response;
      usedModel = fallback.model;
    }

    if (!upstreamRes.ok || !upstreamRes.body) {
      const errText = await upstreamRes.text().catch(() => "");
      return new Response(
        JSON.stringify({
          error: `Upstream model error (${upstreamRes.status}): ${errText.slice(0, 260)}`,
        }),
        { status: 502, headers: { "Content-Type": "application/json" } }
      );
    }

    const upstreamBody = upstreamRes.body;

    const stream = new ReadableStream({
      async start(controller) {
        controller.enqueue(
          sseEvent({
            type: "meta",
            engine: targetEngine,
            model: usedModel,
            routeReason,
            sources,
            toolsUsed,
            contextMeta: {
              messagesSent: slicedHistory.length,
              totalMessages: messages.length,
              filesCount: combinedFiles.length,
              estimatedTokens: Math.round(totalContextChars / 4),
            },
          })
        );

        const reader = upstreamBody.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let reportedModel = usedModel;

        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const lines = buffer.split("\n");
            buffer = lines.pop() || "";

            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line || !line.startsWith("data:")) continue;
              const dataStr = line.slice(5).trim();
              if (dataStr === "[DONE]") continue;

              try {
                const parsed = JSON.parse(dataStr);
                if (parsed?.model && parsed.model !== reportedModel) {
                  reportedModel = parsed.model;
                  controller.enqueue(sseEvent({ type: "model", model: reportedModel }));
                }
                const delta = parsed?.choices?.[0]?.delta;
                if (!delta) continue;

                const reasoningChunk = delta.reasoning_content || delta.reasoning;
                if (typeof reasoningChunk === "string" && reasoningChunk.length > 0) {
                  controller.enqueue(sseEvent({ type: "reasoning", text: reasoningChunk }));
                }
                if (typeof delta.content === "string" && delta.content.length > 0) {
                  controller.enqueue(sseEvent({ type: "delta", text: delta.content }));
                }
              } catch {
                // ignore malformed keepalive frames
              }
            }
          }
        } catch (streamErr) {
          const msg = streamErr instanceof Error ? streamErr.message : "Stream interrupted";
          controller.enqueue(sseEvent({ type: "error", message: msg }));
        } finally {
          controller.enqueue(sseEvent({ type: "done" }));
          controller.close();
          reader.releaseLock();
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
    const message = err instanceof Error ? err.message : "Unexpected server error";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
