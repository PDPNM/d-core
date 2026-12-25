"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Shield, Volume2, X } from "lucide-react";
import { BRAND } from "@/lib/brand";
import type { CoreAccent, ThemeMode } from "@/lib/types";
import DoomLogo from "./DoomLogo";

interface JarvisVoiceOverlayProps {
  open: boolean;
  theme: ThemeMode;
  accent: CoreAccent;
  memories: string[];
  projectContext: string;
  recentTranscript: string;
  onClose: () => void;
  onCommitTurn: (userText: string, assistantText: string, engineLabel: string) => void;
  onGroundedTurn: (spokenText: string) => Promise<string>;
  getAuthHeaders: () => Promise<Record<string, string>>;
}

type VoiceMode = "live" | "grounded";
type OrbPhase = "idle" | "connecting" | "listening" | "thinking" | "speaking";

const LIVE_VOICES = ["Charon", "Fenrir", "Puck", "Kore", "Aoede"] as const;
const ORPHEUS_VOICES = ["daniel", "troy", "austin", "diana", "autumn"] as const;

function pcm16ToBase64(int16: Int16Array): string {
  const bytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk);
    binary += String.fromCharCode(...Array.from(slice));
  }
  return btoa(binary);
}

function base64ToPcm16(b64: string): Int16Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

