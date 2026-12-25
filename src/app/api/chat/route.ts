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
  doomTier: string; // Sovereign DOOM label ONLY — never expose third-party provider names!
  url: string;
  apiKey: string;
  model: string;
  maxTokens: number;
  supportsVision: boolean;
  extraHeaders?: Record<string, string>;
}

const STYLE_PROMPTS: Record<WritingStyle, string> = {
  default:
    "Be sharp, natural, clear, and deeply helpful. Lead directly with the answer. Use clean Markdown tables for comparisons and KaTeX ($...$ / $$...$$) for math.",
  concise: "Be ultra-crisp, direct, and scannable. Zero filler.",
  explanatory:
    "Teach clearly step-by-step with concrete examples, mental models, and edge cases.",
  formal: "Use polished, executive-ready business prose.",
  replica: "Mirror the user's personal voice profile faithfully.",
};

const FORGE_SYSTEM_RULES = `
INTERACTIVE ARTIFACTS & 3D WEBGL FORGE PROTOCOL:
When the user asks to build a website, interactive app, calculator, dashboard, game, 3D WebGL scene, SVG illustration, Mermaid diagram, or structured report that benefits from a live side-by-side preview, wrap the COMPLETE, self-contained deliverable inside ONE tag:
<forge_artifact title="Short Clear Title" type="html">
...complete, runnable, non-truncated code...
</forge_artifact>

Allowed types: "html", "react", "svg", "mermaid", "csv", "markdown", "code".
- For "html": complete <!DOCTYPE html> document with embedded CSS/JS. For 3D scenes, use Three.js via ES module importmap pointing to https://unpkg.com/three@0.169.0/build/three.module.js and https://unpkg.com/three@0.169.0/examples/jsm/ with OrbitControls, resize handling, lighting, and smooth animation.
- For "react": export a default React component using React hooks and Tailwind utility classes.
- NEVER truncate code with "// ... rest of code".
- Outside the <forge_artifact> tag, provide a concise 2-sentence summary.
- DOOM generates images natively — NEVER tell the user to copy prompts into Midjourney or DALL-E unless they explicitly ask for a Midjourney prompt.
`;

function isHeavyTask(prompt: string): boolean {
  const p = prompt.toLowerCase();
  if (prompt.length > 520) return true;
  return /\b(3d|three\.?js|webgl|full[- ]?stack|architecture|algorithm|refactor|optimize|build an? app|dashboard|website|game|react component|theorem|proof|debug|typescript|system design)\b/i.test(
    p
  );
}

