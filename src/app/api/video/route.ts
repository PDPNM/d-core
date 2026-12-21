import { NextRequest, NextResponse } from "next/server";
import { cleanVideoPrompt } from "@/lib/intentRouter";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const { prompt } = (await req.json()) as { prompt?: string };
    const cleanPrompt = cleanVideoPrompt(prompt || "");
    if (!cleanPrompt) {
      return NextResponse.json(
        { error: "Tell DOOM what video you want to generate." },
        { status: 400 }
      );
    }

    const pollKey = (process.env.POLLINATIONS_API_KEY || "").trim();
    if (!pollKey) {
      return NextResponse.json(
        {
          error:
            "Video generation requires a paid POLLINATIONS_API_KEY balance in Vercel Environment Variables (free Quest credits cover images/audio only).",
        },
        { status: 503 }
      );
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    try {
      const encoded = encodeURIComponent(cleanPrompt.slice(0, 500));
      const url = `https://gen.pollinations.ai/video/${encoded}?model=wan&duration=4`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${pollKey}` },
        signal: ctrl.signal,
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        if (res.status === 402 || res.status === 403) {
          return NextResponse.json(
            {
              error:
                "Pollinations video models require a paid wallet balance (free Quest credits don't cover video). Images and chat remain 100% free.",
            },
            { status: 402 }
          );
        }
        return NextResponse.json(
          { error: `Pollinations video API returned ${res.status}: ${txt.slice(0, 160)}` },
          { status: 502 }
        );
      }

      const ct = (res.headers.get("content-type") || "video/mp4").split(";")[0];
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength > 3_200_000) {
        return NextResponse.json(
          { error: "Generated video exceeded Vercel's 4.5MB serverless response cap." },
          { status: 413 }
        );
      }

      return NextResponse.json({
        videoUrl: `data:${ct};base64,${buf.toString("base64")}`,
        model: "Wan Video (Pollinations)",
        promptUsed: cleanPrompt,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Video generation failed" },
      { status: 500 }
    );
  }
}
