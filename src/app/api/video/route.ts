import { NextRequest, NextResponse } from "next/server";
import { protectApiRoute } from "@/lib/security";
import { cleanMediaPrompt } from "@/lib/intentRouter";
import { uploadMediaToR2 } from "@/lib/r2Storage";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "video", 6);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const { prompt } = (await req.json()) as { prompt?: string };
    const cleanPrompt = cleanMediaPrompt(String(prompt || "")).slice(0, 600);
    if (!cleanPrompt) {
      return NextResponse.json({ error: "Video prompt is empty." }, { status: 400 });
    }

    const pollKey = (process.env.POLLINATIONS_API_KEY || "").trim();
    if (!pollKey) {
      return NextResponse.json(
        {
          error:
            "Add POLLINATIONS_API_KEY in Vercel Environment Variables to enable /video generation.",
        },
        { status: 400 }
      );
    }

    const encoded = encodeURIComponent(cleanPrompt);
    const seed = Math.floor(Math.random() * 999999);
    const url = `https://gen.pollinations.ai/image/${encoded}?model=wan&seed=${seed}&nologo=true`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${pollKey}` },
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Cloud video provider returned ${res.status}. Try a shorter visual prompt.` },
        { status: 502 }
      );
    }

    const ct = res.headers.get("content-type") || "video/mp4";
    const buf = Buffer.from(await res.arrayBuffer());

    let r2Url: string | null = null;
    try {
      r2Url = await uploadMediaToR2({
        buffer: buf,
        contentType: ct,
        userId: guard.userId,
        folder: "videos",
      });
    } catch {
      r2Url = null;
    }

    if (r2Url) {
      return NextResponse.json({
        videoUrl: r2Url,
        engine: "Pollinations Wan Video",
        promptUsed: cleanPrompt,
        storedInR2: true,
      });
    }

    return NextResponse.json({
      videoUrl: `data:${ct};base64,${buf.toString("base64")}`,
      engine: "Pollinations Wan Video",
      promptUsed: cleanPrompt,
      storedInR2: false,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Video generation failed." },
      { status: 500 }
    );
  }
}
