import Anthropic from "@anthropic-ai/sdk";
import type { Meter } from "./cost";

/** The paid engine. Only used for answers that are counted against a plan, so nobody can spend without a limit. */
export const claudeKey = () => (process.env.ANTHROPIC_API_KEY || "").trim();

export interface ClaudeAsk {
  engine: string;
  effort: "low" | "medium" | "high";
  maxTokens: number;
  /** Instant replies for voice and search planning. Only the quick engine can skip thinking. */
  instant?: boolean;
  /** The part that stays the same between messages. Repeats of it cost a fraction. */
  system: string;
  /** What changes every time: the clock, web results, reminders. It goes with the last question. */
  fresh: string;
  messages: { role: string; text: string; images: string[] }[];
  /** The reply so far and the request to go on, when a long reply was cut. */
  carryOn?: [string, string];
}

const SORRY = "I can't help with that one.";

function readImage(url: string): Anthropic.Beta.BetaImageBlockParam | null {
  const m = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(url);
  return m ? { type: "image", source: { type: "base64", media_type: m[1].toLowerCase() as "image/png", data: m[2] } } : null;
}

export function toRequest(a: ClaudeAsk): Anthropic.Beta.MessageCreateParamsNonStreaming {
  const turns = a.messages.slice(Math.max(0, a.messages.findIndex((m) => m.role === "user")));
  const lastUser = turns.map((m) => m.role).lastIndexOf("user");
  const messages: Anthropic.Beta.BetaMessageParam[] = turns.map((m, i) => {
    const text = m.text.trim() || (m.images.length ? "Look at the attached image in detail." : "...");
    if (m.role === "assistant") return { role: "assistant", content: [{ type: "text", text }] };
    const images = m.images.slice(0, 4).map(readImage).filter((x) => x !== null);
    const fresh = i === lastUser && a.fresh ? `<context>\nAdded by Leander for this reply. The user did not type it.\n${a.fresh}\n</context>\n\n` : "";
    return { role: "user", content: [...images, { type: "text", text: fresh + text }] };
  });
  // Everything before the last question is the same next time, so it is marked for reuse.
  const before = messages[lastUser - 1]?.content;
  if (Array.isArray(before)) (before[before.length - 1] as Anthropic.Beta.BetaTextBlockParam).cache_control = { type: "ephemeral" };
  if (a.carryOn) messages.push({ role: "assistant", content: a.carryOn[0].trimEnd() }, { role: "user", content: a.carryOn[1] });
  const quick = a.engine.startsWith("claude-haiku");
  return {
    model: a.engine,
    max_tokens: a.maxTokens,
    system: [{ type: "text", text: a.system, cache_control: { type: "ephemeral" } }],
    messages,
    output_config: { effort: a.effort },
    ...(a.instant && quick ? { thinking: { type: "disabled" as const } } : {}),
    // A question the safety filter declines by mistake is tried again on another Claude model.
    ...(quick ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
  };
}

function count(meter: Meter, m: Anthropic.Beta.BetaMessage) {
  const runs = (m.usage.iterations ?? []).filter((r) => r.type === "message" || r.type === "fallback_message");
  for (const r of runs.length ? runs : [{ ...m.usage, model: m.model }])
    meter.add(r.model || m.model, { in: r.input_tokens, out: r.output_tokens, read: r.cache_read_input_tokens ?? 0, write: r.cache_creation_input_tokens ?? 0 });
}

function start(a: ClaudeAsk, meter: Meter, signal: AbortSignal) {
  const client = new Anthropic({ apiKey: claudeKey(), maxRetries: 1, timeout: 240_000 });
  const stream = client.beta.messages.stream(toRequest(a), { signal });
  let counted = false;
  /** When a reply is stopped the real total never arrives, so it is estimated on the high side. */
  const settle = (done: Anthropic.Beta.BetaMessage | null, written: number) => {
    if (counted) return;
    counted = true;
    const seen = done ?? stream.currentMessage;
    if (done) count(meter, done);
    else if (seen) {
      count(meter, seen);
      meter.add(a.engine, { in: 0, out: Math.ceil(written / 2) + 500 });
    }
  };
  return { stream, settle };
}

/** One whole reply. Empty when it failed, was declined or was cut short. */
export async function claudeWhole(a: ClaudeAsk, meter: Meter, signal: AbortSignal): Promise<string> {
  const { stream, settle } = start(a, meter, signal);
  let text = "";
  stream.on("text", (t) => (text += t));
  try {
    const m = await stream.finalMessage();
    settle(m, text.length);
    return m.stop_reason === "end_turn" ? text.trim() : "";
  } catch {
    settle(null, text.length);
    return "";
  }
}

/** The reply as it is written, in the same shape the other engines send. Null when it could not start. */
export async function claudeStream(a: ClaudeAsk, meter: Meter, signal: AbortSignal, firstMs: number): Promise<ReadableStream<Uint8Array> | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), firstMs);
  const { stream, settle } = start(a, meter, AbortSignal.any([ctrl.signal, signal]));
  const events = stream[Symbol.asyncIterator]();
  let written = 0;
  try {
    const first = await events.next();
    if (first.done) return null;
  } catch {
    settle(null, 0);
    return null;
  } finally {
    clearTimeout(timer);
  }
  const enc = new TextEncoder();
  const line = (content: string, finish: string | null) => enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: finish }] })}\n\n`);
  let beat: ReturnType<typeof setInterval> | undefined;
  return new ReadableStream<Uint8Array>({
    async start(out) {
      // Hard questions are thought about in silence. This says the line is still alive.
      beat = setInterval(() => out.enqueue(enc.encode(": thinking\n\n")), 8000);
      try {
        for (;;) {
          const { value: e, done } = await events.next();
          if (done) break;
          if (e.type === "content_block_delta" && e.delta.type === "text_delta") {
            written += e.delta.text.length;
            out.enqueue(line(e.delta.text, null));
          }
        }
        const m = await stream.finalMessage();
        settle(m, written);
        out.enqueue(m.stop_reason === "refusal" ? line(written ? `\n\n${SORRY}` : SORRY, "stop") : line("", m.stop_reason === "max_tokens" ? "length" : "stop"));
      } catch {
        // The reader sees a reply without an end and hands over to the next engine.
        settle(null, written);
      } finally {
        clearInterval(beat);
        try { out.close(); } catch { /* already stopped */ }
      }
    },
    cancel() {
      clearInterval(beat);
      settle(null, written);
      ctrl.abort();
    },
  });
}
