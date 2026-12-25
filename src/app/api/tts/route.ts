import { NextRequest, NextResponse } from "next/server";
import { protectApiRoute } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 15;

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "tts", 30);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const { text, voice } = (await req.json()) as { text?: string; voice?: string };
    const clean = String(text || "")
      .replace(/<(?:forge_artifact|forge|doom_artifact)[\s\S]*?<\/(?:forge_artifact|forge|doom_artifact)>/gi, "I built that in the Forge Studio.")
      .replace(/```[\s\S]*?```/g, " code block ")
      .replace(/[#*_`>|]/g, "")
      .trim()
      .slice(0, 750);

    if (!clean) return NextResponse.json({ fallback: true }, { status: 200 });

    // Tier 1: ElevenLabs (strict 2.4s timeout)
    const elKey = (process.env.ELEVENLABS_API_KEY || "").trim();
    if (elKey) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2400);
      try {
        const voiceId = (process.env.ELEVENLABS_VOICE_ID || "21m00Tcm4TlvDq8ikWAM").trim();
        const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
          method: "POST",
          signal: ctrl.signal,
          headers: {
            "xi-api-key": elKey,
            "Content-Type": "application/json",
            Accept: "audio/mpeg",
          },
          body: JSON.stringify({
            text: clean,
            model_id: "eleven_turbo_v2_5",
            voice_settings: { stability: 0.52, similarity_boost: 0.78 },
          }),
        });
        clearTimeout(timer);
        if (res.ok) {
          const audio = await res.arrayBuffer();
          return new Response(audio, {
            status: 200,
            headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
          });
        }
      } catch {
        clearTimeout(timer);
      }
    }

    // Tier 2: Groq Orpheus Expressive TTS (strict 2.4s timeout so it NEVER stalls voice)
    const groqKey = (process.env.GROQ_API_KEY || "").trim();
    if (groqKey) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2400);
      try {
        const allowed = new Set(["daniel", "troy", "austin", "autumn", "diana", "hannah"]);
        const chosen = voice && allowed.has(voice.toLowerCase()) ? voice.toLowerCase() : "daniel";
        const res = await fetch("https://api.groq.com/openai/v1/audio/speech", {
          method: "POST",
          signal: ctrl.signal,
          headers: {
            Authorization: `Bearer ${groqKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "canopylabs/orpheus-v1-english",
            voice: chosen,
            input: clean.slice(0, 500),
            response_format: "wav",
          }),
        });
        clearTimeout(timer);
        if (res.ok) {
          const wav = await res.arrayBuffer();
          return new Response(wav, {
            status: 200,
            headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" },
          });
        }
      } catch {
        clearTimeout(timer);
      }
    }

    return NextResponse.json({ fallback: true }, { status: 200 });
  } catch {
    return NextResponse.json({ fallback: true }, { status: 200 });
  }
}
