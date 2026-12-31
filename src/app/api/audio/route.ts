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
      console.error("audio: POLLINATIONS_API_KEY is not set");
      return NextResponse.json(
        { error: "Voiceover is not available right now." },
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
      return NextResponse.json(
        { error: `Voiceover generation failed (${res.status}).` },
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
    const message = "Audio error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
