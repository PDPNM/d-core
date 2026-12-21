import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

function cleanForSpeech(raw: string): string {
  return raw
    .replace(/<doom_artifact[\s\S]*?<\/doom_artifact>/gi, "I have opened the artifact in Studio.")
    .replace(/```[\s\S]*?```/g, "code block.")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#*_`>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export async function POST(req: NextRequest) {
  try {
    const { text, voice } = (await req.json()) as { text?: string; voice?: string };
    const clean = cleanForSpeech(text || "");
    if (!clean) return NextResponse.json({ fallback: true });

    // 1. ElevenLabs (if configured)
    const elevenKey = (process.env.ELEVENLABS_API_KEY || "").trim();
    if (elevenKey) {
      const voiceId = (process.env.ELEVENLABS_VOICE_ID || "21m00Tcm4TlvDq8ikWAM").trim();
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        method: "POST",
        headers: {
          "xi-api-key": elevenKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: clean.slice(0, 1400),
          model_id: "eleven_turbo_v2_5",
          voice_settings: { stability: 0.55, similarity_boost: 0.75 },
        }),
      });
      if (res.ok) {
        const audioBuf = await res.arrayBuffer();
        return new NextResponse(audioBuf, {
          status: 200,
          headers: { "Content-Type": "audio/mpeg" },
        });
      }
    }

    // 2. Groq Orpheus v1 English (₹0 neural voice — 200-char limit per clip)
    const groqKey = (process.env.GROQ_API_KEY || "").trim();
    if (groqKey && clean.length <= 198) {
      const allowedVoices = new Set(["daniel", "troy", "austin", "hannah", "diana", "autumn"]);
      const chosenVoice = voice && allowedVoices.has(voice.toLowerCase()) ? voice.toLowerCase() : "daniel";

      const groqRes = await fetch("https://api.groq.com/openai/v1/audio/speech", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${groqKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "canopylabs/orpheus-v1-english",
          voice: chosenVoice,
          input: clean,
          response_format: "wav",
        }),
      });

      if (groqRes.ok) {
        const wavBuf = await groqRes.arrayBuffer();
        return new NextResponse(wavBuf, {
          status: 200,
          headers: { "Content-Type": "audio/wav" },
        });
      }
    }

    return NextResponse.json({ fallback: true }, { status: 200 });
  } catch {
    return NextResponse.json({ fallback: true }, { status: 200 });
  }
}
