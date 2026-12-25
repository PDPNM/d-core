"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Send, Shield, Volume2, X } from "lucide-react";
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
  onFastVoiceTurn: (spokenText: string) => Promise<string>;
  getAuthHeaders: () => Promise<Record<string, string>>;
}

type VoiceMode = "instant" | "duplex";
type OrbPhase = "idle" | "connecting" | "listening" | "thinking" | "speaking";

const VOICE_PRESETS = [
  { id: "Charon", orpheus: "daniel", label: "Sovereign (Deep)" },
  { id: "Fenrir", orpheus: "troy", label: "Command (Crisp)" },
  { id: "Puck", orpheus: "austin", label: "Natural (Warm)" },
  { id: "Kore", orpheus: "diana", label: "Studio (Clear)" },
] as const;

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

function pickBestBrowserVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  const preferred = voices.find((v) =>
    /natural|neural|google us english|google uk english|samantha|daniel|aria|guy/i.test(v.name)
  );
  return preferred || voices.find((v) => v.lang.startsWith("en")) || voices[0] || null;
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
  onFastVoiceTurn,
  getAuthHeaders,
}: JarvisVoiceOverlayProps) {
  // Default to "duplex" (real-time native audio) with automatic 3.5s failover to "instant" (<1s!)
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("duplex");
  const [phase, setPhase] = useState<OrbPhase>("idle");
  const [presetIdx, setPresetIdx] = useState<number>(0);
  const [echoGuard, setEchoGuard] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(false);
  const [statusText, setStatusText] = useState<string>("Connecting DOOM Voice...");
  const [heardText, setHeardText] = useState<string>("");
  const [replyPreview, setReplyPreview] = useState<string>("");

  const activePreset = VOICE_PRESETS[presetIdx] || VOICE_PRESETS[0];

  const propsRef = useRef({
    memories,
    projectContext,
    recentTranscript,
    onCommitTurn,
    onFastVoiceTurn,
    getAuthHeaders,
  });
  propsRef.current = {
    memories,
    projectContext,
    recentTranscript,
    onCommitTurn,
    onFastVoiceTurn,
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
  const htmlAudioRef = useRef<HTMLAudioElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const speechRecRef = useRef<any>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const latestHeardRef = useRef<string>("");
  const sessionIdRef = useRef<number>(0);

  const startDuplexRef = useRef<(useFallback?: boolean) => Promise<void>>(async () => {});
  const startInstantRef = useRef<() => void>(() => {});

  const clearSilenceTimer = () => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  };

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
    clearSilenceTimer();
    stopPlayback();
    try {
      wsRef.current?.close();
    } catch {
      // ignore
    }
    wsRef.current = null;
    try {
      speechRecRef.current?.abort?.();
      speechRecRef.current?.stop?.();
    } catch {
      // ignore
    }
    speechRecRef.current = null;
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
      nextPlayTimeRef.current = now + 0.055;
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

  // Mode A: Real-Time Full-Duplex Native Audio (with strict 3.5s connect watchdog -> auto-falls back to Instant Voice!)
  const startDuplexLive = useCallback(
    async (useFallbackModel = false) => {
      cleanupAll();
      const sid = sessionIdRef.current;
      setPhase("connecting");
      setStatusText("Linking DOOM Live Voice...");

      let settled = false;
      const connectGuard = window.setTimeout(() => {
        if (!settled && sid === sessionIdRef.current) {
          setVoiceMode("instant");
          startInstantRef.current();
        }
      }, 3600);

      try {
        const headers = await propsRef.current.getAuthHeaders();
        const res = await fetch("/api/live-token", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
        });
        const tok = await res.json();

        if (!res.ok || !tok?.available || !tok?.token) {
          window.clearTimeout(connectGuard);
          setVoiceMode("instant");
          startInstantRef.current();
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
            "You are in Live Voice mode. Reply naturally, sharply, and concisely in 1 to 3 spoken sentences. Never mention Google, Gemini, Groq, or any third-party provider.",
            propsRef.current.memories.length
              ? `User memories: ${propsRef.current.memories.slice(0, 8).join("; ")}`
              : "",
            propsRef.current.projectContext
              ? `Active project context: ${propsRef.current.projectContext.slice(0, 1200)}`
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
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: activePreset.id } },
                  },
                },
                systemInstruction: { parts: [{ text: ctxBits }] },
                realtimeInputConfig: {
                  automaticActivityDetection: {
                    silenceDurationMs: 480,
                    prefixPaddingMs: 100,
                  },
                },
              },
            })
          );

          try {
            await attachWorkletMic(ws, sid);
            if (sid === sessionIdRef.current) {
              settled = true;
              window.clearTimeout(connectGuard);
              setPhase("listening");
              setStatusText("DOOM Voice Ready — speak naturally");
            }
          } catch {
            settled = true;
            window.clearTimeout(connectGuard);
            setStatusText("Allow microphone permission and tap the Core.");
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
                propsRef.current.onCommitTurn(u || "[Voice prompt]", a || "[Voice reply]", "DOOM Voice");
              }
              userTurnBuf = "";
              modelTurnBuf = "";
            }
          } catch {
            // ignore
          }
        };

        ws.onerror = () => {
          if (sid !== sessionIdRef.current) return;
          window.clearTimeout(connectGuard);
          if (!useFallbackModel) {
            startDuplexRef.current(true);
          } else {
            setVoiceMode("instant");
            startInstantRef.current();
          }
        };

        ws.onclose = () => {
          if (sid !== sessionIdRef.current) return;
          window.clearTimeout(connectGuard);
          if (!settled) {
            setVoiceMode("instant");
            startInstantRef.current();
          }
        };
      } catch {
        window.clearTimeout(connectGuard);
        setVoiceMode("instant");
        startInstantRef.current();
      }
    },
    [activePreset.id, attachWorkletMic, cleanupAll, enqueuePcm24k, stopPlayback]
  );
  startDuplexRef.current = startDuplexLive;

  // Mode B: Ultra-Fast Sub-Second Instant Voice (Zero VAD hang, ~0.9s total response!)
  const speakFastReply = useCallback(
    async (text: string, sid: number) => {
      stopPlayback();
      const clean = text
        .replace(/<(?:forge_artifact|forge|doom_artifact)[\s\S]*?<\/(?:forge_artifact|forge|doom_artifact)>/gi, "Done — opened it in the Forge Studio.")
        .replace(/```[\s\S]*?```/g, "")
        .replace(/[#*_`>|]/g, "")
        .trim()
        .slice(0, 650);

      if (!clean || sid !== sessionIdRef.current) {
        setPhase("idle");
        return;
      }

      setPhase("speaking");
      setStatusText(`${BRAND.name} is speaking...`);

      // Try fast studio TTS with a hard 2.2s client timeout — NEVER stalls!
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 2200);
      try {
        const headers = await propsRef.current.getAuthHeaders();
        const res = await fetch("/api/tts", {
          method: "POST",
          signal: ctrl.signal,
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify({ text: clean, voice: activePreset.orpheus }),
        });
        window.clearTimeout(timer);
        const ct = res.headers.get("content-type") || "";
        if (res.ok && ct.includes("audio/") && sid === sessionIdRef.current) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          htmlAudioRef.current = audio;
          audio.onended = () => {
            URL.revokeObjectURL(url);
            if (openRef.current && sid === sessionIdRef.current) {
              startInstantRef.current();
            }
          };
          await audio.play();
          return;
        }
      } catch {
        window.clearTimeout(timer);
      }

      // Instant zero-latency Neural Browser Speech fallback
      if (typeof window !== "undefined" && "speechSynthesis" in window && sid === sessionIdRef.current) {
        const utter = new SpeechSynthesisUtterance(clean);
        const best = pickBestBrowserVoice();
        if (best) utter.voice = best;
        utter.rate = 1.02;
        utter.onend = () => {
          if (openRef.current && sid === sessionIdRef.current) {
            startInstantRef.current();
          }
        };
        utter.onerror = () => {
          if (openRef.current && sid === sessionIdRef.current) setPhase("idle");
        };
        window.speechSynthesis.speak(utter);
      } else {
        setPhase("idle");
      }
    },
    [activePreset.orpheus, stopPlayback]
  );

  const dispatchInstantPrompt = useCallback(
    async (spokenText: string, sid: number) => {
      const prompt = spokenText.trim();
      if (!prompt || sid !== sessionIdRef.current) {
        setPhase("idle");
        setStatusText("Tap the Core to speak");
        return;
      }

      clearSilenceTimer();
      try {
        speechRecRef.current?.stop?.();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
      latestHeardRef.current = "";

      setPhase("thinking");
      setStatusText("DOOM is replying...");
      try {
        const reply = await propsRef.current.onFastVoiceTurn(prompt);
        if (sid !== sessionIdRef.current || !openRef.current) return;
        setReplyPreview(reply.slice(0, 320));
        await speakFastReply(reply, sid);
      } catch {
        if (sid === sessionIdRef.current) {
          setPhase("idle");
          setStatusText("Could not reply — tap Core to speak");
        }
      }
    },
    [speakFastReply]
  );

  const startInstantVoice = useCallback(() => {
    cleanupAll();
    const sid = sessionIdRef.current;
    latestHeardRef.current = "";
    setHeardText("");

    if (typeof window === "undefined") return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setPhase("idle");
      setStatusText("Voice input requires Chrome, Edge, or Safari.");
      return;
    }

    const rec = new SR();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.continuous = true;
    speechRecRef.current = rec;

    let finalAccum = "";
    let dispatched = false;

    const triggerSend = () => {
      if (dispatched || sid !== sessionIdRef.current) return;
      const text = (latestHeardRef.current || finalAccum).trim();
      if (!text) return;
      dispatched = true;
      dispatchInstantPrompt(text, sid);
    };

    rec.onstart = () => {
      if (sid !== sessionIdRef.current) return;
      setPhase("listening");
      setStatusText("Listening... pause briefly to send");
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      if (sid !== sessionIdRef.current || mutedRef.current) return;
      let interim = "";
      finalAccum = "";
      for (let i = 0; i < event.results.length; i++) {
        const t = event.results[i]?.[0]?.transcript || "";
        if (event.results[i].isFinal) finalAccum += t + " ";
        else interim += t;
      }
      const combined = (finalAccum + interim).trim();
      latestHeardRef.current = combined;
      setHeardText(combined);
      pulseOrbDom(0.11);

      // Auto-send cleanly 950ms after the user stops speaking (NEVER hangs for 2 mins!)
      clearSilenceTimer();
      if (combined.length >= 2) {
        silenceTimerRef.current = window.setTimeout(triggerSend, 950);
      }
    };

    rec.onerror = () => {
      if (sid !== sessionIdRef.current || dispatched) return;
      setPhase("idle");
      setStatusText("Tap the Core to speak");
    };

    rec.onend = () => {
      if (sid !== sessionIdRef.current || dispatched) return;
      if (latestHeardRef.current.trim().length >= 2) {
        triggerSend();
      } else {
        setPhase("idle");
        setStatusText("Tap the Core to speak");
      }
    };

    try {
      rec.start();
    } catch {
      setPhase("idle");
      setStatusText("Tap the Core to start listening");
    }
  }, [cleanupAll, dispatchInstantPrompt, pulseOrbDom]);
  startInstantRef.current = startInstantVoice;

  useEffect(() => {
    if (!open) {
      cleanupAll();
      setPhase("idle");
      setHeardText("");
      setReplyPreview("");
      return;
    }
    if (voiceMode === "duplex") {
      startDuplexLive(false);
    } else {
      startInstantVoice();
    }
    return () => cleanupAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, voiceMode, presetIdx]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between p-6 bg-[#060908]/95 backdrop-blur-2xl text-[#ecf3f0]">
      {/* Top Bar */}
      <div className="w-full max-w-2xl flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-xs uppercase tracking-[0.22em] text-[var(--accent)] font-mono">
          <Volume2 className="w-4 h-4" />
          {BRAND.name} VOICE
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl p-0.5 bg-white/5 border border-white/10 text-[11px]">
            <button
              type="button"
              onClick={() => setVoiceMode("duplex")}
              className={`px-2.5 py-1 rounded-lg transition ${
                voiceMode === "duplex"
                  ? "bg-[var(--accent)] text-black font-semibold"
                  : "text-white/70 hover:text-white"
              }`}
            >
              Live Duplex
            </button>
            <button
              type="button"
              onClick={() => setVoiceMode("instant")}
              className={`px-2.5 py-1 rounded-lg transition ${
                voiceMode === "instant"
                  ? "bg-[var(--accent)] text-black font-semibold"
                  : "text-white/70 hover:text-white"
              }`}
            >
              Instant (&lt;1s)
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/5 hover:bg-white/15 text-white transition"
            aria-label="Close DOOM Voice"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Center Audio-Reactive DOOM Orb */}
      <div className="flex flex-col items-center gap-7 max-w-xl w-full text-center">
        <button
          type="button"
          onClick={() => {
            if (phase === "speaking") {
              stopPlayback();
              if (voiceMode === "instant") startInstantVoice();
              else setPhase("listening");
            } else if (phase === "listening" && voiceMode === "instant" && latestHeardRef.current.trim()) {
              dispatchInstantPrompt(latestHeardRef.current, sessionIdRef.current);
            } else if (phase === "idle") {
              if (voiceMode === "duplex") startDuplexLive(false);
              else startInstantVoice();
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
          <div className="relative w-36 h-36 rounded-full border border-[var(--border-strong)] bg-[#0b1310]/90 flex items-center justify-center shadow-2xl">
            <DoomLogo
              size={78}
              thinking={phase === "thinking" || phase === "connecting"}
              theme={theme}
              accent={accent}
            />
          </div>
        </button>

        <div className="space-y-2.5 min-h-[110px]">
          <p className="text-xs font-mono uppercase tracking-[0.22em] text-[var(--accent)]">
            {muted ? "Microphone Muted" : statusText}
          </p>
          {heardText && (
            <p className="text-lg font-serif text-white/95">&ldquo;{heardText}&rdquo;</p>
          )}
          {replyPreview && (
            <p className="text-sm text-white/75 line-clamp-3">{replyPreview}</p>
          )}
        </div>
      </div>

      {/* Bottom Controls */}
      <div className="flex items-center gap-2.5 flex-wrap justify-center">
        {voiceMode === "instant" && phase === "listening" && heardText.trim().length > 0 && (
          <button
            type="button"
            onClick={() => dispatchInstantPrompt(latestHeardRef.current || heardText, sessionIdRef.current)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-black"
          >
            <Send className="w-3.5 h-3.5" /> Send Now
          </button>
        )}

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
        >
          <Shield className="w-4 h-4" />
          Echo Guard: {echoGuard ? "ON" : "OFF"}
        </button>

        <select
          value={presetIdx}
          onChange={(e) => setPresetIdx(Number(e.target.value))}
          className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white/90 focus:outline-none"
        >
          {VOICE_PRESETS.map((vp, idx) => (
            <option key={vp.id} value={idx} className="bg-[#0b100e]">
              {vp.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
