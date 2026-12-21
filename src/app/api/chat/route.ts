import { NextRequest } from "next/server";
import { runWebSearch } from "@/lib/webSearch";
import { runBuiltInTools } from "@/lib/toolsRunner";
import type { SourceLink } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface IncomingMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

interface InlineImage {
  dataUrl: string;
  mimeType: string;
}

const STYLE_INSTRUCTIONS: Record<string, string> = {
  default: "Be thoughtful, clear, structured, and direct.",
  concise: "Keep answers ultra-concise, scannable, and direct with zero filler.",
  explanatory: "Explain concepts thoroughly with clear step-by-step logic and concrete examples.",
  formal: "Use polished, executive-ready professional tone.",
  replica:
    "Write in a natural, punchy, personal voice—direct, authentic, energetic, zero robotic corporate filler.",
};

const FORGE_PROTOCOL = `
When the user asks you to build an interactive app, React component, calculator, dashboard, webpage, SVG graphic, flowchart/diagram, report, document, CSV table, or standalone code deliverable that benefits from a live side-by-side preview, wrap the deliverable inside ONE <forge> tag:
<forge title="Short Clear Title" type="html">
...complete self-contained code or document...
</forge>
Allowed types:
- "html" (complete self-contained interactive HTML/CSS/JS page)
- "react" (single self-contained React JSX component using Tailwind CSS classes, exporting default function App() — use React.useState/useEffect, no external imports)
- "svg" (clean scalable <svg xmlns="http://www.w3.org/2000/svg" viewBox="...">...</svg> visual)
- "mermaid" (clean Mermaid.js diagram syntax, e.g. flowchart TD / sequenceDiagram — no markdown backticks inside)
- "markdown" (structured guide, document, or plan)
- "csv" (clean comma-separated spreadsheet table)
- "code" (standalone source code file)
Outside the <forge> tag, write a concise 2-3 sentence summary.
`;

function sseEvent(payload: Record<string, unknown>): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

