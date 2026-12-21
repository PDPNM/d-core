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

    const cfAccount = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
    const cfToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
    const pollKey = (process.env.POLLINATIONS_API_KEY || "").trim();
    const errors: string[] = [];

    // 1. Primary: Cloudflare Workers AI FLUX.1 Schnell (official `steps` param, fast JPEG base64)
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
            body: JSON.stringify({ prompt: cleanPrompt.slice(0, 1800), steps: 4 }),
          },
          20000
        );

        if (cfRes.ok) {
          const contentType = cfRes.headers.get("content-type") || "";
          if (contentType.includes("application/json")) {
            const data = await cfRes.json();
            const b64 = data?.result?.image;
            if (typeof b64 === "string" && b64.length > 100) {
              return NextResponse.json({
                imageUrl: `data:image/jpeg;base64,${b64}`,
                model: "FLUX.1 Schnell (Cloudflare)",
                promptUsed: cleanPrompt,
              });
            }
          } else {
            const buf = Buffer.from(await cfRes.arrayBuffer());
            if (buf.byteLength > 100 && buf.byteLength < 3_200_000) {
              const mime = contentType.startsWith("image/") ? contentType.split(";")[0] : "image/jpeg";
              return NextResponse.json({
                imageUrl: `data:${mime};base64,${buf.toString("base64")}`,
                model: "FLUX.1 Schnell (Cloudflare)",
                promptUsed: cleanPrompt,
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

    // 2. Backup: Pollinations AI Cloud Image (768x768 keeps response fast and well under Vercel's 4.5MB payload limit)
    try {
      const encoded = encodeURIComponent(cleanPrompt.slice(0, 600));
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
              model: "FLUX (Pollinations Cloud)",
              promptUsed: cleanPrompt,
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
