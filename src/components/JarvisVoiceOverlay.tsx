"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  Globe,
  Headphones,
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

// Off-thread AudioWorklet processor (32ms @ 16kHz = 512 samples) -> zero main-thread stutter!
const PCM_WORKLET_SOURCE = `
class DoomPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._ratio = sampleRate / 16000;
    this._phase = 0;
    this._outBuf = new Int16Array(512);
    this._outPos = 0;
    this._energySum = 0;
    this._energyCount = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) return true;
    const ch = input[0];
    const len = ch.length;

    while (this._phase < len) {
      const idx = Math.floor(this._phase);
      const next = Math.min(idx + 1, len - 1);
      const frac = this._phase - idx;
      const sample = ch[idx] * (1 - frac) + ch[next] * frac;
      const clamped = sample < -1 ? -1 : sample > 1 ? 1 : sample;

      this._outBuf[this._outPos++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
      this._energySum += clamped * clamped;
      this._energyCount++;

      if (this._outPos >= this._outBuf.length) {
        const rms = Math.sqrt(this._energySum / Math.max(1, this._energyCount));
        const packet = this._outBuf;
        this._outBuf = new Int16Array(512);
        this._outPos = 0;
        this._energySum = 0;
        this._energyCount = 0;
        this.port.postMessage({ pcm: packet.buffer, rms }, [packet.buffer]);
      }
      this._phase += this._ratio;
    }
    this._phase -= len;
    return true;
  }
}
registerProcessor("doom-pcm-capture", DoomPcmCaptureProcessor);
`;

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

