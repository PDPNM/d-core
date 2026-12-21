import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  if (!groqKey) {
    return NextResponse.json(
      { error: "GROQ_API_KEY not configured", fallback: true },
      { status: 503 }
    );
  }

  try {
    const incomingForm = await req.formData();
    const audio = incomingForm.get("file");
    if (!audio || !(audio instanceof Blob)) {
      return NextResponse.json({ error: "Missing audio file" }, { status: 400 });
    }

    const forwardForm = new FormData();
    forwardForm.append("file", audio, "voice.webm");
    forwardForm.append("model", "whisper-large-v3-turbo");
    forwardForm.append("response_format", "json");
    forwardForm.append("language", "en");

    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${groqKey}`,
      },
      body: forwardForm,
    });

    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      return NextResponse.json(
        { error: `Groq Whisper error (${res.status}): ${errTxt.slice(0, 180)}`, fallback: true },
        { status: 502 }
      );
    }

    const data = await res.json();
    return NextResponse.json({ text: String(data?.text || "").trim() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Transcription failed", fallback: true },
      { status: 500 }
    );
  }
}