export default function JarvisVoiceOverlay({
  open,
  theme,
  accent,
  memories,
  projectContext,
  recentTranscript,
  onClose,
  onCommitTurn,
  onGroundedTurn,
  getAuthHeaders,
}: JarvisVoiceOverlayProps) {
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("live");
  const [phase, setPhase] = useState<OrbPhase>("idle");
  const [voiceName, setVoiceName] = useState<string>("Charon");
  const [orpheusVoice, setOrpheusVoice] = useState<string>("daniel");
  const [echoGuard, setEchoGuard] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(false);
  const [statusText, setStatusText] = useState<string>("Initializing Jarvis Core...");
  const [heardText, setHeardText] = useState<string>("");
  const [replyPreview, setReplyPreview] = useState<string>("");

  // Stable refs prevent WebSocket teardown when parent state updates
  const dynamicPropsRef = useRef({
    memories,
    projectContext,
    recentTranscript,
    onCommitTurn,
    onGroundedTurn,
    getAuthHeaders,
  });
  dynamicPropsRef.current = {
    memories,
    projectContext,
    recentTranscript,
    onCommitTurn,
    onGroundedTurn,
    getAuthHeaders,
  };

  const openRef = useRef(open);
  openRef.current = open;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const echoGuardRef = useRef(echoGuard);
  echoGuardRef.current = echoGuard;
  const phaseRef = useRef<OrbPhase>(phase);
  phaseRef.current = phase;

  const orbRingRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const capCtxRef = useRef<AudioContext | null>(null);
  const playCtxRef = useRef<AudioContext | null>(null);
  const workletUrlRef = useRef<string | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const htmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const sessionIdRef = useRef<number>(0);
  const startLiveRef = useRef<(useFallback?: boolean) => Promise<void>>(async () => {});
  const startGroundedRef = useRef<() => Promise<void>>(async () => {});

  const stopPlayback = useCallback(() => {
    for (const s of activeSourcesRef.current) {
      try {
        s.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current = [];
    if (playCtxRef.current) {
      nextPlayTimeRef.current = playCtxRef.current.currentTime;
    }
    if (htmlAudioRef.current) {
      htmlAudioRef.current.pause();
      htmlAudioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const cleanupAll = useCallback(() => {
    sessionIdRef.current += 1;
    stopPlayback();
    try {
      wsRef.current?.close();
    } catch {
      // ignore
    }
    wsRef.current = null;
    try {
      if (mediaRecRef.current && mediaRecRef.current.state !== "inactive") {
        mediaRecRef.current.stop();
      }
    } catch {
      // ignore
    }
    mediaRecRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (capCtxRef.current) {
      capCtxRef.current.close().catch(() => {});
      capCtxRef.current = null;
    }
    if (workletUrlRef.current) {
      URL.revokeObjectURL(workletUrlRef.current);
      workletUrlRef.current = null;
    }
  }, [stopPlayback]);

  const pulseOrbDom = useCallback((rms: number) => {
    const el = orbRingRef.current;
    if (!el) return;
    const scale = 1 + Math.min(0.28, rms * 2.2);
    el.style.transform = `scale(${scale.toFixed(3)})`;
  }, []);

  const enqueuePcm24k = useCallback((b64: string) => {
    if (typeof window === "undefined") return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!playCtxRef.current) {
      playCtxRef.current = new AC();
      nextPlayTimeRef.current = playCtxRef.current.currentTime;
    }
    const ctx = playCtxRef.current;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});

    const pcm = base64ToPcm16(b64);
    if (pcm.length === 0) return;

    const audioBuf = ctx.createBuffer(1, pcm.length, 24000);
    const ch = audioBuf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) {
      ch[i] = pcm[i] / 32768;
    }

    const now = ctx.currentTime;
    if (nextPlayTimeRef.current < now + 0.015) {
      // 65ms jitter pre-buffer from silence prevents micro-gaps
      nextPlayTimeRef.current = now + 0.065;
    }

    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, nextPlayTimeRef.current);
    gain.gain.linearRampToValueAtTime(1.0, nextPlayTimeRef.current + 0.004);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(nextPlayTimeRef.current);
    nextPlayTimeRef.current += audioBuf.duration;

    activeSourcesRef.current.push(src);
    src.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((x) => x !== src);
      if (activeSourcesRef.current.length === 0 && openRef.current && phaseRef.current === "speaking") {
        setPhase("listening");
        setStatusText("Listening... speak naturally");
      }
    };
  }, []);

  const attachWorkletMic = useCallback(
    async (ws: WebSocket, sid: number) => {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      if (sid !== sessionIdRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      const capCtx = new AC({ sampleRate: 16000 });
      capCtxRef.current = capCtx;

      const workletCode = `
        class DoomPcmProcessor extends AudioWorkletProcessor {
          constructor() {
            super();
            this._buf = new Int16Array(512);
            this._idx = 0;
          }
          process(inputs) {
            const input = inputs[0] && inputs[0][0];
            if (!input) return true;
            let sum = 0;
            for (let i = 0; i < input.length; i++) {
              const s = Math.max(-1, Math.min(1, input[i]));
              sum += s * s;
              this._buf[this._idx++] = s < 0 ? s * 0x8000 : s * 0x7fff;
              if (this._idx >= 512) {
                const rms = Math.sqrt(sum / Math.max(1, i + 1));
                const out = new Int16Array(this._buf);
                this.port.postMessage({ pcm: out.buffer, rms }, [out.buffer]);
                this._idx = 0;
              }
            }
            return true;
          }
        }
        registerProcessor("doom-pcm-processor", DoomPcmProcessor);
      `;

      const blob = new Blob([workletCode], { type: "application/javascript" });
      const url = URL.createObjectURL(blob);
      workletUrlRef.current = url;

      await capCtx.audioWorklet.addModule(url);
      if (sid !== sessionIdRef.current) return;

      const source = capCtx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(capCtx, "doom-pcm-processor");
      const silentGain = capCtx.createGain();
      silentGain.gain.value = 0;

      node.port.onmessage = (ev: MessageEvent) => {
        if (sid !== sessionIdRef.current || ws.readyState !== WebSocket.OPEN) return;
        const { pcm, rms } = ev.data as { pcm: ArrayBuffer; rms: number };
        pulseOrbDom(mutedRef.current ? 0 : rms);
        if (mutedRef.current) return;
        if (echoGuardRef.current && phaseRef.current === "speaking") return;

        const b64 = pcm16ToBase64(new Int16Array(pcm));
        ws.send(
          JSON.stringify({
            realtimeInput: {
              mediaChunks: [{ mimeType: "audio/pcm;rate=16000", data: b64 }],
            },
          })
        );
      };

      source.connect(node);
      node.connect(silentGain);
      silentGain.connect(capCtx.destination);
    },
    [pulseOrbDom]
  );

  // Mode 1: Real-Time Gemini Live WebSocket
  const startGeminiLive = useCallback(
    async (useFallbackModel = false) => {
      cleanupAll();
      const sid = sessionIdRef.current;
      setPhase("connecting");
      setStatusText("Connecting real-time Jarvis audio...");

      try {
        const headers = await dynamicPropsRef.current.getAuthHeaders();
        const res = await fetch("/api/live-token", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
        });
        const tok = await res.json();

        if (!res.ok || !tok?.available || !tok?.token) {
          setVoiceMode("grounded");
          startGroundedRef.current();
          return;
        }

        const model = useFallbackModel ? tok.fallbackModel : tok.primaryModel;
        const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(
          tok.token
        )}`;

        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        let userTurnBuf = "";
        let modelTurnBuf = "";

        ws.onopen = async () => {
          if (sid !== sessionIdRef.current) return;
          const ctxBits = [
            BRAND.assistantIdentity,
            "You are in Live Voice mode. Keep spoken replies natural, warm, concise, and conversational.",
            dynamicPropsRef.current.memories.length
              ? `User memories: ${dynamicPropsRef.current.memories.slice(0, 8).join("; ")}`
              : "",
            dynamicPropsRef.current.projectContext
              ? `Active project context: ${dynamicPropsRef.current.projectContext.slice(0, 1200)}`
              : "",
          ]
            .filter(Boolean)
            .join("\n");

          ws.send(
            JSON.stringify({
              setup: {
                model,
                generationConfig: {
                  responseModalities: ["AUDIO"],
                  speechConfig: {
                    voiceConfig: { prebuiltVoiceConfig: { voiceName } },
                  },
                },
                systemInstruction: { parts: [{ text: ctxBits }] },
                realtimeInputConfig: {
                  automaticActivityDetection: {
                    silenceDurationMs: 550,
                    prefixPaddingMs: 120,
                  },
                },
                contextWindowCompression: { slidingWindow: {} },
              },
            })
          );

          try {
            await attachWorkletMic(ws, sid);
            if (sid === sessionIdRef.current) {
              setPhase("listening");
              setStatusText("Live Jarvis active — speak naturally");
            }
          } catch {
            setStatusText("Microphone permission blocked. Allow mic access and tap orb.");
            setPhase("idle");
          }
        };

        ws.onmessage = async (event) => {
          if (sid !== sessionIdRef.current) return;
          try {
            const raw = event.data instanceof Blob ? await event.data.text() : String(event.data);
            const msg = JSON.parse(raw);

            if (msg?.serverContent?.interrupted) {
              stopPlayback();
              setPhase("listening");
              setStatusText("Listening...");
            }

            const inTx = msg?.serverContent?.inputTranscription?.text;
            if (typeof inTx === "string" && inTx) {
              userTurnBuf += inTx;
              setHeardText(userTurnBuf.trim());
            }

            const outTx = msg?.serverContent?.outputTranscription?.text;
            if (typeof outTx === "string" && outTx) {
              modelTurnBuf += outTx;
              setReplyPreview(modelTurnBuf.trim());
            }

            const parts = msg?.serverContent?.modelTurn?.parts;
            if (Array.isArray(parts)) {
              for (const p of parts) {
                if (p?.inlineData?.data) {
                  setPhase("speaking");
                  setStatusText(`${BRAND.name} is speaking...`);
                  enqueuePcm24k(p.inlineData.data);
                }
                if (typeof p?.text === "string" && p.text) {
                  modelTurnBuf += p.text;
                  setReplyPreview(modelTurnBuf.trim());
                }
              }
            }

            if (msg?.serverContent?.turnComplete) {
              const u = userTurnBuf.trim();
              const a = modelTurnBuf.trim();
              if (u || a) {
                dynamicPropsRef.current.onCommitTurn(
                  u || "[Voice prompt]",
                  a || "[Voice reply]",
                  `Gemini Live (${voiceName})`
                );
              }
              userTurnBuf = "";
              modelTurnBuf = "";
            }
          } catch {
            // ignore partial frame
          }
        };

        ws.onerror = () => {
          if (sid !== sessionIdRef.current) return;
          if (!useFallbackModel) {
            startLiveRef.current(true);
          } else {
            setVoiceMode("grounded");
            startGroundedRef.current();
          }
        };

        ws.onclose = () => {
          if (sid !== sessionIdRef.current) return;
          if (phaseRef.current === "connecting") {
            setVoiceMode("grounded");
            startGroundedRef.current();
          }
        };
      } catch {
        setVoiceMode("grounded");
        startGroundedRef.current();
      }
    },
    [attachWorkletMic, cleanupAll, enqueuePcm24k, stopPlayback, voiceName]
  );
  startLiveRef.current = startGeminiLive;

  // Mode 2: Grounded Jarvis Voice (Auto-VAD + Groq Whisper STT + Full DOOM Chat/PDFs/Web + Groq Orpheus/ElevenLabs TTS)
  const speakGrounded = useCallback(
    async (text: string, sid: number) => {
      stopPlayback();
      const clean = text
        .replace(/<(?:forge_artifact|forge|doom_artifact)[\s\S]*?<\/(?:forge_artifact|forge|doom_artifact)>/gi, "I built that in the Forge Studio.")
        .replace(/```[\s\S]*?```/g, "code block")
        .replace(/[#*_`>|]/g, "")
        .trim()
        .slice(0, 900);

      if (!clean || sid !== sessionIdRef.current) {
        setPhase("idle");
        return;
      }

      setPhase("speaking");
      setStatusText(`${BRAND.name} is speaking...`);

      try {
        const headers = await dynamicPropsRef.current.getAuthHeaders();
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify({ text: clean, voice: orpheusVoice }),
        });
        const ct = res.headers.get("content-type") || "";
        if (res.ok && ct.includes("audio/") && sid === sessionIdRef.current) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          htmlAudioRef.current = audio;
          audio.onended = () => {
            URL.revokeObjectURL(url);
            if (openRef.current && sid === sessionIdRef.current) {
              startGroundedRef.current();
            }
          };
          await audio.play();
          return;
        }
      } catch {
        // fall back to Web Speech
      }

      if (typeof window !== "undefined" && "speechSynthesis" in window && sid === sessionIdRef.current) {
        const utter = new SpeechSynthesisUtterance(clean);
        utter.rate = 0.98;
        utter.onend = () => {
          if (openRef.current && sid === sessionIdRef.current) {
            startGroundedRef.current();
          }
        };
        utter.onerror = () => setPhase("idle");
        window.speechSynthesis.speak(utter);
      } else {
        setPhase("idle");
      }
    },
    [orpheusVoice, stopPlayback]
  );

  const startGroundedVoice = useCallback(async () => {
    cleanupAll();
    const sid = sessionIdRef.current;
    setPhase("listening");
    setStatusText("Grounded Voice (PDFs + Web) — speak now");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (sid !== sessionIdRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;

      // Auto-VAD silence detector (1.1s pause auto-sends)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AC();
      capCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const dataArr = new Uint8Array(analyser.fftSize);

      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 32000 });
      mediaRecRef.current = rec;
      recChunksRef.current = [];

      let heardSpeech = false;
      let silenceStart = 0;

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };

      rec.onstop = async () => {
        if (sid !== sessionIdRef.current || !openRef.current) return;
        const blob = new Blob(recChunksRef.current, { type: mime });
        if (blob.size < 1200 || !heardSpeech) {
          setPhase("idle");
          setStatusText("Tap the orb to speak");
          return;
        }

        setPhase("thinking");
        setStatusText("Transcribing & verifying...");
        try {
          const headers = await dynamicPropsRef.current.getAuthHeaders();
          const fd = new FormData();
          fd.append("file", blob, "voice.webm");
          const sttRes = await fetch("/api/stt", {
            method: "POST",
            headers,
            body: fd,
          });
          const sttData = await sttRes.json();
          const transcript = String(sttData?.text || "").trim();
          if (!transcript) {
            setPhase("idle");
            setStatusText("Didn't catch that — tap orb to speak");
            return;
          }
          setHeardText(transcript);
          setStatusText("DOOM is thinking...");
          const reply = await dynamicPropsRef.current.onGroundedTurn(transcript);
          setReplyPreview(reply.slice(0, 320));
          if (openRef.current && sid === sessionIdRef.current) {
            await speakGrounded(reply, sid);
          }
        } catch {
          setPhase("idle");
          setStatusText("Voice turn failed — tap orb to retry");
        }
      };

      rec.start(250);

      const tickVad = () => {
        if (sid !== sessionIdRef.current || !mediaRecRef.current || mediaRecRef.current.state !== "recording") {
          return;
        }
        analyser.getByteTimeDomainData(dataArr);
        let sum = 0;
        for (let i = 0; i < dataArr.length; i++) {
          const v = (dataArr[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / dataArr.length);
        pulseOrbDom(rms);

        if (rms > 0.025) {
          heardSpeech = true;
          silenceStart = 0;
        } else if (heardSpeech) {
          if (!silenceStart) silenceStart = performance.now();
          else if (performance.now() - silenceStart > 1100) {
            rec.stop();
            return;
          }
        }
        requestAnimationFrame(tickVad);
      };
      requestAnimationFrame(tickVad);
    } catch {
      setPhase("idle");
      setStatusText("Microphone access needed. Allow mic and tap orb.");
    }
  }, [cleanupAll, pulseOrbDom, speakGrounded]);
  startGroundedRef.current = startGroundedVoice;

  useEffect(() => {
    if (!open) {
      cleanupAll();
      setPhase("idle");
      setHeardText("");
      setReplyPreview("");
      return;
    }
    if (voiceMode === "live") {
      startGeminiLive(false);
    } else {
      startGroundedVoice();
    }
    return () => cleanupAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, voiceMode, voiceName]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between p-6 bg-[#060a08]/95 backdrop-blur-2xl text-[#ecf3f0]">
      {/* Top Bar */}
      <div className="w-full max-w-2xl flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-[var(--accent)] font-mono">
          <Volume2 className="w-4 h-4" />
          {BRAND.name} JARVIS VOICE
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl p-0.5 bg-white/5 border border-white/10 text-[11px]">
            <button
              type="button"
              onClick={() => setVoiceMode("live")}
              className={`px-2.5 py-1 rounded-lg transition ${
                voiceMode === "live"
                  ? "bg-[var(--accent)] text-black font-semibold"
                  : "text-white/70 hover:text-white"
              }`}
            >
              Real-Time Live
            </button>
            <button
              type="button"
              onClick={() => setVoiceMode("grounded")}
              className={`px-2.5 py-1 rounded-lg transition ${
                voiceMode === "grounded"
                  ? "bg-[var(--accent)] text-black font-semibold"
                  : "text-white/70 hover:text-white"
              }`}
            >
              Grounded (PDFs/Web)
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/5 hover:bg-white/15 text-white transition"
            aria-label="Close Jarvis Voice"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Central Audio-Reactive DOOM Orb */}
      <div className="flex flex-col items-center gap-7 max-w-xl w-full text-center">
        <button
          type="button"
          onClick={() => {
            if (phase === "speaking") {
              stopPlayback();
              if (voiceMode === "grounded") startGroundedVoice();
              else setPhase("listening");
            } else if (phase === "listening" && voiceMode === "grounded") {
              try {
                mediaRecRef.current?.stop();
              } catch {
                // ignore
              }
            } else if (phase === "idle") {
              if (voiceMode === "live") startGeminiLive(false);
              else startGroundedVoice();
            } else {
              setMuted((m) => !m);
            }
          }}
          className="relative w-48 h-48 rounded-full flex items-center justify-center focus:outline-none"
        >
          <div
            ref={orbRingRef}
            className="absolute inset-0 rounded-full transition-transform duration-75"
            style={{
              background:
                "radial-gradient(circle, var(--accent-glow) 0%, var(--accent-soft) 52%, transparent 74%)",
            }}
          />
          <div className="relative w-36 h-36 rounded-full border border-[var(--border-strong)] bg-[#0c1411]/90 flex items-center justify-center shadow-2xl">
            <DoomLogo size={78} thinking={phase === "thinking" || phase === "connecting"} theme={theme} accent={accent} />
          </div>
        </button>

        <div className="space-y-2.5 min-h-[104px]">
          <p className="text-xs font-mono uppercase tracking-[0.22em] text-[var(--accent)]">
            {muted ? "Microphone Muted" : statusText}
          </p>
          {heardText && (
            <p className="text-lg font-serif text-white/90">&ldquo;{heardText}&rdquo;</p>
          )}
          {replyPreview && (
            <p className="text-sm text-white/70 line-clamp-3">{replyPreview}</p>
          )}
        </div>
      </div>

      {/* Bottom Voice Controls Dock */}
      <div className="flex items-center gap-2.5 flex-wrap justify-center">
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border transition ${
            muted
              ? "bg-red-500/20 border-red-500/40 text-red-300"
              : "bg-white/5 border-white/10 text-white/85 hover:bg-white/10"
          }`}
        >
          {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          {muted ? "Unmute" : "Mute"}
        </button>

        <button
          type="button"
          onClick={() => setEchoGuard((e) => !e)}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border transition ${
            echoGuard
              ? "bg-[var(--accent-soft)] border-[var(--border-strong)] text-[var(--accent)]"
              : "bg-white/5 border-white/10 text-white/70"
          }`}
          title="Prevents laptop speakers from interrupting DOOM when not wearing headphones"
        >
          <Shield className="w-4 h-4" />
          Echo Guard: {echoGuard ? "ON" : "OFF"}
        </button>

        {voiceMode === "live" ? (
          <select
            value={voiceName}
            onChange={(e) => setVoiceName(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white/90 focus:outline-none"
          >
            {LIVE_VOICES.map((v) => (
              <option key={v} value={v} className="bg-[#0b100e]">
                Voice: {v}
              </option>
            ))}
          </select>
        ) : (
          <select
            value={orpheusVoice}
            onChange={(e) => setOrpheusVoice(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white/90 focus:outline-none"
          >
            {ORPHEUS_VOICES.map((v) => (
              <option key={v} value={v} className="bg-[#0b100e]">
                Voice: {v}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
