import { NextRequest, NextResponse } from "next/server";
import { protectApiRoute } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "stt", 20);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  if (!groqKey) {
    return NextResponse.json({ text: "", fallback: true });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ error: "Audio file missing." }, { status: 400 });
    }

    const upstream = new FormData();
    upstream.append("file", file, "voice.webm");
    upstream.append("model", "whisper-large-v3-turbo");
    upstream.append("response_format", "json");

    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${groqKey}` },
      body: upstream,
    });

    if (!res.ok) {
      return NextResponse.json({ text: "", fallback: true });
    }

    const data = await res.json();
    return NextResponse.json({ text: String(data?.text || "").trim() });
  } catch {
    return NextResponse.json({ text: "", fallback: true });
  }
}
