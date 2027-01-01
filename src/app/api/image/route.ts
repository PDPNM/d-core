import { NextRequest, NextResponse } from "next/server";
import { geminiKey, groqModel } from "@/lib/models";
import { protectApiRoute } from "@/lib/security";
import { cleanMediaPrompt } from "@/lib/intentRouter";
import { EDIT_HOLD, editPicture, IMAGE_HOLD, openaiKey, paintPicture, type Shape } from "@/lib/openai";
import { plansOn, settle, spend } from "@/lib/usage";
import { uploadMediaToR2 } from "@/lib/r2Storage";

export const runtime = "nodejs";
export const maxDuration = 60;

async function translateToVisualPrompt(rawPrompt: string): Promise<string> {
  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  const google = geminiKey();
  const endpoint = groqKey
    ? {
        url: "https://api.groq.com/openai/v1/chat/completions",
        key: groqKey,
        model: groqModel(),
      }
    : google
    ? {
        url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        key: google,
        model: process.env.GEMINI_FAST_MODEL || "gemini-3.5-flash-lite",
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

const PHOTO = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;
const SHAPES: Shape[] = ["1024x1024", "1536x1024", "1024x1536"];
/** Said no to here, before any service is asked. */
const NEVER = /\b(nude|naked|topless|undress\w*|nsfw|strip (her|him|them)|see[- ]through|(remove|take off|without) (her|his|their|the|all|any)?\s*(clothes|clothing|shirt|top|dress|bra|underwear|pants))\b/i;

/** Changes a photo. There is no free service for this, so it never falls back to one. */
async function editPhoto(userId: string, prompt: string, photos: unknown[], size: unknown) {
  const no = (error: string, status: number) => NextResponse.json({ error }, { status });
  if (!plansOn() || !openaiKey()) return no("Photo editing is not open yet.", 404);
  const asked = prompt.trim().slice(0, 1000);
  if (!asked) return no("Say what to change in the photo.", 400);
  const read = photos.slice(0, 3).map((p) => (typeof p === "string" ? PHOTO.exec(p) : null));
  if (photos.length > 3 || read.some((p) => !p)) return no("Leander can't read this photo. Use up to 3 JPG, PNG or WebP photos.", 400);
  if (NEVER.test(asked)) return no("Leander can't make that change.", 400);
  const spent = await spend(userId, "image", EDIT_HOLD);
  if (!spent.ok) return no(spent.error.replace("Better pictures come", "Photo editing comes").replace("Better pictures are", "Photo editing is"), 429);
  const made = await editPicture(asked, read.map((p) => ({ type: p![1], data: Buffer.from(p![2], "base64") })), SHAPES.find((s) => s === size) ?? "1024x1024");
  await settle(userId, spent, made && "image" in made ? made.cost : 0);
  if (!made) return no("Photo editing is not answering right now. Nothing was used from your plan.", 502);
  if ("declined" in made) return no("Leander can't make that change.", 400);
  const url = await uploadMediaToR2({ buffer: made.image, contentType: "image/jpeg", userId, folder: "images" }).catch(() => null);
  return NextResponse.json({ imageUrl: url || `data:image/jpeg;base64,${made.image.toString("base64")}`, storedInR2: Boolean(url) });
}

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "image", 12);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const { prompt, photos, size } = (await req.json()) as { prompt?: string; photos?: unknown; size?: unknown };
    if (Array.isArray(photos) && photos.length) return await editPhoto(guard.userId, String(prompt || ""), photos, size);
    const cleanPrompt = cleanMediaPrompt(String(prompt || "")).slice(0, 700);
    if (!cleanPrompt) {
      return NextResponse.json({ error: "Image prompt is empty." }, { status: 400 });
    }

    let imageBuffer: Buffer | null = null;
    let contentType = "image/jpeg";
    if (plansOn() && openaiKey()) {
      // Plans with better pictures use them until the allowance runs out. After that the free ones still work.
      const spent = await spend(guard.userId, "image", IMAGE_HOLD);
      if (spent.ok) {
        const made = await paintPicture(cleanPrompt);
        await settle(guard.userId, spent, made && "image" in made ? made.cost : 0);
        if (made && "declined" in made) return NextResponse.json({ error: "Leander can't make that picture." }, { status: 400 });
        if (made) imageBuffer = made.image;
      }
    }

    const visualPrompt = imageBuffer ? cleanPrompt : await translateToVisualPrompt(cleanPrompt);

    const cfAccount = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
    const cfToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
    const falKey = (process.env.FAL_KEY || "").trim();
    const pollKey = (process.env.POLLINATIONS_API_KEY || "").trim();

    const engineLabel = "Leander Studio";

    if (!imageBuffer && cfAccount && cfToken) {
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
        { error: "Leander Studio could not render this visual right now. Please try again." },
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
    console.error(err);
    return NextResponse.json(
      { error: "Image generation failed." },
      { status: 500 }
    );
  }
}