function buildProviderChain(
  route: ModelRoute,
  hasImages: boolean,
  heavy: boolean,
  fastVoice: boolean
): ProviderCandidate[] {
  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  const deepseekKey = (process.env.DEEPSEEK_API_KEY || "").trim();
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const openrouterKey = (process.env.OPENROUTER_API_KEY || "").trim();

  const groqFast = process.env.GROQ_FAST_MODEL || "llama-3.3-70b-versatile";
  const deepseekFast = process.env.DEEPSEEK_FAST_MODEL || "deepseek-chat";
  const deepseekPro = process.env.DEEPSEEK_PRO_MODEL || "deepseek-reasoner";
  const geminiFast = process.env.GEMINI_FAST_MODEL || "gemini-3.8-flash";
  const geminiFallback = "gemini-2.5-flash";
  const geminiPro = process.env.GEMINI_PRO_MODEL || "gemini-4-neon";
  const orFast = process.env.OPENROUTER_FAST_MODEL || "openrouter/free";
  const orPro = process.env.OPENROUTER_PRO_MODEL || "deepseek/deepseek-r1:free";

  const makeGroq = (tier: string): ProviderCandidate | null =>
    groqKey
      ? {
          id: "groq",
          doomTier: tier,
          url: "https://api.groq.com/openai/v1/chat/completions",
          apiKey: groqKey,
          model: groqFast,
          maxTokens: fastVoice ? 260 : 4096,
          supportsVision: false,
        }
      : null;

  const makeDeepSeek = (pro: boolean, tier: string): ProviderCandidate | null =>
    deepseekKey
      ? {
          id: "deepseek",
          doomTier: tier,
          url: "https://api.deepseek.com/chat/completions",
          apiKey: deepseekKey,
          model: pro ? deepseekPro : deepseekFast,
          maxTokens: fastVoice ? 260 : 8192,
          supportsVision: false,
        }
      : null;

  const makeGemini = (modelName: string, tier: string): ProviderCandidate | null =>
    geminiKey
      ? {
          id: "gemini",
          doomTier: tier,
          url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
          apiKey: geminiKey,
          model: modelName,
          maxTokens: fastVoice ? 260 : 8192,
          supportsVision: true,
        }
      : null;

  const makeOpenRouter = (pro: boolean, tier: string): ProviderCandidate | null =>
    openrouterKey
      ? {
          id: "openrouter",
          doomTier: tier,
          url: "https://openrouter.ai/api/v1/chat/completions",
          apiKey: openrouterKey,
          model: pro ? orPro : orFast,
          maxTokens: fastVoice ? 260 : 6144,
          supportsVision: true,
          extraHeaders: {
            "HTTP-Referer": "https://d-core.vercel.app",
            "X-Title": BRAND.name,
          },
        }
      : null;

  const list: Array<ProviderCandidate | null> = [];

  if (fastVoice) {
    // Sub-second voice lane: ultra-low-latency LPU first!
    list.push(
      makeGroq("DOOM Voice"),
      makeGemini(geminiFast, "DOOM Voice"),
      makeGemini(geminiFallback, "DOOM Voice"),
      makeDeepSeek(false, "DOOM Voice"),
      makeOpenRouter(false, "DOOM Voice")
    );
  } else if (hasImages || route === "vision") {
    list.push(
      makeGemini(geminiFast, "DOOM Vision"),
      makeGemini(geminiFallback, "DOOM Vision"),
      makeOpenRouter(false, "DOOM Vision"),
      makeGroq("DOOM Vision")
    );
  } else if (route === "pro" || (route === "auto" && heavy)) {
    list.push(
      makeGemini(geminiPro, "DOOM Pro"),
      makeGemini(geminiFast, "DOOM Pro"),
      makeGemini(geminiFallback, "DOOM Pro"),
      makeDeepSeek(true, "DOOM Pro"),
      makeDeepSeek(false, "DOOM Pro"),
      makeGroq("DOOM Pro"),
      makeOpenRouter(true, "DOOM Pro")
    );
  } else if (route === "fast") {
    list.push(
      makeGroq("DOOM Flash"),
      makeDeepSeek(false, "DOOM Flash"),
      makeGemini(geminiFast, "DOOM Flash"),
      makeGemini(geminiFallback, "DOOM Flash"),
      makeOpenRouter(false, "DOOM Flash")
    );
  } else {
    // Auto default: instant ~250ms first token via fast LPU, seamless cloud failover
    list.push(
      makeGroq("DOOM Apex"),
      makeGemini(geminiFast, "DOOM Apex"),
      makeGemini(geminiFallback, "DOOM Apex"),
      makeDeepSeek(false, "DOOM Apex"),
      makeOpenRouter(false, "DOOM Apex")
    );
  }

  return list.filter((x): x is ProviderCandidate => x !== null);
}

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "chat", 30);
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
      fastVoice = false,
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
      fastVoice?: boolean;
      systemPrompt?: string;
      replicaVoice?: string;
      files?: Array<{ name: string; content: string }>;
      memories?: string[];
      existingForge?: { title: string; type: string; content: string; version: number } | null;
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: "No messages provided." }, { status: 400 });
    }

    const recentMessages = messages.slice(fastVoice ? -8 : -20);
    const lastUserMsg = [...recentMessages].reverse().find((m) => m.role === "user");
    const lastPromptText = String(lastUserMsg?.content || "").slice(0, 12000);
    const hasImages = recentMessages.some((m) =>
      (m.attachments || []).some((a) => a.kind === "image" && Boolean(a.dataUrl))
    );

    const heavy = !fastVoice && (forgeMode || isHeavyTask(lastPromptText));
    const candidates = buildProviderChain(forgeMode ? "pro" : route, hasImages, heavy, fastVoice);

    if (candidates.length === 0) {
      return NextResponse.json(
        { error: "DOOM Core engine keys are not configured yet in server environment." },
        { status: 400 }
      );
    }

    let webSources: WebSource[] = [];
    let searchProvider = "none";
    const effectiveSearchMode = fastVoice ? "off" : searchMode;
    if (!forgeMode && shouldAutoSearch(lastPromptText, effectiveSearchMode)) {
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
      fastVoice
        ? "VOICE CONVERSATION MODE: Reply naturally in 1 to 3 concise spoken sentences. No markdown tables, bullet lists, or code blocks unless specifically asked. Speak smoothly like a sharp human collaborator."
        : STYLE_PROMPTS[style] || STYLE_PROMPTS.default,
    ];

    if (!fastVoice) {
      sysParts.push(FORGE_SYSTEM_RULES);
    }

    if (forgeMode) {
      sysParts.push(
        'FORGE MODE IS ACTIVE (Architect -> Build -> Verify): First write a crisp 3-bullet Architecture Plan, then immediately emit the COMPLETE runnable deliverable inside <forge_artifact title="..." type="html"> (or react/svg/mermaid).'
      );
    }

    if (style === "replica" && replicaVoice?.trim()) {
      sysParts.push(`USER PERSONAL VOICE PROFILE:\n${replicaVoice.slice(0, 2500)}`);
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

    if (existingForge?.content && !fastVoice) {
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
        `LIVE WEB RESULTS — Synthesize verified facts cleanly from these sources and never invent trademark numbers, registration IDs, or fake URLs:\n${formattedSources}`
      );
    } else if (!fastVoice) {
      sysParts.push(
        "FACTUAL INTEGRITY: Never invent specific trademark registration numbers, company CINs, or unverified live statistics. If live web verification wasn't run for a specific registry/brand check, say so clearly."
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
              (imgAtts.length > 0 ? "[User attached an image]" : ""),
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
          let lastError = "DOOM Core is momentarily busy. Please try again.";

          for (const candidate of candidates) {
            const upCtrl = new AbortController();
            const timer = setTimeout(() => upCtrl.abort(), fastVoice ? 7500 : 18000);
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
                signal: upCtrl.signal,
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${candidate.apiKey}`,
                  ...(candidate.extraHeaders || {}),
                },
                body: JSON.stringify(payload),
              });
              clearTimeout(timer);

              if (res.ok && res.body) {
                activeResponse = res;
                activeCandidate = candidate;
                break;
              }
              lastError = `Engine tier busy (${res.status})`;
            } catch {
              clearTimeout(timer);
              lastError = "Connection timed out — switching tier";
            }
          }

          if (!activeResponse || !activeResponse.body || !activeCandidate) {
            emit({ type: "error", error: lastError });
            controller.close();
            return;
          }

          // Emit ONLY sovereign DOOM tier labels — NEVER third-party names
          emit({
            type: "meta",
            engine: activeCandidate.doomTier,
            model: activeCandidate.doomTier,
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
                // Skip keepalive frame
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
