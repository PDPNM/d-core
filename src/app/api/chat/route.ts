import { NextRequest } from "next/server";
import { runLiveWebSearch, shouldAutoSearch } from "@/lib/webSearch";
import type { ModelRoute, SearchMode, WebSource, WritingStyle } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface IncomingMsg {
  role: "user" | "assistant";
  content: string;
  attachments?: { name: string; kind: "image" | "pdf" | "text"; dataUrl?: string }[];
}

interface ChatPayload {
  messages: IncomingMsg[];
  route?: ModelRoute;
  searchMode?: SearchMode;
  extendedThinking?: boolean;
  style?: WritingStyle;
  projectPrompt?: string;
  projectFiles?: { name: string; content: string }[];
  memories?: string[];
  activeFiles?: { name: string; content: string }[];
}

const STYLE_PROMPTS: Record<WritingStyle, string> = {
  normal: "Be clear, direct, grounded, and thorough without fluff.",
  concise: "Keep answers ultra-crisp, tight, and scannable with bullet points.",
  explanatory: "Walk through concepts step-by-step with intuitive examples and clear structure.",
  formal: "Use polished executive prose suitable for business memos, investors, or official documents.",
  founder: "Speak like a sharp startup co-founder: practical, candid, execution-first, and realistic about Indian/global markets.",
  calm: "Speak like a patient, steady human collaborator—never rushing, explaining clearly without lecturing.",
};

function trySafeMath(text: string): string | null {
  const m = text.match(/(?:calculate|compute|solve|what is|eval)\s+([0-9+\-*/().%\s^]{3,64})/i);
  if (!m) return null;
  const expr = m[1].trim().replace(/\^/g, "**");
  if (!/^[0-9+\-*/().%\s*]+$/.test(expr)) return null;
  try {
    const val = Function(`"use strict"; return (${expr});`)();
    if (typeof val === "number" && Number.isFinite(val)) return `${m[1].trim()} = ${val}`;
  } catch {
    return null;
  }
  return null;
}

interface ProviderSpec {
  id: string;
  engineLabel: string;
  model: string;
  url: string;
  apiKey: string;
  extraHeaders?: Record<string, string>;
  supportsVision: boolean;
}

