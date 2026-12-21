import { NextRequest, NextResponse } from "next/server";
import { cleanImagePrompt } from "@/lib/intentRouter";

export const runtime = "nodejs";
export const maxDuration = 60;

async function fetchWithTimeout(url: string, init: RequestInit, ms: number) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

const VISUAL_ARCHITECT_SYSTEM = `You are a visual prompt translator for the FLUX.1 image diffusion model (just like ChatGPT/DALL-E's internal prompt rewriter).
Rewrite the user's short or casual request into ONE vivid, unambiguous, concrete English visual description (45-85 words) that FLUX.1 can render accurately on the first try.

CRITICAL DISAMBIGUATION RULES:
- Never let English homonyms ruin cultural or Indian names!
  * "Lord Ram" / "Shri Ram" / "Ram" (deity) = Hindu god Shri Rama, a noble serene human Indian prince with dark blue-toned or warm royal complexion, ornate golden crown (mukut), tilak on forehead, traditional yellow/saffron silk dhoti and angavastram, holding a golden bow (Kodanda) and quiver of arrows. NEVER a sheep, goat, or horned animal!
  * "Mata Sita" / "Sita" = Hindu goddess Sita, graceful Indian royal woman wearing a rich red and gold silk saree, traditional gold jewelry, serene expression, lotus or floral garland.
  * "Laxman" / "Lakshman" = Hindu prince Lakshmana, fair-complexioned noble young Indian warrior prince in royal silk attire and golden crown, holding a bow and arrow, standing devotedly beside Rama.
  * "Lord Shiv" / "Shiva" / "Mahadev" = Hindu god Lord Shiva, serene meditative ascetic deity with ash-smeared blue-tinted skin, crescent moon in matted hair (jata), rudraksha beads, serpent around neck, holding a golden Trishul (trident), Himalayan Mount Kailash backdrop.
  * "Hanuman" = Hindu deity Lord Hanuman, strong devotional vanara warrior with golden crown, mace (gada), saffron dhoti, radiant divine aura.
  * "Krishna" / "Radha" = Hindu deity Lord Krishna with peacock feather in crown, flute, blue-toned skin, yellow pitambara silk, Vrindavan setting.
- Always specify concrete human appearance, clothing, poses, setting, lighting, and art style (photorealistic or rich classical digital painting, depending on the subject).
- Output ONLY the final image prompt text. No quotes, no markdown, no preamble, no explanation.`;

/**
 * Uses fast Groq LPU (or Gemini Flash backup) to expand casual/layman requests into
 * an unambiguous visual prompt so FLUX never misinterprets words like "Lord Ram" as an animal.
 */
async function expandPromptForFlux(userSubject: string): Promise<string> {
  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();

  if (groqKey) {
    try {
      const res = await fetchWithTimeout(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${groqKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "llama-3.3-70b-versatile",
            messages: [
              { role: "system", content: VISUAL_ARCHITECT_SYSTEM },
              { role: "user", content: userSubject },
            ],
            temperature: 0.35,
            max_tokens: 180,
          }),
        },
        4500
      );
      if (res.ok) {
        const data = await res.json();
        const text = String(data?.choices?.[0]?.message?.content || "")
          .replace(/^["']|["']$/g, "")
          .trim();
        if (text.length >= 20) return text;
      }
    } catch {
      // fall through to Gemini or raw
    }
  }

  if (geminiKey) {
    try {
      const res = await fetchWithTimeout(
        "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${geminiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "gemini-3.8-flash",
            messages: [
              { role: "system", content: VISUAL_ARCHITECT_SYSTEM },
              { role: "user", content: userSubject },
            ],
            temperature: 0.35,
            max_tokens: 180,
          }),
        },
        4500
      );
      if (res.ok) {
        const data = await res.json();
        const text = String(data?.choices?.[0]?.message?.content || "")
          .replace(/^["']|["']$/g, "")
          .trim();
        if (text.length >= 20) return text;
      }
    } catch {
      // fall through to deterministic fallback
    }
  }

  // Deterministic safety net if both LLMs time out
  if (/\b(lord\s+ram|shri\s+ram|sri\s+ram|ram\s+ji)\b/i.test(userSubject)) {
    return `${userSubject.replace(/\bram\b/gi, "Hindu god Shri Rama (noble human Indian prince with golden crown, bow and arrow, yellow silk robes, no animals)")}, traditional Indian epic devotional painting, warm divine golden lighting, highly detailed`;
  }
  return userSubject;
}

