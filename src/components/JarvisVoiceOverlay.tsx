"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Globe, Mic, MicOff, Play, Send, Shield, Volume2, X } from "lucide-react";
import { BRAND } from "@/lib/brand";
import {
  VOICE_LANGUAGES,
  getVoiceProfile,
  pickBrowserVoiceForProfile,
  type VoiceGender,
} from "@/lib/voices";
import type { ThemeMode } from "@/lib/types";
import DoomLogo from "./DoomLogo";

interface JarvisVoiceOverlayProps {
  open: boolean;
  theme: ThemeMode;
  voiceLangCode: string;
  voiceGender: VoiceGender;
  onChangeVoiceLang: (code: string) => void;
  onChangeVoiceGender: (gender: VoiceGender) => void;
  memories: string[];
  projectContext: string;
  recentTranscript: string;
  onClose: () => void;
  onCommitTurn: (userText: string, assistantText: string, engineLabel: string) => void;
  onFastVoiceTurn: (spokenText: string, languageRule: string) => Promise<string>;
  getAuthHeaders: () => Promise<Record<string, string>>;
}

type VoiceMode = "instant" | "duplex";
type OrbPhase = "idle" | "connecting" | "listening" | "thinking" | "speaking";

const SAMPLE_LINES: Record<string, string> = {
  "en-IN": "Hello, I am ready whenever you are. How can I help you today?",
  "en-US": "Hello, I am ready whenever you are. How can I help you today?",
  "hi-IN": "नमस्ते, मैं तैयार हूँ। बताइए, आज मैं आपकी क्या मदद कर सकता हूँ?",
  hinglish: "Hey, main ready hoon! Batao aaj kya help chahiye?",
  "gu-IN": "નમસ્તે, હું તૈયાર છું. કહો, આજે હું તમને કેવી રીતે મદદ કરી શકું?",
  "mr-IN": "नमस्कार, मी तयार आहे. सांगा, आज मी तुम्हाला कशी मदत करू शकतो?",
  "ta-IN": "வணக்கம், நான் தயாராக இருக்கிறேன். இன்று உங்களுக்கு எப்படி உதவலாம்?",
  "te-IN": "నమస్కారం, నేను సిద్ధంగా ఉన్నాను. ఈరోజు మీకు ఎలా సహాయం చేయగలను?",
  "bn-IN": "নমস্কার, আমি প্রস্তুত আছি। আজ আপনাকে কীভাবে সাহায্য করতে পারি?",
  "pa-IN": "ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਮੈਂ ਤਿਆਰ ਹਾਂ। ਦੱਸੋ ਅੱਜ ਮੈਂ ਤੁਹਾਡੀ ਕੀ ਮਦਦ ਕਰ ਸਕਦਾ ਹਾਂ?",
  "ur-IN": "السلام علیکم، میں تیار ہوں۔ بتائیے آج میں آپ کی کیا مدد کر سکتا ہوں؟",
  "es-US": "Hola, estoy listo cuando quieras. ¿En qué te puedo ayudar hoy?",
  "fr-FR": "Bonjour, je suis prêt. Comment puis-je vous aider aujourd'hui ?",
  "de-DE": "Hallo, ich bin bereit. Wie kann ich dir heute helfen?",
  "ar-EG": "مرحباً، أنا جاهز. كيف يمكنني مساعدتك اليوم؟",
  "ja-JP": "こんにちは、準備できています。今日はどのようなご用件でしょうか？",
  "ko-KR": "안녕하세요, 준비되었습니다. 오늘 무엇을 도와드릴까요?",
  "pt-BR": "Olá, estou pronto. Como posso ajudar você hoje?",
};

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
  voiceLangCode,
  voiceGender,
  onChangeVoiceLang,
  onChangeVoiceGender,
  memories,
  projectContext,
  recentTranscript,
  onClose,
  onCommitTurn,
  onFastVoiceTurn,
  getAuthHeaders,
}: JarvisVoiceOverlayProps) {
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("duplex");
  const [phase, setPhase] = useState<OrbPhase>("idle");
  const [echoGuard, setEchoGuard] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(false);
  const [statusText, setStatusText] = useState<string>("Connecting DOOM Voice...");
  const [heardText, setHeardText] = useState<string>("");
  const [replyPreview, setReplyPreview] = useState<string>("");

  const { lang: activeLang, profile: activeVoice } = getVoiceProfile(voiceLangCode, voiceGender);

  const propsRef = useRef({
    memories,
    projectContext,
    recentTranscript,
    onCommitTurn,
    onFastVoiceTurn,
    getAuthHeaders,
    activeLang,
    activeVoice,
  });
  propsRef.current = {
    memories,
    projectContext,
    recentTranscript,
    onCommitTurn,
    onFastVoiceTurn,
    getAuthHeaders,
    activeLang,
    activeVoice,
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

  // Warm up browser speech synthesis voices immediately so Female/Male fallback works on first turn
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.getVoices();
    const onVoices = () => {
      window.speechSynthesis.getVoices();
    };
    window.speechSynthesis.addEventListener?.("voiceschanged", onVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", onVoices);
    };
  }, []);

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
      wsRef.current?.close(1000, "cleanup");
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
    const scale = 1 + Math.min(0.26, rms * 2.1);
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
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;

    const now = ctx.currentTime;
    if (nextPlayTimeRef.current < now + 0.015) nextPlayTimeRef.current = now + 0.055;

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
        setStatusText(`${propsRef.current.activeVoice.displayName} (${propsRef.current.activeLang.label}) · Listening...`);
      }
    };
  }, []);

  const attachWorkletMic = useCallback(
    async (ws: WebSocket, sid: number) => {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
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
          constructor() { super(); this._buf = new Int16Array(512); this._idx = 0; }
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
              audio: {
                data: b64,
                mimeType: "audio/pcm;rate=16000",
              },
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

  // Mode 1: Real-Time Full-Duplex Native Audio
  // Strictly waits for server `setupComplete` before streaming mic audio so the socket NEVER drops early!
  const startDuplexLive = useCallback(
    async (useFallbackModel = false) => {
      cleanupAll();
      const sid = sessionIdRef.current;
      const { activeLang: lang, activeVoice: voice } = propsRef.current;
      setPhase("connecting");
      setStatusText(`Connecting ${voice.displayName} (${lang.label})...`);

      let setupDone = false;
      const connectGuard = window.setTimeout(() => {
        if (!setupDone && sid === sessionIdRef.current) {
          setVoiceMode("instant");
          startInstantRef.current();
        }
      }, 4200);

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
        const wsBase =
          tok.wsBase ||
          "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained";
        const wsUrl = `${wsBase}?access_token=${encodeURIComponent(tok.token)}`;

        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        let userTurnBuf = "";
        let modelTurnBuf = "";

        ws.onopen = () => {
          if (sid !== sessionIdRef.current) return;
          const ctxBits = [
            BRAND.voiceIdentity,
            `Current date and time (India): ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full", timeStyle: "short" })}.`,
            "For news, current office holders, weather, prices, scores or anything recent, use Google Search before answering.",
            `LANGUAGE REQUIREMENT: ${lang.replyRule}`,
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
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: voice.geminiVoice } },
                  },
                },
                systemInstruction: { parts: [{ text: ctxBits }] },
                tools: [{ googleSearch: {} }],
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                realtimeInputConfig: {
                  automaticActivityDetection: { silenceDurationMs: 520, prefixPaddingMs: 100 },
                },
              },
            })
          );
        };

        ws.onmessage = async (event) => {
          if (sid !== sessionIdRef.current) return;
          try {
            const raw = event.data instanceof Blob ? await event.data.text() : String(event.data);
            const msg = JSON.parse(raw);

            // Start mic streaming ONLY AFTER server confirms setupComplete!
            if (msg?.setupComplete !== undefined && !setupDone) {
              setupDone = true;
              window.clearTimeout(connectGuard);
              try {
                await attachWorkletMic(ws, sid);
                if (sid === sessionIdRef.current) {
                  setPhase("listening");
                  setStatusText(`${voice.displayName} (${lang.label}) · Speak naturally`);
                }
              } catch {
                setStatusText("Allow microphone permission and tap the Core.");
                setPhase("idle");
              }
              return;
            }

            if (msg?.serverContent?.interrupted) {
              stopPlayback();
              setPhase("listening");
              setStatusText(`${propsRef.current.activeVoice.displayName} · Listening...`);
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
                  setStatusText(`${propsRef.current.activeVoice.displayName} is speaking...`);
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
          if (!setupDone && !useFallbackModel) startDuplexRef.current(true);
          else if (!setupDone) {
            setVoiceMode("instant");
            startInstantRef.current();
          }
        };

        ws.onclose = (ev) => {
          if (sid !== sessionIdRef.current) return;
          window.clearTimeout(connectGuard);
          if (!setupDone) {
            if (!useFallbackModel) startDuplexRef.current(true);
            else {
              setVoiceMode("instant");
              startInstantRef.current();
            }
          } else if (ev.code !== 1000 && openRef.current) {
            // Mid-call unexpected drop: fall back cleanly to Instant Voice so screen never freezes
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
    [attachWorkletMic, cleanupAll, enqueuePcm24k, stopPlayback]
  );
  startDuplexRef.current = startDuplexLive;

  // Mode 2: Studio Multilingual Instant Voice (works reliably across all 18 languages!)
  const speakFastReply = useCallback(
    async (text: string, sid: number, autoResume = true) => {
      stopPlayback();
      const { activeLang: lang, activeVoice: voice } = propsRef.current;
      const clean = text
        .replace(/<(?:forge_artifact|forge|doom_artifact)[\s\S]*?<\/(?:forge_artifact|forge|doom_artifact)>/gi, "Done — opened it in DOOM Studio.")
        .replace(/```[\s\S]*?```/g, "")
        .replace(/[#*_`>|]/g, "")
        .trim()
        .slice(0, 650);

      if (!clean || sid !== sessionIdRef.current) {
        setPhase("idle");
        return;
      }

      setPhase("speaking");
      setStatusText(`${voice.displayName} (${lang.label}) is speaking...`);

      const resumeNext = () => {
        if (!autoResume) {
          if (openRef.current && sid === sessionIdRef.current) {
            setPhase("listening");
            setStatusText(`${voice.displayName} (${lang.label}) · Ready`);
          }
          return;
        }
        if (openRef.current && sid === sessionIdRef.current) {
          window.setTimeout(() => {
            if (openRef.current && sid === sessionIdRef.current) startInstantRef.current();
          }, 260);
        }
      };

      // Studio Multilingual 24kHz WAV TTS
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 6000);
      try {
        const headers = await propsRef.current.getAuthHeaders();
        const res = await fetch("/api/tts", {
          method: "POST",
          signal: ctrl.signal,
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify({
            text: clean,
            voice: voice.orpheusVoice,
            geminiVoice: voice.geminiVoice,
            languageCode: lang.bcp47,
            gender: voice.gender,
          }),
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
            resumeNext();
          };
          audio.onerror = () => {
            URL.revokeObjectURL(url);
            resumeNext();
          };
          try {
            await audio.play();
            return;
          } catch {
            URL.revokeObjectURL(url);
            // Autoplay blocked -> fall through to speechSynthesis
          }
        }
      } catch {
        window.clearTimeout(timer);
      }

      // Smart language & gender matched neural browser fallback
      if (typeof window !== "undefined" && "speechSynthesis" in window && sid === sessionIdRef.current) {
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = lang.bcp47;
        const best = pickBrowserVoiceForProfile(lang, voice);
        if (best) utter.voice = best;
        utter.pitch = voice.gender === "female" ? 1.06 : 0.94;
        utter.rate = 1.0;
        utter.onend = resumeNext;
        utter.onerror = () => {
          if (openRef.current && sid === sessionIdRef.current) setPhase("idle");
        };
        window.speechSynthesis.speak(utter);
      } else {
        setPhase("idle");
      }
    },
    [stopPlayback]
  );

  const handleTestVoice = () => {
    const sample = SAMPLE_LINES[activeLang.code] || SAMPLE_LINES["en-IN"];
    setReplyPreview(sample);
    speakFastReply(sample, sessionIdRef.current, false);
  };

  const dispatchInstantPrompt = useCallback(
    async (spokenText: string, sid: number) => {
      const prompt = spokenText.trim();
      const { activeLang: lang } = propsRef.current;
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
        const reply = await propsRef.current.onFastVoiceTurn(prompt, lang.replyRule);
        if (sid !== sessionIdRef.current || !openRef.current) return;
        setReplyPreview(reply.slice(0, 320));
        await speakFastReply(reply, sid, true);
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
    const { activeLang: lang, activeVoice: voice } = propsRef.current;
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
    rec.lang = lang.speechRecLang;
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
      setStatusText(`${voice.displayName} (${lang.label}) · Listening...`);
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
      if (latestHeardRef.current.trim().length >= 2) triggerSend();
      else {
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
    if (voiceMode === "duplex") startDuplexLive(false);
    else startInstantVoice();
    return () => cleanupAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, voiceMode, voiceLangCode, voiceGender]);

  if (!open) return null;

  return (
    <div
      style={{ backgroundColor: "#050811" }}
      className="enter-voice fixed inset-0 z-[100] flex flex-col items-center justify-between overflow-y-auto no-scrollbar px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] bg-[#050811] text-[#edf4ff]"
    >
      {/* Top Bar */}
      <div className="w-full max-w-2xl flex items-center justify-between gap-2 flex-wrap shrink-0">
        <div className="flex items-center gap-2 text-xs uppercase tracking-[0.22em] text-sky-400 font-mono">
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
                  ? "bg-sky-400 text-slate-950 font-semibold"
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
                  ? "bg-sky-400 text-slate-950 font-semibold"
                  : "text-white/70 hover:text-white"
              }`}
            >
              Instant (&lt;1s)
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
            aria-label="Close DOOM Voice"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Center Audio-Reactive DOOM Orb */}
      <div className="flex flex-col items-center justify-center gap-5 max-w-xl w-full text-center my-4">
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
          className="relative w-40 h-40 sm:w-48 sm:h-48 rounded-full flex items-center justify-center focus:outline-none"
        >
          <div
            ref={orbRingRef}
            className="absolute inset-0 rounded-full transition-transform duration-75"
            style={{
              background:
                "radial-gradient(circle, rgba(56,189,248,0.42) 0%, rgba(37,99,235,0.16) 52%, transparent 74%)",
            }}
          />
          <div className="relative w-32 h-32 sm:w-36 sm:h-36 rounded-full border border-sky-400/40 bg-[#081022] flex items-center justify-center shadow-2xl">
            <DoomLogo size={70} thinking={phase === "thinking" || phase === "connecting"} theme={theme} />
          </div>
        </button>

        <div className="space-y-2 min-h-[84px]">
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-sky-400">
            {muted ? "Microphone Muted" : statusText}
          </p>
          {heardText && <p className="text-base sm:text-lg font-serif text-white/95">&ldquo;{heardText}&rdquo;</p>}
          {replyPreview && <p className="text-sm text-sky-100/75 line-clamp-3">{replyPreview}</p>}
        </div>
      </div>

      {/* Bottom Controls: Language Selector + Clean 2-Option Female / Male Toggle + Test Voice */}
      <div className="w-full max-w-2xl space-y-3 shrink-0">
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
          {/* Language Selector */}
          <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/15 w-full sm:w-auto">
            <Globe className="w-4 h-4 text-sky-400 shrink-0" />
            <select
              value={voiceLangCode}
              onChange={(e) => onChangeVoiceLang(e.target.value)}
              aria-label="Voice language"
              className="bg-transparent text-xs font-medium text-white focus:outline-none w-full sm:w-auto cursor-pointer"
            >
              {VOICE_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code} className="bg-[#081022] text-white">
                  {l.label} ({l.nativeLabel})
                </option>
              ))}
            </select>
          </div>

          {/* 2 Curated Voices for the Selected Language: Female & Male */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/5 border border-white/15 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => onChangeVoiceGender("female")}
              className={`px-3.5 py-1.5 rounded-lg text-xs transition text-center ${
                voiceGender === "female"
                  ? "bg-sky-400 text-slate-950 font-semibold shadow-sm"
                  : "text-white/75 hover:text-white hover:bg-white/5"
              }`}
            >
              Female · {activeLang.female.displayName}
            </button>
            <button
              type="button"
              onClick={() => onChangeVoiceGender("male")}
              className={`px-3.5 py-1.5 rounded-lg text-xs transition text-center ${
                voiceGender === "male"
                  ? "bg-sky-400 text-slate-950 font-semibold shadow-sm"
                  : "text-white/75 hover:text-white hover:bg-white/5"
              }`}
            >
              Male · {activeLang.male.displayName}
            </button>
          </div>
        </div>

        {/* Action Pills */}
        <div className="flex items-center gap-2 flex-wrap justify-center">
          {voiceMode === "instant" && phase === "listening" && heardText.trim().length > 0 && (
            <button
              type="button"
              onClick={() => dispatchInstantPrompt(latestHeardRef.current || heardText, sessionIdRef.current)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-400 text-slate-950"
            >
              <Send className="w-3.5 h-3.5" /> Send Now
            </button>
          )}

          <button
            type="button"
            onClick={handleTestVoice}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border bg-white/5 border-white/15 text-sky-300 hover:bg-white/10 transition"
          >
            <Play className="w-3.5 h-3.5" /> Test Voice
          </button>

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
                ? "bg-sky-500/15 border-sky-400/40 text-sky-300"
                : "bg-white/5 border-white/10 text-white/70"
            }`}
          >
            <Shield className="w-4 h-4" />
            Echo Guard: {echoGuard ? "ON" : "OFF"}
          </button>
        </div>
      </div>
    </div>
  );
}
