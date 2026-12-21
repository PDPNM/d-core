import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

async function generateWithCloudflare(prompt: string, steps: number) {
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
  if (!accountId || !apiToken) {
    throw new Error("Cloudflare Workers AI keys not configured");
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      prompt: prompt.slice(0, 2000),
      steps: Math.min(8, Math.max(1, steps)),
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Cloudflare HTTP ${res.status}: ${errText.slice(0, 220)}`);
  }

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = await res.json();
    const b64 = data?.result?.image || data?.image;
    if (!b64) throw new Error("Cloudflare returned JSON without image payload");
    return {
      imageUrl: `data:image/jpeg;base64,${b64}`,
      model: "Cloudflare · FLUX.1-schnell",
      resolution: "1024×1024",
    };
  }

  const arr = await res.arrayBuffer();
  const b64 = Buffer.from(arr).toString("base64");
  return {
    imageUrl: `data:${contentType || "image/png"};base64,${b64}`,
    model: "Cloudflare · FLUX.1-schnell",
    resolution: "1024×1024",
  };
}

async function generateWithPollinations(prompt: string) {
  const apiKey = (process.env.POLLINATIONS_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("Pollinations API key not configured");
  }

  const seed = Math.floor(Math.random() * 999999);
  const url = `https://gen.pollinations.ai/image/${encodeURIComponent(
    prompt.slice(0, 1500)
  )}?model=black-forest-labs/flux.1-schnell&width=1024&height=1024&seed=${seed}&nologo=true`;

  const res = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${apiKey}` },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Pollinations HTTP ${res.status}: ${errText.slice(0, 220)}`);
  }

  const contentType = res.headers.get("content-type") || "image/jpeg";
  const arr = await res.arrayBuffer();
  const b64 = Buffer.from(arr).toString("base64");

  return {
    imageUrl: `data:${contentType};base64,${b64}`,
    model: "Pollinations · FLUX.1-schnell",
    resolution: "1024×1024",
  };
}

export async function POST(req: NextRequest) {
  try {
    const { prompt, steps = 4 } = (await req.json()) as {
      prompt?: string;
      steps?: number;
    };

    if (!prompt?.trim()) {
      return NextResponse.json({ error: "Please describe the image you want to create." }, { status: 400 });
    }

    const cleanPrompt = prompt.trim();
    const errors: string[] = [];

    try {
      const result = await generateWithCloudflare(cleanPrompt, steps);
      return NextResponse.json(result);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : "Cloudflare failed");
      if (process.env.POLLINATIONS_API_KEY) {
        try {
          const fallback = await generateWithPollinations(cleanPrompt);
          return NextResponse.json(fallback);
        } catch (err2) {
          errors.push(err2 instanceof Error ? err2.message : "Pollinations fallback failed");
        }
      }
    }

    return NextResponse.json(
      {
        error: `Image generation failed. Verify your Cloudflare or Pollinations keys in Settings.\nDetails: ${errors.join(
          " | "
        )}`,
      },
      { status: 502 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected image server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
