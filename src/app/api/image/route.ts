import { NextRequest, NextResponse } from "next/server";
import { protectApiRoute } from "@/lib/security";
import { cleanMediaPrompt } from "@/lib/intentRouter";
import { uploadMediaToR2 } from "@/lib/r2Storage";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Fast ~300ms Visual Prompt Translator so cultural/Indian names (e.g., "Lord Ram")
 * render accurately as intended rather than literal English homonyms.
 */
async function translateToVisualPrompt(rawPrompt: string): Promise<string> {
  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const endpoint = groqKey
    ? {
        url: "https://api.groq.com/openai/v1/chat/completions",
        key: groqKey,
        model: process.env.GROQ_FAST_MODEL || "llama-3.3-70b-versatile",
      }
    : geminiKey
    ? {
        url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        key: geminiKey,
        model: process.env.GEMINI_FAST_MODEL || "gemini-3.8-flash",
      }
    : null;

  if (!endpoint) return rawPrompt;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2400);
  try {
    const res = await fetch(endpoint.url, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${endpoint.key}`,
      },
      body: JSON.stringify({
        model: endpoint.model,
        messages: [
          {
            role: "system",
            content:
              "Rewrite the user's request into a single vivid, unambiguous English image-generation prompt (under 65 words). Resolve cultural/Indian figures explicitly (for example, 'Lord Ram' -> 'the Hindu deity Shri Rama, a noble human prince wearing a golden crown and royal silk dhoti holding a celestial bow, serene divine expression', NEVER an animal). Output ONLY the prompt text.",
          },
          { role: "user", content: rawPrompt },
        ],
        max_tokens: 120,
        temperature: 0.4,
      }),
    });
    clearTimeout(timer);
    if (!res.ok) return rawPrompt;
    const data = await res.json();
    const expanded = String(data?.choices?.[0]?.message?.content || "").trim();
    return expanded.length >= 10 ? expanded.slice(0, 700) : rawPrompt;
  } catch {
    clearTimeout(timer);
    return rawPrompt;
  }
}

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "image", 12);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const { prompt } = (await req.json()) as { prompt?: string };
    const cleanPrompt = cleanMediaPrompt(String(prompt || "")).slice(0, 700);
    if (!cleanPrompt) {
      return NextResponse.json({ error: "Image prompt is empty." }, { status: 400 });
    }

    const visualPrompt = await translateToVisualPrompt(cleanPrompt);

    const cfAccount = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
    const cfToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
    const falKey = (process.env.FAL_KEY || "").trim();
    const pollKey = (process.env.POLLINATIONS_API_KEY || "").trim();

    let imageBuffer: Buffer | null = null;
    let contentType = "image/jpeg";
    const engineLabel = "DOOM Studio";

    // Tier 1: Cloudflare Workers AI FLUX.1 Schnell (sharp 6 steps)
    if (cfAccount && cfToken) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 18000);
      try {
        const res = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
          {
            method: "POST",
            signal: ctrl.signal,
            headers: {
              Authorization: `Bearer ${cfToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ prompt: visualPrompt, steps: 6 }),
          }
        );
        clearTimeout(timer);

        if (res.ok) {
          const ct = res.headers.get("content-type") || "";
          if (ct.includes("application/json")) {
            const json = await res.json();
            const b64 = json?.result?.image;
            if (typeof b64 === "string" && b64.length > 50) {
              imageBuffer = Buffer.from(b64, "base64");
              contentType = "image/jpeg";
            }
          } else {
            const ab = await res.arrayBuffer();
            if (ab.byteLength > 100) {
              imageBuffer = Buffer.from(ab);
              contentType = ct.includes("png") ? "image/png" : "image/jpeg";
            }
          }
        }
      } catch {
        clearTimeout(timer);
      }
    }

    // Tier 2: fal.ai
    if (!imageBuffer && falKey) {
      try {
        const res = await fetch("https://fal.run/fal-ai/flux/schnell", {
          method: "POST",
          headers: {
            Authorization: `Key ${falKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            prompt: visualPrompt,
            image_size: "square_hd",
            num_inference_steps: 4,
          }),
        });
        if (res.ok) {
          const json = await res.json();
          const url = json?.images?.[0]?.url;
          if (typeof url === "string" && url.startsWith("http")) {
            const imgRes = await fetch(url);
            if (imgRes.ok) {
              imageBuffer = Buffer.from(await imgRes.arrayBuffer());
              contentType = imgRes.headers.get("content-type") || "image/jpeg";
            } else {
              return NextResponse.json({
                imageUrl: url,
                engine: engineLabel,
                promptUsed: cleanPrompt,
                storedInR2: false,
              });
            }
          }
        }
      } catch {
        // fall through
      }
    }

    // Tier 3: Pollinations Backup (768x768 keeps base64 fast & small)
    if (!imageBuffer) {
      try {
        const encoded = encodeURIComponent(visualPrompt);
        const seed = Math.floor(Math.random() * 999999);
        const endpoint = pollKey
          ? `https://gen.pollinations.ai/image/${encoded}?model=flux&width=768&height=768&seed=${seed}&nologo=true`
          : `https://image.pollinations.ai/prompt/${encoded}?model=flux&width=768&height=768&seed=${seed}&nologo=true`;
        const headers: Record<string, string> = {};
        if (pollKey) headers["Authorization"] = `Bearer ${pollKey}`;
        const pollRes = await fetch(endpoint, { headers });
        if (pollRes.ok) {
          const ct = pollRes.headers.get("content-type") || "image/jpeg";
          if (ct.startsWith("image/")) {
            imageBuffer = Buffer.from(await pollRes.arrayBuffer());
            contentType = ct;
          }
        }
      } catch {
        // fall through
      }
    }

    if (!imageBuffer) {
      return NextResponse.json(
        { error: "DOOM Studio could not render this image right now. Please try again." },
        { status: 502 }
      );
    }

    let finalUrl: string | null = null;
    try {
      finalUrl = await uploadMediaToR2({
        buffer: imageBuffer,
        contentType,
        userId: guard.userId,
        folder: "images",
      });
    } catch {
      finalUrl = null;
    }

    if (finalUrl) {
      return NextResponse.json({
        imageUrl: finalUrl,
        engine: engineLabel,
        promptUsed: cleanPrompt,
        storedInR2: true,
      });
    }

    const dataUrl = `data:${contentType};base64,${imageBuffer.toString("base64")}`;
    return NextResponse.json({
      imageUrl: dataUrl,
      engine: engineLabel,
      promptUsed: cleanPrompt,
      storedInR2: false,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Image generation failed." },
      { status: 500 }
    );
  }
}