function arrayBufferToBase64(buf: ArrayBufferLike): string {
  const bytes = new Uint8Array(buf);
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
  const [echoGuard, setEchoGuard] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [statusNote, setStatusNote] = useState("Ready to connect");
  const [errorMsg, setErrorMsg] = useState("");
  const [liveUserCaption, setLiveUserCaption] = useState("");
  const [liveAiCaption, setLiveAiCaption] = useState("");
  const [sessionTurns, setSessionTurns] = useState<VoiceTranscriptTurn[]>([]);

  // CRITICAL FIX: Keep dynamic props in a ref so committing turns NEVER tears down the live WebSocket!
  const propsRef = useRef({
    memories,
    projectContext,
    recentTranscript,
    onCommitTurn,
    onGroundedTurn,
  });
  propsRef.current = {
    memories,
    projectContext,
    recentTranscript,
    onCommitTurn,
    onGroundedTurn,
  };

  // DOM refs for 60fps audio-reactive ring animation (ZERO React re-renders during mic capture!)
  const outerRingRef = useRef<HTMLDivElement | null>(null);
  const midRingRef = useRef<HTMLDivElement | null>(null);
  const audioLevelRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  // Real-time WebSocket & Audio refs
  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const fallbackProcRef = useRef<ScriptProcessorNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);
  const playCtxRef = useRef<AudioContext | null>(null);
  const playGainRef = useRef<GainNode | null>(null);
  const nextPlayTimeRef = useRef(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const mutedRef = useRef(false);
  const lastLevelTsRef = useRef(0);
  const echoGuardRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const pendingUserRef = useRef("");
  const pendingAiRef = useRef("");
  const sessionIdRef = useRef(0);
  const startLiveRef = useRef<(useFallbackModel?: boolean) => Promise<void>>(async () => {});

  // Camera refs
  const camStreamRef = useRef<MediaStream | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const camTimerRef = useRef<number | null>(null);

  // Grounded voice + Auto-VAD refs
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const groundedAudioRef = useRef<HTMLAudioElement | null>(null);
  const vadCtxRef = useRef<AudioContext | null>(null);
  const vadTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    echoGuardRef.current = echoGuard;
  }, [echoGuard]);

  // Smooth 60fps DOM animation loop for the audio-reactive Emerald Orb
  useEffect(() => {
    if (!open) return;
    let smoothed = 0;
    const tick = () => {
      const target = audioLevelRef.current;
      smoothed += (target - smoothed) * 0.24;
      audioLevelRef.current *= 0.88;
      if (outerRingRef.current) {
        outerRingRef.current.style.transform = `scale(${(1 + smoothed * 0.24).toFixed(3)})`;
      }
      if (midRingRef.current) {
        midRingRef.current.style.transform = `scale(${(1 + smoothed * 0.14).toFixed(3)})`;
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [open]);

  const stopPlaybackQueue = useCallback(() => {
    const ctx = playCtxRef.current;
    const gain = playGainRef.current;
    // Quick 4ms fade-out to eliminate pops/clicks on interruption
    if (ctx && gain) {
      try {
        gain.gain.cancelScheduledValues(ctx.currentTime);
        gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.004);
      } catch {
        // ignore
      }
    }
    const sourcesToStop = [...activeSourcesRef.current];
    activeSourcesRef.current = [];
    for (const src of sourcesToStop) {
      try {
        src.stop(ctx ? ctx.currentTime + 0.005 : 0);
      } catch {
        // already stopped
      }
    }
    isSpeakingRef.current = false;
    if (ctx) {
      nextPlayTimeRef.current = ctx.currentTime;
      if (gain) {
        gain.gain.setValueAtTime(1, ctx.currentTime + 0.01);
      }
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (camTimerRef.current !== null) {
      window.clearInterval(camTimerRef.current);
      camTimerRef.current = null;
    }
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
    setCameraOn(false);
  }, []);

  const stopVadMonitor = useCallback(() => {
    if (vadTimerRef.current !== null) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    try {
      vadCtxRef.current?.close();
    } catch {
      // ignore
    }
    vadCtxRef.current = null;
  }, []);

  const cleanupAll = useCallback(() => {
    sessionIdRef.current += 1;
    stopPlaybackQueue();
    stopCamera();
    stopVadMonitor();

    try {
      wsRef.current?.close(1000, "closed");
    } catch {
      // ignore
    }
    wsRef.current = null;

    try {
      workletNodeRef.current?.disconnect();
    } catch {
      // ignore
    }
    workletNodeRef.current = null;

    try {
      fallbackProcRef.current?.disconnect();
    } catch {
      // ignore
    }
    fallbackProcRef.current = null;

    if (workletUrlRef.current) {
      URL.revokeObjectURL(workletUrlRef.current);
      workletUrlRef.current = null;
    }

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
    playGainRef.current = null;

    try {
      if (mediaRecRef.current && mediaRecRef.current.state !== "inactive") {
        mediaRecRef.current.stop();
      }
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
    audioLevelRef.current = 0;
  }, [stopCamera, stopPlaybackQueue, stopVadMonitor]);

  // Smooth, glitch-free 24kHz PCM playback queue (native device AudioContext + 65ms jitter pre-buffer)
  const enqueuePcm24k = useCallback((b64: string) => {
    if (!playCtxRef.current) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AC(); // Use native hardware rate for zero resampling clicks
      const gain = ctx.createGain();
      gain.gain.value = 1;
      gain.connect(ctx.destination);
      playCtxRef.current = ctx;
      playGainRef.current = gain;
      nextPlayTimeRef.current = ctx.currentTime;
    }
    const ctx = playCtxRef.current;
    const gain = playGainRef.current;
    if (!ctx || !gain) return;
    if (ctx.state === "suspended") ctx.resume().catch(() => null);

    const floats = base64ToFloat32Pcm24k(b64);
    if (!floats.length) return;

    // Tiny 3ms edge smoothing only on first chunk of a new burst to prevent clicks
    const isFreshBurst = activeSourcesRef.current.length === 0 || nextPlayTimeRef.current < ctx.currentTime;
    if (isFreshBurst) {
      const rampSamples = Math.min(72, floats.length);
      for (let i = 0; i < rampSamples; i++) {
        floats[i] *= i / rampSamples;
      }
    }

    const audioBuffer = ctx.createBuffer(1, floats.length, 24000);
    audioBuffer.getChannelData(0).set(floats);

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(gain);

    // 65ms initial jitter buffer when starting from silence; seamless continuous scheduling afterwards
    const startAt = isFreshBurst
      ? ctx.currentTime + 0.065
      : Math.max(ctx.currentTime + 0.008, nextPlayTimeRef.current);

    src.start(startAt);
    nextPlayTimeRef.current = startAt + audioBuffer.duration;
    isSpeakingRef.current = true;
    activeSourcesRef.current.push(src);

    // Subtle visual ripple while DOOM speaks
    audioLevelRef.current = Math.max(audioLevelRef.current, 0.45);

    src.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== src);
      if (activeSourcesRef.current.length === 0) {
        isSpeakingRef.current = false;
        setOrbState((curr) => (curr === "speaking" ? "listening" : curr));
      }
    };
  }, []);

  // Connect microphone using off-thread AudioWorklet (32ms chunks) with silent-gain fallback
  const attachMicCapture = useCallback(
    async (stream: MediaStream, ws: WebSocket, currentSessionId: number) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      const capCtx = new AC();
      if (capCtx.state === "suspended") await capCtx.resume().catch(() => null);
      captureCtxRef.current = capCtx;

      const source = capCtx.createMediaStreamSource(stream);
      const silentSink = capCtx.createGain();
      silentSink.gain.value = 0; // CRITICAL: never route mic audio to speakers!
      silentSink.connect(capCtx.destination);

      const sendChunk = (pcmBuf: ArrayBufferLike, rms: number) => {
        if (sessionIdRef.current !== currentSessionId) return;
        if (ws.readyState !== WebSocket.OPEN) return;
        if (mutedRef.current) {
          audioLevelRef.current = 0;
          return;
        }
        // Optional Echo Guard: pause mic transmission while DOOM is actively speaking on speakers
        if (echoGuardRef.current && isSpeakingRef.current) {
          return;
        }

        audioLevelRef.current = Math.min(1, rms * 6.5);
        ws.send(
          JSON.stringify({
            realtimeInput: {
              audio: {
                mimeType: "audio/pcm;rate=16000",
                data: arrayBufferToBase64(pcmBuf),
              },
            },
          })
        );
      };

      // Prefer off-thread AudioWorkletNode (zero main-thread audio stutter)
      if (capCtx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
        try {
          const blob = new Blob([PCM_WORKLET_SOURCE], { type: "application/javascript" });
          const blobUrl = URL.createObjectURL(blob);
          workletUrlRef.current = blobUrl;
          await capCtx.audioWorklet.addModule(blobUrl);

          if (sessionIdRef.current !== currentSessionId) return;
          const worklet = new AudioWorkletNode(capCtx, "doom-pcm-capture");
          workletNodeRef.current = worklet;
          worklet.port.onmessage = (ev: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
            if (ev.data?.pcm) sendChunk(ev.data.pcm, ev.data.rms || 0);
          };

          source.connect(worklet);
          worklet.connect(silentSink);
          return;
        } catch {
          // Fall through cleanly to small-buffer ScriptProcessorNode
        }
      }

      // Fallback: compact 1024-sample ScriptProcessor routed to zero-gain sink
      const proc = capCtx.createScriptProcessor(1024, 1, 1);
      fallbackProcRef.current = proc;
      proc.onaudioprocess = (ev) => {
        const inputData = ev.inputBuffer.getChannelData(0);
        let sum = 0;
        for (let i = 0; i < inputData.length; i++) sum += inputData[i] * inputData[i];
        const rms = Math.sqrt(sum / Math.max(1, inputData.length));
        const pcm16 = downsampleFloat32ToInt16(inputData, capCtx.sampleRate, 16000);
        sendChunk(pcm16.buffer, rms);
      };
      source.connect(proc);
      proc.connect(silentSink);
    },
    []
  );

  // Start Gemini 4 Live Real-Time Session (stable across all turns!)
  const startGeminiLive = useCallback(
    async (useFallbackModel = false) => {
      cleanupAll();
      const mySessionId = sessionIdRef.current;

      setErrorMsg("");
      setOrbState("connecting");
      setStatusNote(useFallbackModel ? "Connecting to Gemini 3.8 Live..." : "Starting Jarvis Live...");
      pendingUserRef.current = "";
      pendingAiRef.current = "";

      try {
        // 1. Mint ephemeral token + open mic in parallel for faster connection!
        const [tokRes, stream] = await Promise.all([
          fetch("/api/live-token", { method: "POST" }),
          navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              channelCount: 1,
            },
          }),
        ]);

        if (sessionIdRef.current !== mySessionId) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const tokData = await tokRes.json();
        if (!tokRes.ok || !tokData?.wsUrl) {
          stream.getTracks().forEach((t) => t.stop());
          throw new Error(tokData?.error || "Could not mint Live API token");
        }

        micStreamRef.current = stream;

        // Pre-warm playback AudioContext inside user-initiated flow
        if (!playCtxRef.current) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const AC = window.AudioContext || (window as any).webkitAudioContext;
          const pCtx = new AC();
          const gain = pCtx.createGain();
          gain.gain.value = 1;
          gain.connect(pCtx.destination);
          playCtxRef.current = pCtx;
          playGainRef.current = gain;
          nextPlayTimeRef.current = pCtx.currentTime;
        }

        const activeModel = useFallbackModel
          ? tokData.fallbackModel || "models/gemini-3.8-live"
          : tokData.model || "models/gemini-4-live";

        setStatusNote("Linking live voice channel...");
        const ws = new WebSocket(tokData.wsUrl);
        wsRef.current = ws;

        const { memories: curMemories, projectContext: curProj, recentTranscript: curRecent } =
          propsRef.current;

        const sysLines = [
          "You are DOOM in real-time Jarvis Voice Mode — calm, sharp, natural, and conversational.",
          "Keep spoken answers crisp and direct (2-4 sentences unless asked for detail). Never speak markdown symbols.",
          "ZERO-HALLUCINATION RULE: Whenever asked about startup/brand availability, current news, prices, people, or live facts, call live_web_search first and answer strictly from those results.",
          curProj ? `Active Project Context:\n${curProj.slice(0, 3500)}` : "",
          curMemories.length
            ? `User Memories:\n${curMemories.slice(0, 10).map((m) => `- ${m}`).join("\n")}`
            : "",
          curRecent ? `Recent Chat Context:\n${curRecent.slice(0, 1800)}` : "",
        ].filter(Boolean);

        let setupCompleted = false;

        ws.onopen = () => {
          if (sessionIdRef.current !== mySessionId) return;
          const setupMsg = {
            setup: {
              model: activeModel,
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName },
                  },
                },
              },
              realtimeInputConfig: {
                automaticActivityDetection: {
                  startOfSpeechSensitivity: "START_SENSITIVITY_HIGH",
                  endOfSpeechSensitivity: "END_SENSITIVITY_HIGH",
                  prefixPaddingMs: 120,
                  silenceDurationMs: 550,
                },
                activityHandling: "START_OF_ACTIVITY_INTERRUPTS",
              },
              contextWindowCompression: {
                slidingWindow: {},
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
          if (sessionIdRef.current !== mySessionId) return;
          try {
            const text =
              typeof event.data === "string"
                ? event.data
                : event.data instanceof Blob
                ? await event.data.text()
                : "";
            if (!text) return;
            const msg = JSON.parse(text);

            // 1. Setup complete -> attach low-latency AudioWorklet mic stream
            if (msg.setupComplete !== undefined) {
              setupCompleted = true;
              setOrbState("listening");
              setStatusNote("Listening · Speak naturally");
              await attachMicCapture(stream, ws, mySessionId);
              return;
            }

            // 2. Live Web Search Tool Call mid-speech
            if (msg.toolCall?.functionCalls?.length) {
              setOrbState("searching");
              const calls = msg.toolCall.functionCalls;
              const responses: Record<string, unknown>[] = [];
              for (const fc of calls) {
                if (fc.name === "live_web_search") {
                  const q = String(fc.args?.query || "");
                  setStatusNote(`Checking Google: "${q.slice(0, 38)}"...`);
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

            // 3. Server audio & live captions
            const sc = msg.serverContent;
            if (sc) {
              if (sc.interrupted) {
                stopPlaybackQueue();
                setOrbState("listening");
                setStatusNote("Listening...");
              }

              if (sc.inputTranscription?.text) {
                pendingUserRef.current = (pendingUserRef.current + " " + sc.inputTranscription.text)
                  .replace(/\s+/g, " ")
                  .trim();
                setLiveUserCaption(pendingUserRef.current);
              }

              if (sc.outputTranscription?.text) {
                pendingAiRef.current = (pendingAiRef.current + " " + sc.outputTranscription.text)
                  .replace(/\s+/g, " ")
                  .trim();
                setLiveAiCaption(pendingAiRef.current);
              }

              const parts = sc.modelTurn?.parts || [];
              for (const p of parts) {
                if (p.inlineData?.data) {
                  setOrbState("speaking");
                  setStatusNote(
                    echoGuardRef.current
                      ? `DOOM (${voiceName}) speaking · Echo Guard active`
                      : `DOOM (${voiceName}) speaking · Interrupt anytime`
                  );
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
                  // Safe: uses propsRef so this NEVER triggers useEffect teardown!
                  propsRef.current.onCommitTurn(
                    uTxt || "(Spoken voice input)",
                    aTxt || "(Spoken voice response)",
                    `${useFallbackModel ? "Gemini 3.8 Live" : "Gemini 4 Live"} · ${voiceName}`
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
          if (sessionIdRef.current !== mySessionId) return;
          if (!setupCompleted && !useFallbackModel) {
            startLiveRef.current(true);
            return;
          }
          setErrorMsg(
            "Gemini Live hit a connection hiccup. Tap Reconnect or switch to Grounded (PDFs + Groq)."
          );
          setOrbState("error");
        };

        ws.onclose = (ev) => {
          if (sessionIdRef.current !== mySessionId) return;
          if (!setupCompleted && !useFallbackModel && ev.code !== 1000) {
            startLiveRef.current(true);
            return;
          }
          if (ev.code !== 1000 && ev.code !== 1005) {
            setStatusNote(`Session paused (${ev.code}). Tap Reconnect to resume.`);
            setOrbState((curr) => (curr === "error" ? curr : "idle"));
          }
        };
      } catch (err) {
        if (sessionIdRef.current !== mySessionId) return;
        const m = err instanceof Error ? err.message : "Voice setup failed";
        setErrorMsg(m);
        setOrbState("error");
        setStatusNote("Check mic permission or switch to Grounded (PDFs + Groq).");
      }
    },
    [attachMicCapture, cleanupAll, enqueuePcm24k, stopPlaybackQueue, voiceName]
  );
  startLiveRef.current = startGeminiLive;

  // Toggle Live Camera Vision inside Gemini Live
  const toggleCamera = async () => {
    if (cameraOn) {
      stopCamera();
      return;
    }
    if (engine !== "gemini-live" || wsRef.current?.readyState !== WebSocket.OPEN) {
      setErrorMsg("Live camera vision works during an active Jarvis Live session.");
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

  // Grounded Voice Mode (Groq Whisper Turbo with Auto-VAD + Full DOOM Brain + Orpheus / Web Speech)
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
      utter.rate = 1.02;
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
      stopVadMonitor();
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
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;
      recChunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const mr = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 });
      mediaRecRef.current = mr;

      mr.ondataavailable = (e) => {
        if (e.data.size > 0) recChunksRef.current.push(e.data);
      };

      mr.onstop = async () => {
        stopVadMonitor();
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunksRef.current, { type: "audio/webm" });
        if (blob.size < 800) {
          setOrbState("idle");
          setStatusNote("Too quiet — tap mic to try again");
          return;
        }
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

          const reply = await propsRef.current.onGroundedTurn(spoken);
          setLiveAiCaption(reply);
          setSessionTurns((prev) => [...prev, { role: "assistant" as const, text: reply }].slice(-12));
          await speakGroundedReply(reply);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : "Grounded voice failed");
          setOrbState("error");
        }
      };

      // Auto-VAD silence detector (auto-sends ~1.1s after user stops talking)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      const vCtx = new AC();
      vadCtxRef.current = vCtx;
      const src = vCtx.createMediaStreamSource(stream);
      const analyser = vCtx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      let heardSpeech = false;
      let silenceStart = 0;

      vadTimerRef.current = window.setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        audioLevelRef.current = Math.min(1, rms * 6.5);

        if (rms > 0.022) {
          heardSpeech = true;
          silenceStart = 0;
        } else if (heardSpeech) {
          if (silenceStart === 0) silenceStart = Date.now();
          else if (Date.now() - silenceStart > 1100) {
            if (mediaRecRef.current && mediaRecRef.current.state === "recording") {
              stopVadMonitor();
              mediaRecRef.current.stop();
              setOrbState("thinking");
              setStatusNote("Transcribing with Groq Whisper Turbo...");
            }
          }
        }
      }, 90);

      mr.start(250);
      setOrbState("listening");
      setStatusNote("Listening · Auto-sends when you pause (or tap Stop)");
    } catch {
      setErrorMsg("Microphone permission denied.");
      setOrbState("error");
    }
  };

  // Lifecycle ONLY depends on open, engine, and voiceName — NEVER restarts when turns commit!
  useEffect(() => {
    if (!open) {
      cleanupAll();
      setOrbState("idle");
      return;
    }
    if (engine === "gemini-live") {
      startGeminiLive(false);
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

      {/* Center Audio-Reactive DOOM Liquid Aura Orb (60fps DOM-driven, zero re-render jank) */}
      <div className="relative z-10 flex flex-col items-center justify-center gap-6 py-4">
        <div className="relative flex h-56 w-56 items-center justify-center">
          <div
            ref={outerRingRef}
            className={`absolute inset-0 rounded-full border border-emerald-400/30 bg-emerald-500/10 blur-md will-change-transform ${
              orbState === "speaking" || orbState === "searching"
                ? "jarvis-ring-fast"
                : "jarvis-ring-slow"
            }`}
          />
          <div
            ref={midRingRef}
            className="absolute inset-5 rounded-full border border-emerald-400/45 bg-gradient-to-br from-emerald-500/20 via-teal-500/10 to-transparent backdrop-blur-xl will-change-transform"
          />
          <div className="relative z-10 flex h-28 w-28 items-center justify-center rounded-3xl border border-emerald-400/40 bg-[var(--bg-glass-strong)] shadow-[0_0_50px_rgba(39,190,139,0.35)]">
            <DoomLogo
              size={84}
              thinking={
                orbState === "connecting" ||
                orbState === "thinking" ||
                orbState === "searching" ||
                orbState === "speaking"
              }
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
                title={
                  echoGuard
                    ? "Echo Guard ON (prevents speaker feedback)"
                    : "Turn ON Echo Guard if using laptop speakers without headphones"
                }
                onClick={() => setEchoGuard((v) => !v)}
                className={`flex h-12 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${
                  echoGuard
                    ? "border-emerald-400 bg-emerald-500/25 text-emerald-200"
                    : "border-[var(--border-glass)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                }`}
              >
                <Headphones className="h-4 w-4" />
                <span className="hidden sm:inline">{echoGuard ? "Echo Guard" : "Speakers"}</span>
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
                  onClick={() => startGeminiLive(false)}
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
                  <MicOff className="h-4 w-4" /> Send Now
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
