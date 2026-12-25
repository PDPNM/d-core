import { NextRequest, NextResponse } from "next/server";
import { protectApiRoute } from "@/lib/security";
import { cleanMediaPrompt } from "@/lib/intentRouter";
import { uploadMediaToR2 } from "@/lib/r2Storage";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "image", 12);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const { prompt } = (await req.json()) as { prompt?: string };
    const cleanPrompt = cleanMediaPrompt(String(prompt || "")).slice(0, 800);
    if (!cleanPrompt) {
      return NextResponse.json({ error: "Image prompt is empty." }, { status: 400 });
    }

    const cfAccount = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
    const cfToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
    const falKey = (process.env.FAL_KEY || "").trim();
    const pollKey = (process.env.POLLINATIONS_API_KEY || "").trim();

    let imageBuffer: Buffer | null = null;
    let contentType = "image/jpeg";
    let engineLabel = "Cloudflare FLUX.1 Schnell";

    // Tier 1: Cloudflare Workers AI FLUX.1 Schnell (fast 4 steps)
    if (cfAccount && cfToken) {
      try {
        const res = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${cfToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ prompt: cleanPrompt, steps: 4 }),
          }
        );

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
        // fall through
      }
    }

    // Tier 2: fal.ai FLUX.1 Schnell
    if (!imageBuffer && falKey) {
      try {
        const res = await fetch("https://fal.run/fal-ai/flux/schnell", {
          method: "POST",
          headers: {
            Authorization: `Key ${falKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            prompt: cleanPrompt,
            image_size: "square_hd",
            num_inference_steps: 4,
          }),
        });

        if (res.ok) {
          const json = await res.json();
          const url = json?.images?.[0]?.url;
          if (typeof url === "string" && url.startsWith("http")) {
            engineLabel = "fal.ai FLUX.1 Schnell";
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

    // Tier 3: Pollinations FLUX Cloud
    if (!imageBuffer) {
      try {
        const encoded = encodeURIComponent(cleanPrompt);
        const seed = Math.floor(Math.random() * 999999);
        const endpoint = pollKey
          ? `https://gen.pollinations.ai/image/${encoded}?model=flux&width=1024&height=1024&seed=${seed}&nologo=true`
          : `https://image.pollinations.ai/prompt/${encoded}?model=flux&width=1024&height=1024&seed=${seed}&nologo=true`;

        const headers: Record<string, string> = {};
        if (pollKey) headers["Authorization"] = `Bearer ${pollKey}`;

        const pollRes = await fetch(endpoint, { headers });
        if (pollRes.ok) {
          const ct = pollRes.headers.get("content-type") || "image/jpeg";
          if (ct.startsWith("image/")) {
            imageBuffer = Buffer.from(await pollRes.arrayBuffer());
            contentType = ct;
            engineLabel = "FLUX (Pollinations Cloud)";
          }
        }
      } catch {
        // fall through
      }
    }

    if (!imageBuffer) {
      return NextResponse.json(
        {
          error:
            "Cloud image generation failed. Check CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN, FAL_KEY, or POLLINATIONS_API_KEY in Vercel.",
        },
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
