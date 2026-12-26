import { NextRequest, NextResponse } from "next/server";
import { protectApiRoute } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 20;

const ALLOWED_GEMINI_VOICES = new Set([
  "Aoede",
  "Zephyr",
  "Sulafat",
  "Leda",
  "Kore",
  "Charon",
  "Algieba",
  "Orus",
  "Puck",
  "Fenrir",
]);

function wrapPcm16ToWav(pcm: Buffer, sampleRate = 24000, channels = 1): Buffer {
  // If already starts with "RIFF", return directly
  if (pcm.length >= 12 && pcm.subarray(0, 4).toString("ascii") === "RIFF") {
    return pcm;
  }
  const bitsPerSample = 16;
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "tts", 30);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const {
      text,
      voice,
      geminiVoice,
      languageCode = "en-IN",
      gender = "female",
    } = (await req.json()) as {
      text?: string;
      voice?: string;
      geminiVoice?: string;
      languageCode?: string;
      gender?: "female" | "male";
    };

    const clean = String(text || "")
      .replace(
        /<(?:forge_artifact|forge|doom_artifact)[\s\S]*?<\/(?:forge_artifact|forge|doom_artifact)>/gi,
        "Done — opened it in DOOM Studio."
      )
      .replace(/```[\s\S]*?```/g, " code block ")
      .replace(/[#*_`>|]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 680);

    if (!clean) return NextResponse.json({ fallback: true }, { status: 200 });

    const defaultGemVoice = gender === "male" ? "Charon" : "Aoede";
    const chosenGemVoice =
      geminiVoice && ALLOWED_GEMINI_VOICES.has(geminiVoice)
        ? geminiVoice
        : defaultGemVoice;

    // Tier 1: Gemini 3.8 Flash-Lite TTS -> Flash TTS (103-132 languages, studio female & male voices)
    const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (geminiKey) {
      const ttsModels = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"];
      for (const model of ttsModels) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 5500);
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
            geminiKey
          )}`;
          const res = await fetch(url, {
            method: "POST",
            signal: ctrl.signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: clean }] }],
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: chosenGemVoice },
                  },
                  languageCode: String(languageCode || "en-IN").slice(0, 12),
                },
              },
            }),
          });
          clearTimeout(timer);

          if (res.ok) {
            const data = await res.json();
            const parts = data?.candidates?.[0]?.content?.parts || [];
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const audioPart = parts.find((p: any) => p?.inlineData?.data);
            if (audioPart?.inlineData?.data) {
              const rawBuf = Buffer.from(audioPart.inlineData.data, "base64");
              const mime = String(audioPart.inlineData.mimeType || "audio/wav").toLowerCase();
              const isRawPcm = mime.includes("l16") || mime.includes("pcm");
              const outBuf = isRawPcm ? wrapPcm16ToWav(rawBuf, 24000, 1) : rawBuf;
              const outType = isRawPcm ? "audio/wav" : mime;
              return new Response(new Uint8Array(outBuf), {
                status: 200,
                headers: {
                  "Content-Type": outType,
                  "Cache-Control": "no-store",
                },
              });
            }
          }
        } catch {
          clearTimeout(timer);
        }
      }
    }

    // Tier 2: ElevenLabs (if user added ELEVENLABS_API_KEY)
    const elKey = (process.env.ELEVENLABS_API_KEY || "").trim();
    if (elKey) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3200);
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

    // Tier 3: Groq Orpheus Expressive TTS (English backup)
    const groqKey = (process.env.GROQ_API_KEY || "").trim();
    const isEnglish = String(languageCode || "en").toLowerCase().startsWith("en");
    if (groqKey && isEnglish) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      try {
        const allowed = new Set(["daniel", "troy", "austin", "autumn", "diana", "hannah"]);
        const fallbackOrph = gender === "male" ? "daniel" : "autumn";
        const chosen = voice && allowed.has(voice.toLowerCase()) ? voice.toLowerCase() : fallbackOrph;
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
