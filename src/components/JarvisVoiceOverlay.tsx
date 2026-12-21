"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  Globe,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { DoomLogo } from "./DoomLogo";
import type { ThemeMode } from "@/lib/types";

export interface VoiceTranscriptTurn {
  role: "user" | "assistant";
  text: string;
}

const GEMINI_VOICES = [
  { id: "Charon", label: "Charon", desc: "Calm Jarvis Baritone" },
  { id: "Fenrir", label: "Fenrir", desc: "Deep Focused" },
  { id: "Puck", label: "Puck", desc: "Energetic & Quick" },
  { id: "Kore", label: "Kore", desc: "Crisp Studio" },
  { id: "Aoede", label: "Aoede", desc: "Warm Expressive" },
  { id: "Fola", label: "Fola", desc: "Natural Default" },
];

type VoiceEngine = "gemini-live" | "grounded-voice";
type OrbState = "idle" | "connecting" | "listening" | "thinking" | "searching" | "speaking" | "error";

function downsampleFloat32ToInt16(buffer: Float32Array, inputRate: number, outputRate = 16000): Int16Array {
  if (inputRate === outputRate) {
    const out = new Int16Array(buffer.length);
    for (let i = 0; i < buffer.length; i++) {
      const s = Math.max(-1, Math.min(1, buffer[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputRate / outputRate;
  const newLen = Math.floor(buffer.length / ratio);
  const out = new Int16Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const idx = i * ratio;
    const low = Math.floor(idx);
    const high = Math.min(low + 1, buffer.length - 1);
    const frac = idx - low;
    const sample = buffer[low] * (1 - frac) + buffer[high] * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...Array.from(slice));
  }
  return btoa(binary);
}

function base64ToFloat32Pcm24k(b64: string): Float32Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const floats = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    floats[i] = view.getInt16(i * 2, true) / 32768;
  }
  return floats;
}

export function JarvisVoiceOverlay({
  open,
  theme,
  memories,
  projectContext,
  recentTranscript,
  onClose,
  onCommitTurn,
  onGroundedTurn,
}: {
  open: boolean;
  theme: ThemeMode;
  memories: string[];
  projectContext: string;
  recentTranscript: string;
  onClose: () => void;
  onCommitTurn: (userText: string, assistantText: string, engineLabel: string) => void;
  onGroundedTurn: (spokenPrompt: string) => Promise<string>;
}) {
  const [engine, setEngine] = useState<VoiceEngine>("gemini-live");
  const [voiceName, setVoiceName] = useState("Charon");
  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [statusNote, setStatusNote] = useState("Ready to connect");
  const [errorMsg, setErrorMsg] = useState("");
  const [liveUserCaption, setLiveUserCaption] = useState("");
  const [liveAiCaption, setLiveAiCaption] = useState("");
  const [sessionTurns, setSessionTurns] = useState<VoiceTranscriptTurn[]>([]);
  const [audioLevel, setAudioLevel] = useState(0);

  // Refs for real-time audio & WebSocket lifecycle
  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const mutedRef = useRef(false);
  const pendingUserRef = useRef("");
  const pendingAiRef = useRef("");

  // Camera refs
  const camStreamRef = useRef<MediaStream | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const camTimerRef = useRef<number | null>(null);

  // Grounded voice refs
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const groundedAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const stopPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current = [];
    if (playCtxRef.current) {
      nextPlayTimeRef.current = playCtxRef.current.currentTime;
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (camTimerRef.current) {
      window.clearInterval(camTimerRef.current);
      camTimerRef.current = null;
    }
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
    setCameraOn(false);
  }, []);

  const cleanupAll = useCallback(() => {
    stopPlaybackQueue();
    stopCamera();

    try {
      wsRef.current?.close();
    } catch {
      // ignore
    }
    wsRef.current = null;

    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;

    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;

    try {
      captureCtxRef.current?.close();
    } catch {
      // ignore
    }
    captureCtxRef.current = null;

    try {
      playCtxRef.current?.close();
    } catch {
      // ignore
    }
    playCtxRef.current = null;

    try {
      mediaRecRef.current?.stop();
    } catch {
      // ignore
    }
    mediaRecRef.current = null;

    if (groundedAudioRef.current) {
      groundedAudioRef.current.pause();
      groundedAudioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setAudioLevel(0);
  }, [stopCamera, stopPlaybackQueue]);

  // Schedule 24kHz PCM chunk from Gemini 4 Live
  const enqueuePcm24k = useCallback((b64: string) => {
    if (!playCtxRef.current) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      playCtxRef.current = new AC({ sampleRate: 24000 });
      nextPlayTimeRef.current = playCtxRef.current.currentTime;
    }
    const ctx = playCtxRef.current;
    if (ctx.state === "suspended") ctx.resume();

    const floats = base64ToFloat32Pcm24k(b64);
    if (!floats.length) return;

    const audioBuffer = ctx.createBuffer(1, floats.length, 24000);
    audioBuffer.getChannelData(0).set(floats);

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime + 0.02, nextPlayTimeRef.current);
    src.start(startAt);
    nextPlayTimeRef.current = startAt + audioBuffer.duration;
    activeSourcesRef.current.push(src);

    src.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== src);
      if (activeSourcesRef.current.length === 0) {
        setOrbState((curr) => (curr === "speaking" ? "listening" : curr));
      }
    };
  }, []);

  // Start Gemini 4 Live Real-Time Session
  const startGeminiLive = useCallback(async () => {
    cleanupAll();
    setErrorMsg("");
    setOrbState("connecting");
    setStatusNote("Minting secure ephemeral token...");
    pendingUserRef.current = "";
    pendingAiRef.current = "";

    try {
      // 1. Request short-lived ephemeral token from our backend
      const tokRes = await fetch("/api/live-token", { method: "POST" });
      const tokData = await tokRes.json();
      if (!tokRes.ok || !tokData?.wsUrl) {
        throw new Error(tokData?.error || "Could not start Gemini 4 Live session");
      }

      // 2. Ask microphone permission with echo cancellation for barge-in
      setStatusNote("Opening microphone...");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;

      // 3. Connect directly to Gemini 4 Live WebSocket
      setStatusNote("Connecting to Gemini 4 Live...");
      const ws = new WebSocket(tokData.wsUrl);
      wsRef.current = ws;

      const sysLines = [
        "You are DOOM in real-time Jarvis Voice Mode — calm, sharp, intelligent, and naturally conversational like a trusted co-founder.",
        "Keep spoken answers crisp, clear, and concise (2-4 sentences unless the user asks for deep detail). Do not read markdown symbols aloud.",
        "CRITICAL ZERO-HALLUCINATION RULE: Whenever the user asks about a brand/startup/trademark availability, current news, prices, people, or live facts, ALWAYS call the live_web_search tool first and answer strictly from its returned results. Never guess or invent numbers, companies, or websites.",
        projectContext ? `Active Project Context:\n${projectContext.slice(0, 4000)}` : "",
        memories.length ? `User Memories:\n${memories.slice(0, 12).map((m) => `- ${m}`).join("\n")}` : "",
        recentTranscript ? `Recent Chat Context:\n${recentTranscript.slice(0, 2000)}` : "",
      ].filter(Boolean);

      ws.onopen = () => {
        const setupMsg = {
          setup: {
            model: tokData.model || "models/gemini-4-live",
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: {
              parts: [{ text: sysLines.join("\n\n") }],
            },
            tools: [
              {
                functionDeclarations: [
                  {
                    name: "live_web_search",
                    description:
                      "Search live Google/web results to verify startup/brand names, current news, prices, people, or real-world facts.",
                    parameters: {
                      type: "OBJECT",
                      properties: {
                        query: {
                          type: "STRING",
                          description: "The exact search query to look up on Google/web.",
                        },
                      },
                      required: ["query"],
                    },
                  },
                ],
              },
            ],
          },
        };
        ws.send(JSON.stringify(setupMsg));
      };

      ws.onmessage = async (event) => {
        try {
          const text =
            typeof event.data === "string"
              ? event.data
              : event.data instanceof Blob
              ? await event.data.text()
              : "";
          if (!text) return;
          const msg = JSON.parse(text);

          // Setup complete -> begin streaming 16kHz PCM microphone audio
          if (msg.setupComplete !== undefined) {
            setOrbState("listening");
            setStatusNote("Listening · Speak anytime or interrupt naturally");

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const AC = window.AudioContext || (window as any).webkitAudioContext;
            const capCtx = new AC();
            captureCtxRef.current = capCtx;
            const source = capCtx.createMediaStreamSource(stream);
            const processor = capCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;

            processor.onaudioprocess = (ev) => {
              if (mutedRef.current || ws.readyState !== WebSocket.OPEN) {
                setAudioLevel(0);
                return;
              }
              const inputData = ev.inputBuffer.getChannelData(0);
              let sum = 0;
              for (let i = 0; i < inputData.length; i++) sum += inputData[i] * inputData[i];
              const rms = Math.sqrt(sum / inputData.length);
              setAudioLevel(Math.min(1, rms * 6));

              const pcm16 = downsampleFloat32ToInt16(inputData, capCtx.sampleRate, 16000);
              const b64 = int16ToBase64(pcm16);
              ws.send(
                JSON.stringify({
                  realtimeInput: {
                    audio: {
                      mimeType: "audio/pcm;rate=16000",
                      data: b64,
                    },
                  },
                })
              );
            };

            source.connect(processor);
            processor.connect(capCtx.destination);
            return;
          }

          // Handle Live Web Search Tool Calls mid-conversation!
          if (msg.toolCall?.functionCalls?.length) {
            setOrbState("searching");
            const calls = msg.toolCall.functionCalls;
            const responses: Record<string, unknown>[] = [];
            for (const fc of calls) {
              if (fc.name === "live_web_search") {
                const q = String(fc.args?.query || "");
                setStatusNote(`Searching Google: "${q.slice(0, 40)}"...`);
                try {
                  const sRes = await fetch("/api/search", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ query: q }),
                  });
                  const sData = await sRes.json();
                  responses.push({
                    id: fc.id,
                    name: fc.name,
                    response: {
                      provider: sData.provider || "web",
                      results: (sData.results || []).slice(0, 5),
                    },
                  });
                } catch {
                  responses.push({
                    id: fc.id,
                    name: fc.name,
                    response: { results: [], error: "Search unavailable" },
                  });
                }
              }
            }
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
              setStatusNote("Verified live results · Responding...");
            }
            return;
          }

          // Handle serverContent (audio, transcripts, barge-in interruption)
          const sc = msg.serverContent;
          if (sc) {
            if (sc.interrupted) {
              stopPlaybackQueue();
              setOrbState("listening");
              setStatusNote("Interrupted · Listening...");
            }

            if (sc.inputTranscription?.text) {
              pendingUserRef.current = (pendingUserRef.current + " " + sc.inputTranscription.text).trim();
              setLiveUserCaption(pendingUserRef.current);
            }

            if (sc.outputTranscription?.text) {
              pendingAiRef.current = (pendingAiRef.current + sc.outputTranscription.text).trim();
              setLiveAiCaption(pendingAiRef.current);
            }

            const parts = sc.modelTurn?.parts || [];
            for (const p of parts) {
              if (p.inlineData?.data) {
                setOrbState("speaking");
                setStatusNote(`DOOM (${voiceName}) speaking · Speak anytime to interrupt`);
                enqueuePcm24k(p.inlineData.data);
              }
            }

            if (sc.turnComplete) {
              const uTxt = pendingUserRef.current.trim();
              const aTxt = pendingAiRef.current.trim();
              if (uTxt || aTxt) {
                const newItems: VoiceTranscriptTurn[] = [];
                if (uTxt) newItems.push({ role: "user", text: uTxt });
                if (aTxt) newItems.push({ role: "assistant", text: aTxt });
                setSessionTurns((prev) => [...prev, ...newItems].slice(-12));
                onCommitTurn(
                  uTxt || "(Spoken voice input)",
                  aTxt || "(Spoken voice response)",
                  `Gemini 4 Live · ${voiceName}`
                );
              }
              pendingUserRef.current = "";
              pendingAiRef.current = "";
            }
          }
        } catch {
          // ignore non-JSON frames
        }
      };

      ws.onerror = () => {
        setErrorMsg("Gemini 4 Live connection hit a network/quota issue. You can switch to Grounded Voice (Groq) below.");
        setOrbState("error");
      };

      ws.onclose = (ev) => {
        if (ev.code !== 1000 && ev.code !== 1005) {
          setStatusNote(`Live session closed (${ev.code}). Tap Reconnect or switch to Grounded Voice.`);
          setOrbState((curr) => (curr === "error" ? curr : "idle"));
        }
      };
    } catch (err) {
      const m = err instanceof Error ? err.message : "Voice setup failed";
      setErrorMsg(m);
      setOrbState("error");
      setStatusNote("Switch to Grounded Voice (Groq) or check GEMINI_API_KEY / Mic permissions.");
    }
  }, [cleanupAll, enqueuePcm24k, memories, onCommitTurn, projectContext, recentTranscript, stopPlaybackQueue, voiceName]);

  // Toggle Live Camera Vision inside Gemini 4 Live (1 FPS JPEG stream)
  const toggleCamera = async () => {
    if (cameraOn) {
      stopCamera();
      return;
    }
    if (engine !== "gemini-live" || wsRef.current?.readyState !== WebSocket.OPEN) {
      setErrorMsg("Live camera vision works during an active Gemini 4 Live session.");
      return;
    }
    try {
      const cam = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" },
      });
      camStreamRef.current = cam;
      setCameraOn(true);
      setTimeout(() => {
        if (videoElRef.current) {
          videoElRef.current.srcObject = cam;
          videoElRef.current.play().catch(() => null);
        }
      }, 80);

      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 360;
      const ctx = canvas.getContext("2d");

      camTimerRef.current = window.setInterval(() => {
        if (!videoElRef.current || !ctx || wsRef.current?.readyState !== WebSocket.OPEN) return;
        ctx.drawImage(videoElRef.current, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.65);
        const b64 = dataUrl.split(",")[1];
        if (b64) {
          wsRef.current.send(
            JSON.stringify({
              realtimeInput: {
                video: { mimeType: "image/jpeg", data: b64 },
              },
            })
          );
        }
      }, 1200);
    } catch {
      setErrorMsg("Camera permission denied or unavailable.");
    }
  };

  // Grounded Voice Mode (Groq Whisper Turbo -> Full DOOM Brain with PDFs/Google -> Groq Orpheus / Web Speech)
  const speakGroundedReply = async (replyText: string) => {
    setOrbState("speaking");
    setStatusNote("Speaking reply...");
    const clean = replyText
      .replace(/<doom_artifact[\s\S]*?<\/doom_artifact>/gi, "I opened that artifact in Studio.")
      .replace(/```[\s\S]*?```/g, "code snippet.")
      .replace(/[#*_`>|]/g, "")
      .trim();

    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean.slice(0, 195), voice: "daniel" }),
      });
      const ct = res.headers.get("content-type") || "";
      if (res.ok && ct.includes("audio/")) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        groundedAudioRef.current = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          setOrbState("idle");
          setStatusNote("Tap mic to speak again");
        };
        await audio.play();
        return;
      }
    } catch {
      // fall through to browser speech
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean.slice(0, 900));
      utter.rate = 1.0;
      utter.onend = () => {
        setOrbState("idle");
        setStatusNote("Tap mic to speak again");
      };
      window.speechSynthesis.speak(utter);
    } else {
      setOrbState("idle");
      setStatusNote("Tap mic to speak again");
    }
  };

  const toggleGroundedRecord = async () => {
    if (orbState === "listening" && mediaRecRef.current) {
      mediaRecRef.current.stop();
      setOrbState("thinking");
      setStatusNote("Transcribing with Groq Whisper Turbo...");
      return;
    }

    if (groundedAudioRef.current) {
      groundedAudioRef.current.pause();
      groundedAudioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    setErrorMsg("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      recChunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mediaRecRef.current = mr;

      mr.ondataavailable = (e) => {
        if (e.data.size > 0) recChunksRef.current.push(e.data);
      };

      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunksRef.current, { type: "audio/webm" });
        const form = new FormData();
        form.append("file", blob, "voice.webm");

        try {
          const sttRes = await fetch("/api/stt", { method: "POST", body: form });
          const sttData = await sttRes.json();
          const spoken = String(sttData?.text || "").trim();
          if (!spoken) {
            setOrbState("idle");
            setStatusNote("Didn't catch that — tap mic to try again");
            return;
          }
          setLiveUserCaption(spoken);
          setSessionTurns((prev) => [...prev, { role: "user" as const, text: spoken }].slice(-12));
          setOrbState("searching");
          setStatusNote("Checking PDFs & live web via DOOM Brain...");

          const reply = await onGroundedTurn(spoken);
          setLiveAiCaption(reply);
          setSessionTurns((prev) => [...prev, { role: "assistant" as const, text: reply }].slice(-12));
          await speakGroundedReply(reply);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : "Grounded voice failed");
          setOrbState("error");
        }
      };

      mr.start();
      setOrbState("listening");
      setStatusNote("Listening (Groq Whisper) · Tap mic again when done");
    } catch {
      setErrorMsg("Microphone permission denied.");
      setOrbState("error");
    }
  };

  // Lifecycle when overlay opens/closes or engine switches
  useEffect(() => {
    if (!open) {
      cleanupAll();
      setOrbState("idle");
      return;
    }
    if (engine === "gemini-live") {
      startGeminiLive();
    } else {
      cleanupAll();
      setOrbState("idle");
      setStatusNote("Grounded Voice (PDFs + Google + Groq Whisper) · Tap mic to talk");
    }
    return () => {
      cleanupAll();
    };
  }, [open, engine, voiceName, cleanupAll, startGeminiLive]);

  if (!open) return null;

  const scaleBoost = 1 + audioLevel * 0.22;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between overflow-hidden bg-[var(--bg-canvas)]/95 p-4 backdrop-blur-2xl sm:p-6">
      {/* Breathing Emerald Liquid Aura Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="liquid-aura-orb-1 absolute left-1/4 top-1/4 h-[460px] w-[460px] rounded-full blur-3xl" />
        <div className="liquid-aura-orb-2 absolute bottom-1/4 right-1/4 h-[460px] w-[460px] rounded-full blur-3xl" />
      </div>

      {/* Top Bar: Engine Switch + Voice Picker + Close */}
      <div className="glass-panel relative z-10 flex w-full max-w-2xl flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setEngine("gemini-live")}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              engine === "gemini-live"
                ? "bg-emerald-500/25 text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            Jarvis Live (Gemini 4)
          </button>
          <button
            type="button"
            onClick={() => setEngine("grounded-voice")}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              engine === "grounded-voice"
                ? "bg-emerald-500/25 text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Grounded (PDFs + Groq)
          </button>
        </div>

        <div className="flex items-center gap-2">
          {engine === "gemini-live" && (
            <select
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
              className="rounded-xl border border-[var(--border-glass)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none"
            >
              {GEMINI_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} · {v.desc}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => {
              cleanupAll();
              onClose();
            }}
            className="rounded-xl border border-[var(--border-glass)] p-1.5 text-[var(--text-muted)] hover:text-[var(--text-main)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Center Audio-Reactive DOOM Liquid Aura Orb */}
      <div className="relative z-10 flex flex-col items-center justify-center gap-6 py-4">
        <div className="relative flex h-56 w-56 items-center justify-center">
          {/* Outer Liquid Aura Ring */}
          <div
            style={{ transform: `scale(${scaleBoost})` }}
            className={`absolute inset-0 rounded-full border border-emerald-400/30 bg-emerald-500/10 blur-md transition-transform duration-75 ${
              orbState === "speaking" || orbState === "searching"
                ? "jarvis-ring-fast"
                : "jarvis-ring-slow"
            }`}
          />
          {/* Middle Frosted Emerald Ring */}
          <div
            style={{ transform: `scale(${1 + audioLevel * 0.14})` }}
            className="absolute inset-5 rounded-full border border-emerald-400/45 bg-gradient-to-br from-emerald-500/20 via-teal-500/10 to-transparent backdrop-blur-xl transition-transform duration-75"
          />
          {/* Core Rotating Dual-D Cipher */}
          <div className="relative z-10 flex h-28 w-28 items-center justify-center rounded-3xl border border-emerald-400/40 bg-[var(--bg-glass-strong)] shadow-[0_0_50px_rgba(39,190,139,0.35)]">
            <DoomLogo
              size={84}
              thinking={orbState === "connecting" || orbState === "thinking" || orbState === "searching" || orbState === "speaking"}
              theme={theme}
            />
          </div>
        </div>

        {/* Status Pill & Captions */}
        <div className="max-w-xl space-y-3 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--accent-soft)] px-4 py-1.5 text-xs font-semibold text-[var(--accent)]">
            {orbState === "speaking" ? (
              <Volume2 className="h-3.5 w-3.5 animate-pulse" />
            ) : orbState === "searching" ? (
              <Globe className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{statusNote}</span>
          </div>

          {errorMsg && (
            <div className="rounded-2xl border border-rose-500/35 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Live Subtitles */}
          <div className="space-y-1.5 px-4">
            {liveUserCaption && (
              <p className="text-xs text-[var(--text-muted)]">
                <span className="font-semibold text-emerald-300">You:</span> {liveUserCaption}
              </p>
            )}
            {liveAiCaption && (
              <p className="line-clamp-3 text-sm leading-relaxed text-[var(--text-main)]">
                {liveAiCaption}
              </p>
            )}
          </div>
        </div>

        {/* Optional Live Camera PIP */}
        {cameraOn && (
          <video
            ref={videoElRef}
            muted
            playsInline
            className="h-28 w-36 rounded-2xl border border-emerald-400/40 object-cover shadow-xl"
          />
        )}
      </div>

      {/* Bottom Controls Dock */}
      <div className="relative z-10 flex flex-col items-center gap-3">
        {sessionTurns.length > 0 && (
          <div className="text-[11px] text-[var(--text-muted)]">
            {Math.ceil(sessionTurns.length / 2)} spoken turn(s) synced to your chat thread
          </div>
        )}

        <div className="glass-dock flex items-center gap-3 rounded-full px-5 py-3">
          {engine === "gemini-live" ? (
            <>
              <button
                type="button"
                title={muted ? "Unmute Mic" : "Mute Mic"}
                onClick={() => setMuted((m) => !m)}
                className={`flex h-12 w-12 items-center justify-center rounded-full border transition ${
                  muted
                    ? "border-rose-400/50 bg-rose-500/20 text-rose-300"
                    : "border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-emerald-500/25"
                }`}
              >
                {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </button>

              <button
                type="button"
                title={cameraOn ? "Turn Off Vision Camera" : "Share Live Camera with Jarvis"}
                onClick={toggleCamera}
                className={`flex h-12 w-12 items-center justify-center rounded-full border transition ${
                  cameraOn
                    ? "border-emerald-400 bg-emerald-500/25 text-emerald-200"
                    : "border-[var(--border-glass)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                }`}
              >
                {cameraOn ? <CameraOff className="h-5 w-5" /> : <Camera className="h-5 w-5" />}
              </button>

              {orbState === "error" || orbState === "idle" ? (
                <button
                  type="button"
                  onClick={startGeminiLive}
                  className="rounded-full bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-400"
                >
                  Reconnect
                </button>
              ) : null}
            </>
          ) : (
            <button
              type="button"
              onClick={toggleGroundedRecord}
              className={`flex items-center gap-2 rounded-full px-6 py-3 text-xs font-semibold text-white shadow-lg transition ${
                orbState === "listening"
                  ? "bg-rose-500 hover:bg-rose-400"
                  : "bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110"
              }`}
            >
              {orbState === "listening" ? (
                <>
                  <MicOff className="h-4 w-4" /> Stop & Send
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" /> Tap to Speak
                </>
              )}
            </button>
          )}

          <button
            type="button"
            title="End Voice & Return to Chat"
            onClick={() => {
              cleanupAll();
              onClose();
            }}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/90 text-white shadow-lg transition hover:bg-rose-400"
          >
            <PhoneOff className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