async function streamOpenAICompatible(
  endpoint: string,
  headers: Record<string, string>,
  model: string,
  messages: Array<{ role: string; content: unknown }>,
  onToken: (text: string) => void,
  onReasoning: (text: string) => void
): Promise<{ usedModel: string; fullText: string }> {
  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.65,
      max_tokens: 4096,
      stream: true,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 260)}`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error("Empty response stream");

  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";
  let usedModel = model;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;

      try {
        const json = JSON.parse(payload);
        if (json.model) usedModel = json.model;
        const delta = json?.choices?.[0]?.delta;
        if (delta?.reasoning || delta?.reasoning_content) {
          onReasoning(String(delta.reasoning || delta.reasoning_content));
        }
        if (delta?.content) {
          const chunk = String(delta.content);
          fullText += chunk;
          onToken(chunk);
        }
      } catch {
        // ignore partial JSON frames
      }
    }
  }

  if (!fullText.trim()) {
    throw new Error("Model returned an empty response.");
  }

  return { usedModel, fullText };
}

async function streamGeminiNative(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: IncomingMessage[],
  images: InlineImage[],
  onToken: (text: string) => void,
  onReasoning: (text: string) => void
): Promise<{ usedModel: string; fullText: string }> {
  const contents = messages.map((m, idx) => {
    const isLastUser = m.role === "user" && idx === messages.length - 1;
    const parts: Array<Record<string, unknown>> = [{ text: m.content }];

    if (isLastUser && images.length > 0) {
      for (const img of images) {
        const base64 = img.dataUrl.includes(",") ? img.dataUrl.split(",")[1] : img.dataUrl;
        parts.push({
          inlineData: {
            mimeType: img.mimeType || "image/jpeg",
            data: base64,
          },
        });
      }
    }

    return {
      role: m.role === "assistant" ? "model" : "user",
      parts,
    };
  });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:streamGenerateContent?alt=sse`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey.trim(),
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents,
      generationConfig: {
        temperature: 0.65,
        maxOutputTokens: 8192,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini ${model} HTTP ${res.status}: ${errText.slice(0, 260)}`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error("Empty Gemini stream");

  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;

      try {
        const json = JSON.parse(payload);
        const parts = json?.candidates?.[0]?.content?.parts || [];
        for (const p of parts) {
          if (p?.thought && p?.text) {
            onReasoning(String(p.text));
          } else if (p?.text) {
            const chunk = String(p.text);
            fullText += chunk;
            onToken(chunk);
          }
        }
      } catch {
        // ignore partial frames
      }
    }
  }

  if (!fullText.trim()) {
    throw new Error(`Gemini ${model} returned an empty response.`);
  }

  return { usedModel: model, fullText };
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const {
    messages = [],
    mode = "auto",
    style = "default",
    replicaVoice = "",
    systemPrompt = "",
    files = [],
    memories = [],
    images = [],
    enableSearch = false,
    enableTools = false,
    existingForge = null,
  } = body as {
    messages: IncomingMessage[];
    mode: "auto" | "groq" | "gemini" | "pro";
    style: string;
    replicaVoice?: string;
    systemPrompt: string;
    files: { name: string; content: string }[];
    memories: string[];
    images?: InlineImage[];
    enableSearch?: boolean;
    enableTools?: boolean;
    existingForge?: { title: string; type: string; content: string; version: number } | null;
  };

  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  const groqModel = (process.env.GROQ_MODEL || "openai/gpt-oss-120b").trim();
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const geminiModel = (process.env.GEMINI_MODEL || "gemini-3.8-flash").trim();
  const geminiProModel = (process.env.GEMINI_PRO_MODEL || "gemini-4-hydrogen").trim();
  const openRouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
  const openRouterFree = (process.env.OPENROUTER_FREE_MODEL || "openrouter/free").trim();

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(sseEvent(obj)));
        } catch {
          // stream aborted
        }
      };

      try {
        const lastUserText =
          [...messages].reverse().find((m) => m.role === "user")?.content || "";

        let sources: SourceLink[] = [];
        let searchContext = "";
        let toolsContext = "";

        if (enableSearch && lastUserText) {
          send({ type: "status", text: "Searching the web..." });
          const searchRes = await runWebSearch(lastUserText);
          sources = searchRes.sources;
          searchContext = searchRes.contextBlock;
          if (sources.length > 0) {
            send({ type: "sources", sources });
          }
        }

        if (enableTools && lastUserText) {
          send({ type: "status", text: "Running tools..." });
          toolsContext = await runBuiltInTools(lastUserText);
        }

        const sysParts: string[] = [
          "You are DOOM, a calm, sharp, deeply capable personal AI assistant. Use Markdown tables for structured comparisons and LaTeX ($...$ or $$...$$) for mathematical formulas.",
          style === "replica" && replicaVoice?.trim()
            ? `Personal Replica Voice Profile (Match this exact writing style and tone):\n${replicaVoice.trim()}`
            : STYLE_INSTRUCTIONS[style] || STYLE_INSTRUCTIONS.default,
          FORGE_PROTOCOL,
        ];

        if (systemPrompt?.trim()) {
          sysParts.push(`Project Instructions:\n${systemPrompt.trim()}`);
        }

        if (memories.length > 0) {
          sysParts.push(
            `Persistent User Memories:\n${memories.map((m) => `- ${m}`).join("\n")}`
          );
        }

        const totalFileChars = files.reduce((acc, f) => acc + (f.content?.length || 0), 0);
        if (files.length > 0) {
          const perFileBudget = geminiKey ? 50000 : 14000;
          const fileBlocks = files
            .slice(0, 8)
            .map(
              (f) => `=== ATTACHED DOCUMENT: ${f.name} ===\n${f.content.slice(0, perFileBudget)}`
            )
            .join("\n\n");
          sysParts.push(
            `Attached Knowledge & Uploaded Documents (Reference these accurately across both the current question and all follow-up questions):\n${fileBlocks}`
          );
        }

        if (searchContext) {
          sysParts.push(`Live Web Search Results:\n${searchContext}`);
        }

        if (toolsContext) {
          sysParts.push(`Tool Context:\n${toolsContext}`);
        }

        if (existingForge) {
          sysParts.push(
            `Current Active Artifact (${existingForge.title}, v${existingForge.version}, type=${existingForge.type}):\n${existingForge.content.slice(
              0,
              14000
            )}\nIf asked to iterate, output the full updated version inside a <forge> tag.`
          );
        }

        const unifiedSystem = sysParts.join("\n\n");
        const recentMessages = messages.slice(-24);
        const hasImages = images.length > 0;
        const isLongContext = totalFileChars > 8000 || unifiedSystem.length > 14000;

        type ProviderStep = {
          provider: "groq" | "gemini" | "openrouter";
          engineLabel: string;
          model: string;
        };

        const chain: ProviderStep[] = [];

        if (mode === "pro") {
          if (geminiKey) {
            chain.push({ provider: "gemini", engineLabel: "DOOM Pro", model: geminiProModel });
            chain.push({ provider: "gemini", engineLabel: "DOOM Vision", model: geminiModel });
          }
          if (groqKey && !hasImages) {
            chain.push({ provider: "groq", engineLabel: "DOOM Fast", model: groqModel });
          }
          if (openRouterKey) {
            chain.push({ provider: "openrouter", engineLabel: "DOOM Cloud", model: openRouterFree });
          }
        } else if (mode === "gemini" || hasImages || isLongContext) {
          if (geminiKey) {
            chain.push({ provider: "gemini", engineLabel: "DOOM Vision", model: geminiModel });
            chain.push({
              provider: "gemini",
              engineLabel: "DOOM Vision",
              model: "gemini-3.5-flash-lite",
            });
          }
          if (groqKey && !hasImages) {
            chain.push({ provider: "groq", engineLabel: "DOOM Fast", model: groqModel });
            chain.push({ provider: "groq", engineLabel: "DOOM Fast", model: "qwen/qwen3.8-27b" });
          }
          if (openRouterKey) {
            chain.push({ provider: "openrouter", engineLabel: "DOOM Cloud", model: openRouterFree });
          }
        } else if (mode === "groq") {
          if (groqKey) {
            chain.push({ provider: "groq", engineLabel: "DOOM Fast", model: groqModel });
            chain.push({ provider: "groq", engineLabel: "DOOM Fast", model: "qwen/qwen3.8-27b" });
            chain.push({ provider: "groq", engineLabel: "DOOM Fast", model: "openai/gpt-oss-20b" });
          }
          if (geminiKey) {
            chain.push({ provider: "gemini", engineLabel: "DOOM Vision", model: geminiModel });
          }
          if (openRouterKey) {
            chain.push({ provider: "openrouter", engineLabel: "DOOM Cloud", model: openRouterFree });
          }
        } else {
          if (groqKey) {
            chain.push({ provider: "groq", engineLabel: "DOOM Fast", model: groqModel });
            chain.push({ provider: "groq", engineLabel: "DOOM Fast", model: "qwen/qwen3.8-27b" });
          }
          if (geminiKey) {
            chain.push({ provider: "gemini", engineLabel: "DOOM Vision", model: geminiModel });
            chain.push({
              provider: "gemini",
              engineLabel: "DOOM Vision",
              model: "gemini-3.5-flash-lite",
            });
          }
          if (openRouterKey) {
            chain.push({ provider: "openrouter", engineLabel: "DOOM Cloud", model: openRouterFree });
          }
        }

        if (chain.length === 0) {
          send({
            type: "error",
            error:
              "No Cloud AI keys configured. Add GROQ_API_KEY, GEMINI_API_KEY, or OPENROUTER_API_KEY in Vercel Settings → Environment Variables.",
          });
          controller.close();
          return;
        }

        const errors: string[] = [];
        let succeeded = false;

        for (const step of chain) {
          let emittedAnyToken = false;
          try {
            send({ type: "meta", engine: step.engineLabel, model: step.model });

            if (step.provider === "gemini") {
              const result = await streamGeminiNative(
                geminiKey,
                step.model,
                unifiedSystem,
                recentMessages,
                images,
                (tok) => {
                  emittedAnyToken = true;
                  send({ type: "token", text: tok });
                },
                (r) => send({ type: "reasoning", text: r })
              );
              send({ type: "done", engine: step.engineLabel, model: result.usedModel, sources });
              succeeded = true;
              break;
            } else if (step.provider === "groq") {
              const safeSys = unifiedSystem.slice(0, 26000);
              const openAiMsgs = [
                { role: "system", content: safeSys },
                ...recentMessages.map((m) => ({ role: m.role, content: m.content })),
              ];
              const result = await streamOpenAICompatible(
                "https://api.groq.com/openai/v1/chat/completions",
                {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${groqKey}`,
                },
                step.model,
                openAiMsgs,
                (tok) => {
                  emittedAnyToken = true;
                  send({ type: "token", text: tok });
                },
                (r) => send({ type: "reasoning", text: r })
              );
              send({ type: "done", engine: step.engineLabel, model: result.usedModel, sources });
              succeeded = true;
              break;
            } else {
              const openAiMsgs = [
                { role: "system", content: unifiedSystem.slice(0, 32000) },
                ...recentMessages.map((m, idx) => {
                  if (m.role === "user" && idx === recentMessages.length - 1 && hasImages) {
                    return {
                      role: "user",
                      content: [
                        { type: "text", text: m.content },
                        ...images.map((img) => ({
                          type: "image_url",
                          image_url: { url: img.dataUrl },
                        })),
                      ],
                    };
                  }
                  return { role: m.role, content: m.content };
                }),
              ];
              const result = await streamOpenAICompatible(
                "https://openrouter.ai/api/v1/chat/completions",
                {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${openRouterKey}`,
                  "HTTP-Referer": "https://v-core-lime.vercel.app",
                  "X-Title": "DOOM Cloud Core",
                },
                step.model,
                openAiMsgs,
                (tok) => {
                  emittedAnyToken = true;
                  send({ type: "token", text: tok });
                },
                (r) => send({ type: "reasoning", text: r })
              );
              send({ type: "done", engine: step.engineLabel, model: result.usedModel, sources });
              succeeded = true;
              break;
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : "Provider error";
            errors.push(`${step.provider} (${step.model}): ${msg}`);
            if (emittedAnyToken) {
              send({ type: "done", engine: step.engineLabel, model: step.model, sources });
              succeeded = true;
              break;
            }
          }
        }

        if (!succeeded) {
          send({ type: "error", error: `All cloud providers failed:\n${errors.join("\n")}` });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unexpected server error";
        send({ type: "error", error: message });
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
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
}