export async function POST(req: NextRequest) {
  try {
    const { prompt } = (await req.json()) as { prompt?: string };
    const cleanPrompt = cleanImagePrompt(prompt || "");
    if (!cleanPrompt) {
      return NextResponse.json(
        { error: "Tell DOOM what you want to draw or generate (for example: 'generate an image of Lord Shiv')." },
        { status: 400 }
      );
    }

    // Step 1: Translate layman prompt into a culturally accurate, unambiguous visual prompt
    const visualPrompt = await expandPromptForFlux(cleanPrompt);

    const cfAccount = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
    const cfToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
    const pollKey = (process.env.POLLINATIONS_API_KEY || "").trim();
    const errors: string[] = [];

    // Step 2: Primary — Cloudflare Workers AI FLUX.1 Schnell (steps: 6 for crisp faces/details)
    if (cfAccount && cfToken) {
      try {
        const cfRes = await fetchWithTimeout(
          `https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${cfToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ prompt: visualPrompt.slice(0, 1800), steps: 6 }),
          },
          22000
        );

        if (cfRes.ok) {
          const contentType = cfRes.headers.get("content-type") || "";
          if (contentType.includes("application/json")) {
            const data = await cfRes.json();
            const b64 = data?.result?.image;
            if (typeof b64 === "string" && b64.length > 100) {
              return NextResponse.json({
                imageUrl: `data:image/jpeg;base64,${b64}`,
                model: "FLUX.1 Schnell + Visual Architect (Cloudflare)",
                promptUsed: cleanPrompt,
                expandedPrompt: visualPrompt,
              });
            }
          } else {
            const buf = Buffer.from(await cfRes.arrayBuffer());
            if (buf.byteLength > 100 && buf.byteLength < 3_200_000) {
              const mime = contentType.startsWith("image/") ? contentType.split(";")[0] : "image/jpeg";
              return NextResponse.json({
                imageUrl: `data:${mime};base64,${buf.toString("base64")}`,
                model: "FLUX.1 Schnell + Visual Architect (Cloudflare)",
                promptUsed: cleanPrompt,
                expandedPrompt: visualPrompt,
              });
            }
          }
          errors.push("Cloudflare returned an empty or oversized image");
        } else {
          const errTxt = await cfRes.text().catch(() => "");
          errors.push(`Cloudflare HTTP ${cfRes.status}: ${errTxt.slice(0, 100)}`);
        }
      } catch (e) {
        errors.push(`Cloudflare: ${e instanceof Error ? e.message : "timeout"}`);
      }
    }

    // Step 3: Backup — Pollinations AI Cloud Image (768x768)
    try {
      const encoded = encodeURIComponent(visualPrompt.slice(0, 650));
      const seed = Math.floor(Math.random() * 999999);
      const endpoint = pollKey
        ? `https://gen.pollinations.ai/image/${encoded}?model=flux&width=768&height=768&seed=${seed}&nologo=true`
        : `https://image.pollinations.ai/prompt/${encoded}?model=flux&width=768&height=768&seed=${seed}&nologo=true`;

      const headers: Record<string, string> = {};
      if (pollKey) headers["Authorization"] = `Bearer ${pollKey}`;

      const pollRes = await fetchWithTimeout(endpoint, { headers }, 22000);
      if (pollRes.ok) {
        const ct = (pollRes.headers.get("content-type") || "image/jpeg").split(";")[0];
        if (ct.startsWith("image/")) {
          const buf = Buffer.from(await pollRes.arrayBuffer());
          if (buf.byteLength > 100 && buf.byteLength < 3_200_000) {
            return NextResponse.json({
              imageUrl: `data:${ct};base64,${buf.toString("base64")}`,
              model: "FLUX + Visual Architect (Pollinations)",
              promptUsed: cleanPrompt,
              expandedPrompt: visualPrompt,
            });
          }
        }
      } else {
        const errTxt = await pollRes.text().catch(() => "");
        errors.push(`Pollinations HTTP ${pollRes.status}: ${errTxt.slice(0, 100)}`);
      }
    } catch (e) {
      errors.push(`Pollinations: ${e instanceof Error ? e.message : "timeout"}`);
    }

    return NextResponse.json(
      {
        error: `Image generation failed (${errors.join(" | ") || "no image provider configured"}). Verify CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN in Vercel.`,
      },
      { status: 502 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Image generation failed" },
      { status: 500 }
    );
  }
}