function buildProviderChain(
  route: ModelRoute,
  hasImages: boolean,
  hasHugeContext: boolean
): ProviderSpec[] {
  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const orKey = (process.env.OPENROUTER_API_KEY || "").trim();

  const geminiHydrogen: ProviderSpec | null = geminiKey
    ? {
        id: "gemini-hydrogen",
        engineLabel: "Gemini Cloud",
        model: "gemini-4-hydrogen",
        url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        apiKey: geminiKey,
        supportsVision: true,
      }
    : null;

  const geminiFlash: ProviderSpec | null = geminiKey
    ? {
        id: "gemini-flash",
        engineLabel: "Gemini Cloud",
        model: "gemini-3.8-flash",
        url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        apiKey: geminiKey,
        supportsVision: true,
      }
    : null;

  const geminiLite: ProviderSpec | null = geminiKey
    ? {
        id: "gemini-lite",
        engineLabel: "Gemini Cloud",
        model: "gemini-3.5-flash-lite",
        url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        apiKey: geminiKey,
        supportsVision: true,
      }
    : null;

  const groq120: ProviderSpec | null = groqKey
    ? {
        id: "groq-oss-120b",
        engineLabel: "Groq LPU",
        model: "openai/gpt-oss-120b",
        url: "https://api.groq.com/openai/v1/chat/completions",
        apiKey: groqKey,
        supportsVision: false,
      }
    : null;

  const groqQwen: ProviderSpec | null = groqKey
    ? {
        id: "groq-qwen-27b",
        engineLabel: "Groq LPU",
        model: "qwen/qwen3.8-27b",
        url: "https://api.groq.com/openai/v1/chat/completions",
        apiKey: groqKey,
        supportsVision: false,
      }
    : null;

  const groq20: ProviderSpec | null = groqKey
    ? {
        id: "groq-oss-20b",
        engineLabel: "Groq LPU",
        model: "openai/gpt-oss-20b",
        url: "https://api.groq.com/openai/v1/chat/completions",
        apiKey: groqKey,
        supportsVision: false,
      }
    : null;

  const orFree: ProviderSpec | null = orKey
    ? {
        id: "openrouter-free",
        engineLabel: "OpenRouter Free",
        model: "openrouter/free",
        url: "https://openrouter.ai/api/v1/chat/completions",
        apiKey: orKey,
        extraHeaders: {
          "HTTP-Referer": "https://doom-ai.vercel.app",
          "X-Title": "DOOM Liquid Aura",
        },
        supportsVision: true,
      }
    : null;

  const pick = (...list: (ProviderSpec | null)[]): ProviderSpec[] =>
    list.filter((p): p is ProviderSpec => Boolean(p));

  if (hasImages) {
    return pick(geminiHydrogen, geminiFlash, geminiLite, orFree);
  }

  if (route === "groq-oss-120b") {
    return pick(groq120, groqQwen, geminiHydrogen, geminiFlash, orFree);
  }
  if (route === "groq-qwen-27b") {
    return pick(groqQwen, groq120, geminiFlash, orFree);
  }
  if (route === "gemini-hydrogen") {
    return pick(geminiHydrogen, geminiFlash, groq120, orFree);
  }
  if (route === "gemini-flash") {
    return pick(geminiFlash, geminiHydrogen, geminiLite, groq120, orFree);
  }
  if (route === "openrouter-free") {
    return pick(orFree, groq120, geminiHydrogen, geminiFlash);
  }

  // AUTO: Huge PDF/doc context goes to Gemini (1M context); everyday chat/reasoning/code goes to Groq 120B first
  if (hasHugeContext) {
    return pick(geminiHydrogen, geminiFlash, geminiLite, groq120, orFree);
  }
  return pick(groq120, groqQwen, geminiHydrogen, geminiFlash, groq20, orFree);
}

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  const sendEvent = (controller: ReadableStreamDefaultController, payload: Record<string, unknown>) => {
    controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
  };

  let body: ChatPayload;
  try {
    body = (await req.json()) as ChatPayload;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON payload" }), { status: 400 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      try {
        const messages = Array.isArray(body.messages) ? body.messages : [];
        const latestUser = [...messages].reverse().find((m) => m.role === "user");
        const latestPrompt = latestUser?.content || "";
        const searchMode: SearchMode = body.searchMode || "auto";
        const route: ModelRoute = body.route || "auto";
        const style: WritingStyle = body.style || "normal";
        const extendedThinking = body.extendedThinking !== false;

        // 1. Live IST clock + safe calculator
        const toolsUsed: string[] = [];
        const nowIst = new Intl.DateTimeFormat("en-IN", {
          timeZone: "Asia/Kolkata",
          dateStyle: "full",
          timeStyle: "short",
        }).format(new Date());

        const mathNote = trySafeMath(latestPrompt);
        if (mathNote) toolsUsed.push("Calculator");

        // 2. Zero-Hallucination Live Web Search
        let sources: WebSource[] = [];
        let searchVerified = false;
        let searchProvider = "none";
        let searchError: string | undefined;

        const runSearch = shouldAutoSearch(latestPrompt, searchMode);
        if (runSearch) {
          sendEvent(controller, { type: "status", label: "Searching live web..." });
          const searchOut = await runLiveWebSearch(latestPrompt);
          sources = searchOut.results;
          searchProvider = searchOut.provider;
          searchError = searchOut.error;
          if (sources.length > 0) {
            searchVerified = true;
            toolsUsed.push(searchProvider);
          }
        }

        // Send initial verification metadata early so UI shows live status
        sendEvent(controller, {
          type: "meta",
          sources,
          searchVerified,
          searchProvider,
          toolsUsed,
        });

        // 3. Build rich context blocks (Project files + Active uploaded PDFs + Memories)
        const fileBlocks: string[] = [];
        for (const f of body.projectFiles || []) {
          if (f?.content) {
            fileBlocks.push(`=== PROJECT FILE: ${f.name} ===\n${f.content.slice(0, 32000)}`);
          }
        }
        for (const f of body.activeFiles || []) {
          if (f?.content) {
            fileBlocks.push(`=== ATTACHED DOCUMENT: ${f.name} ===\n${f.content.slice(0, 48000)}`);
          }
        }
        const totalFileChars = fileBlocks.reduce((acc, s) => acc + s.length, 0);
        const hasHugeContext = totalFileChars > 18000;

        const hasImages = messages.some((m) =>
          (m.attachments || []).some((a) => a.kind === "image" && Boolean(a.dataUrl))
        );

        // 4. Raw, Natural Intelligence + Smart Grounding (no robotic over-refusal!)
        const groundingBlock = searchVerified
          ? `LIVE WEB SEARCH RESULTS (${searchProvider}):
Answer the user's request directly, naturally, and helpfully using these live results—just like Claude, ChatGPT, or Gemini.
- Cite sources cleanly inline as [Source](URL).
- For broad requests (like "top 5 news headlines today" or "latest updates"), synthesize the clearest stories and facts directly from the titles and snippets below instead of refusing just because no single link lists everything together.
- Zero-Hallucination Guardrail: Never invent URLs, statistics, trademark numbers, registration IDs, or companies that do not appear below. Only state that no matching record was found when the user specifically asks to check whether a brand/startup/trademark exists and nothing matches.

${sources
  .map((s, i) => `[${i + 1}] ${s.title}\nURL: ${s.url}\nSnippet: ${s.snippet}`)
  .join("\n\n")}`
          : `NO LIVE WEB RESULTS WERE ATTACHED FOR THIS TURN${searchError ? ` (${searchError})` : ""}:
Answer general knowledge, coding, writing, math, and reasoning questions directly and naturally without robotic disclaimers.
Only when the user asks to verify real-time facts (today's news, live prices, scores, or whether a specific brand/trademark/domain is taken), do NOT guess or fabricate registration numbers—be upfront that live search didn't return results (${
              searchMode === "off"
                ? "Web Search is turned off"
                : "check Google directly or verify search keys in Vercel"
            }).`;

        const artifactGuide = `ARTIFACTS STUDIO PROTOCOL:
When the user asks to build an interactive app, webpage, dashboard, calculator, React component, SVG illustration, Mermaid diagram, spreadsheet/CSV, or substantial standalone document, wrap that deliverable inside a single XML tag so DOOM renders it live in the Split-Screen Artifacts Studio:
<doom_artifact title="Short Descriptive Title" type="html|react|svg|mermaid|csv|markdown|code" language="optional">
...complete self-contained code or content...
</doom_artifact>
- For type="html": provide complete standalone HTML with inline CSS/JS (no external build step required).
- For type="react": provide a self-contained React component using Tailwind classes and default export or function App().
- For type="mermaid": provide clean Mermaid syntax only (no triple backticks inside the tag).
- Do NOT wrap short everyday code snippets in <doom_artifact>; use normal fenced code blocks for quick explanations.`;

        const thinkingGuide = extendedThinking
          ? `EXTENDED THINKING: Before your final answer, you may briefly reason inside <think>...</think> tags (keep reasoning concise, accurate, and grounded). Always put your complete user-facing answer OUTSIDE <think> tags.`
          : "";

        const systemParts = [
          `You are DOOM — a raw, sharp, natural personal AI collaborator (like Claude, ChatGPT, and Gemini). Understand the user's real intent even from casual or layman wording, answer directly with zero robotic filler, and never over-refuse helpful requests. You have built-in cloud image generation—NEVER tell the user to copy-paste a prompt into DALL-E, Midjourney, or Stable Diffusion unless they explicitly ask you to write a prompt for another tool.`,
          `Current date & time (India): ${nowIst}.`,
          `Style directive: ${STYLE_PROMPTS[style] || STYLE_PROMPTS.normal}`,
          body.projectPrompt ? `PROJECT INSTRUCTIONS:\n${body.projectPrompt}` : "",
          body.memories?.length
            ? `USER PERSISTENT MEMORIES:\n${body.memories.map((m) => `- ${m}`).join("\n")}`
            : "",
          mathNote ? `[VERIFIED CALCULATOR RESULT]: ${mathNote}` : "",
          fileBlocks.length
            ? `UPLOADED KNOWLEDGE BASE / DOCUMENTS (Answer from these directly and accurately; if a PDF notice says it is scanned/unreadable, tell the user clearly):\n${fileBlocks.join("\n\n")}`
            : "",
          groundingBlock,
          artifactGuide,
          thinkingGuide,
        ].filter(Boolean);

        const systemPrompt = systemParts.join("\n\n");

        // 5. Build provider fallback chain
        const chain = buildProviderChain(route, hasImages, hasHugeContext);
        if (chain.length === 0) {
          sendEvent(controller, {
            type: "error",
            error:
              "No AI provider API key found. Add GROQ_API_KEY, GEMINI_API_KEY, or OPENROUTER_API_KEY in Vercel Environment Variables.",
          });
          controller.close();
          return;
        }

        // Prepare OpenAI-format messages (cap recent history to 18 turns)
        const trimmedHistory = messages.slice(-18);
        const buildApiMessages = (supportsVision: boolean) => {
          const out: Record<string, unknown>[] = [{ role: "system", content: systemPrompt }];
          for (const m of trimmedHistory) {
            const imgs = (m.attachments || []).filter((a) => a.kind === "image" && a.dataUrl);
            if (supportsVision && imgs.length > 0 && m.role === "user") {
              const parts: Record<string, unknown>[] = [
                { type: "text", text: m.content || "Analyze the attached image(s)." },
              ];
              for (const im of imgs) {
                parts.push({ type: "image_url", image_url: { url: im.dataUrl } });
              }
              out.push({ role: "user", content: parts });
            } else {
              out.push({ role: m.role, content: m.content });
            }
          }
          return out;
        };

        // 6. Stream from first working provider in chain
        let succeeded = false;
        const providerErrors: string[] = [];

        for (const provider of chain) {
          sendEvent(controller, {
            type: "status",
            label: `Thinking with ${provider.model}...`,
          });

          try {
            const headers: Record<string, string> = {
              Authorization: `Bearer ${provider.apiKey}`,
              "Content-Type": "application/json",
              ...(provider.extraHeaders || {}),
            };

            const upCtrl = new AbortController();
            const upTimer = setTimeout(() => upCtrl.abort(), 18000);
            let upstream: Response;
            try {
              upstream = await fetch(provider.url, {
                method: "POST",
                headers,
                signal: upCtrl.signal,
                body: JSON.stringify({
                  model: provider.model,
                  messages: buildApiMessages(provider.supportsVision),
                  stream: true,
                  temperature: searchVerified ? 0.3 : 0.65,
                  max_tokens: 4096,
                }),
              });
            } finally {
              clearTimeout(upTimer);
            }

            if (!upstream.ok || !upstream.body) {
              const errTxt = await upstream.text().catch(() => "");
              providerErrors.push(`${provider.model}: HTTP ${upstream.status} ${errTxt.slice(0, 120)}`);
              continue;
            }

            sendEvent(controller, {
              type: "meta",
              engine: provider.engineLabel,
              model: provider.model,
              sources,
              searchVerified,
              searchProvider,
              toolsUsed,
            });

            const reader = upstream.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";
            let totalContentEmitted = 0;

            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() || "";

              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed.startsWith("data:")) continue;
                const payload = trimmed.slice(5).trim();
                if (!payload || payload === "[DONE]") continue;
                try {
                  const json = JSON.parse(payload);
                  const delta = json?.choices?.[0]?.delta;
                  const reasoningDelta = delta?.reasoning || delta?.reasoning_content || "";
                  const contentDelta = delta?.content || "";
                  if (reasoningDelta) {
                    sendEvent(controller, { type: "reasoning", delta: reasoningDelta });
                  }
                  if (contentDelta) {
                    totalContentEmitted += contentDelta.length;
                    sendEvent(controller, { type: "delta", delta: contentDelta });
                  }
                } catch {
                  // ignore partial SSE JSON
                }
              }
            }

            if (totalContentEmitted > 0) {
              succeeded = true;
              break;
            }
            providerErrors.push(`${provider.model}: empty response`);
          } catch (err) {
            providerErrors.push(
              `${provider.model}: ${err instanceof Error ? err.message : "network error"}`
            );
          }
        }

        if (!succeeded) {
          sendEvent(controller, {
            type: "error",
            error: `All configured AI models failed. Details: ${providerErrors.join(" | ").slice(0, 320)}`,
          });
        } else {
          sendEvent(controller, { type: "done" });
        }
      } catch (err) {
        sendEvent(controller, {
          type: "error",
          error: err instanceof Error ? err.message : "Unexpected chat server error",
        });
      } finally {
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
}
