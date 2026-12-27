import { NextRequest, NextResponse } from "next/server";
import { protectApiRoute } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 45;

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "audio", 15);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const { text, voice = "nova" } = (await req.json()) as {
      text?: string;
      voice?: string;
    };

    if (!text?.trim()) {
      return NextResponse.json({ error: "Provide narration text to synthesize." }, { status: 400 });
    }

    const apiKey = (process.env.POLLINATIONS_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "POLLINATIONS_API_KEY is missing in Vercel Environment Variables." },
        { status: 400 }
      );
    }

    const url = `https://gen.pollinations.ai/audio/${encodeURIComponent(
      text.trim().slice(0, 1500)
    )}?voice=${encodeURIComponent(voice)}`;

    const res = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { error: `Voiceover generation failed (${res.status}): ${errText.slice(0, 180)}` },
        { status: 502 }
      );
    }

    const contentType = res.headers.get("content-type") || "audio/mpeg";
    const arr = await res.arrayBuffer();
    const b64 = Buffer.from(arr).toString("base64");

    return NextResponse.json({
      audioUrl: `data:${contentType};base64,${b64}`,
      voice,
      model: "Pollinations · Voice Studio",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Audio error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
