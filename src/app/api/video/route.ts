import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const { prompt } = (await req.json()) as { prompt?: string };
    const cleanPrompt = (prompt || "").trim();
    if (!cleanPrompt) {
      return NextResponse.json({ error: "Please provide a video prompt after /video." }, { status: 400 });
    }

    const pollKey = (process.env.POLLINATIONS_API_KEY || "").trim();
    if (!pollKey) {
      return NextResponse.json(
        {
          error:
            "POLLINATIONS_API_KEY is required in Vercel Environment Variables for /video generation.",
        },
        { status: 503 }
      );
    }

    const encoded = encodeURIComponent(cleanPrompt);
    const url = `https://gen.pollinations.ai/video/${encoded}?model=wan&duration=4`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${pollKey}` },
    });

    if (!res.ok) {
      const txt = await res.text();
      return NextResponse.json(
        { error: `Pollinations video API returned ${res.status}: ${txt.slice(0, 180)}` },
        { status: 502 }
      );
    }

    const ct = res.headers.get("content-type") || "video/mp4";
    const buf = Buffer.from(await res.arrayBuffer());
    return NextResponse.json({
      videoUrl: `data:${ct};base64,${buf.toString("base64")}`,
      model: "Wan Video (Pollinations)",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Video generation failed" },
      { status: 500 }
    );
  }
}
