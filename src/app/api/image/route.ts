import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const { prompt } = (await req.json()) as { prompt?: string };
    const cleanPrompt = (prompt || "").trim();
    if (!cleanPrompt) {
      return NextResponse.json({ error: "Please provide an image prompt after /img." }, { status: 400 });
    }

    const cfAccount = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
    const cfToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
    const pollKey = (process.env.POLLINATIONS_API_KEY || "").trim();

    // 1. Cloudflare Workers AI FLUX.1 Schnell (Free daily tier)
    if (cfAccount && cfToken) {
      try {
        const cfRes = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${cfToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ prompt: cleanPrompt, num_steps: 4 }),
          }
        );

        if (cfRes.ok) {
          const contentType = cfRes.headers.get("content-type") || "";
          if (contentType.includes("application/json")) {
            const data = await cfRes.json();
            const b64 = data?.result?.image;
            if (b64) {
              return NextResponse.json({
                imageUrl: `data:image/jpeg;base64,${b64}`,
                model: "FLUX.1 Schnell (Cloudflare)",
              });
            }
          } else {
            const buf = Buffer.from(await cfRes.arrayBuffer());
            return NextResponse.json({
              imageUrl: `data:image/png;base64,${buf.toString("base64")}`,
              model: "FLUX.1 Schnell (Cloudflare)",
            });
          }
        }
      } catch {
        // fall through to Pollinations
      }
    }

    // 2. Pollinations AI Cloud Image (supports POLLINATIONS_API_KEY or free public endpoint)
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
        const buf = Buffer.from(await pollRes.arrayBuffer());
        return NextResponse.json({
          imageUrl: `data:${ct};base64,${buf.toString("base64")}`,
          model: "FLUX (Pollinations Cloud)",
        });
      }
    }

    return NextResponse.json(
      {
        error:
          "Cloud image generators returned an error. Verify CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN or POLLINATIONS_API_KEY in Vercel.",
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
