/** The parts of answering that are worth testing on their own: what to search for, what fits, and how to finish a reply. */

export interface WireAttachment { name: string; kind: string; dataUrl?: string; textContent?: string }
export interface WireMessage { role: "user" | "assistant" | "system"; content: string; attachments?: WireAttachment[] }

// ---------------------------------------------------------------- searching

const POINTS_BACK =
  /\b(it|its|he|she|him|his|her|hers|they|them|their|theirs|that|those|this|these|there|then|one|ones|same|another|else)\b|^(and|but|so|or|also|what about|how about|why|when|where|who|how much|how many|aur|toh|phir)\b|\b(uska|uski|uske|iska|iski|iske|unka|unki|inka|usme|isme|waha|wahan)\b|उस|इस|उन|और/i;

/** "And what about his wife?" means nothing to a search engine on its own. */
export function isFollowUp(text: string): boolean {
  const t = text.trim();
  return t.length > 0 && t.length <= 160 && t.split(/\s+/).length <= 18 && POINTS_BACK.test(t);
}

/** Only what the user typed. Replies can quote mail or files, and those never go to a search engine. */
export function earlierQuestions(messages: WireMessage[]): string[] {
  return messages
    .filter((m) => m.role === "user" && m.content.trim())
    .slice(0, -1)
    .slice(-3)
    .map((m) => m.content.trim().slice(0, 300));
}

export const REWRITE_RULE =
  "Turn the last message into one web search query that makes sense on its own, using the earlier messages only to work out what it refers to. Keep its language. Leave out personal details. Reply with the query only. If it is not something to look up on the web, reply NONE.";

/** Cleans up what the engine wrote. Returns null for "nothing to search". */
export function readRewrite(raw: string): string | null {
  const line = raw.replace(/<think>[\s\S]*?<\/think>/g, "").trim().split("\n")[0].replace(/^(?:query|search)\s*:\s*/i, "").replace(/^["'`]+|["'`.]+$/g, "").trim();
  return !line || /^none$/i.test(line) ? null : line.slice(0, 200);
}

// ---------------------------------------------------------------- working things out

/** Maths, accounts, law and data: worth the stronger engine and a steadier hand. */
export function needsWorking(text: string): boolean {
  return (
    /\d\s*[+*×÷^=]\s*\d|\d\s+[-/]\s+\d|\d\s*%\s*(?:of|on)\b/.test(text) ||
    /\b(calculate|compute|solve|derive|prove|integrate|differentiate|probability|equation|journal entr(?:y|ies)|ledger|trial balance|balance sheet|cash flow|depreciation|amorti[sz]ation|break[- ]?even|variance|standard deviation|regression|npv|irr|emi|compound interest|simple interest|gst|income tax|tds|capital gains?|ind as|ifrs|ratio analysis|working capital|sql query|stack trace|numericals?)\b/i.test(text)
  );
}

export const WORKING_RULE =
  "This one has to be right. Write down what is given, work through it step by step, and check the result another way before you state it. If a figure, rate or rule is missing or may have changed, say which one you assumed. Show the final answer clearly.";

// ---------------------------------------------------------------- fitting

/** Newest first, so an old file never pushes out the current question. */
export function fitMessages(messages: WireMessage[], maxChars: number, maxFile: number): { role: string; text: string; images: string[] }[] {
  let left = maxChars;
  const out: { role: string; text: string; images: string[] }[] = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    const last = i === messages.length - 1;
    const own = String(m.content || "");
    if (!last && own.length > left) break;
    left -= own.length;
    let files = "";
    for (const a of m.attachments || []) {
      if (a.kind === "image" || !a.textContent) continue;
      const room = Math.min(maxFile, Math.max(0, left));
      if (room < 200) {
        files += `\n\n[Attached File: ${a.name}: not included, there was no room. Say so if it matters.]`;
        continue;
      }
      const part = a.textContent.slice(0, room);
      left -= part.length;
      const cut = part.length < a.textContent.length ? `\n[The file goes on. You were given the first ${part.length} of ${a.textContent.length} characters. Say so if the answer may be in the rest.]` : "";
      files += `\n\n[Attached File: ${a.name}]\n${part}${cut}`;
    }
    out.unshift({ role: m.role, text: `${own}${files}`.trim(), images: (m.attachments || []).flatMap((a) => (a.kind === "image" && a.dataUrl ? [a.dataUrl] : [])) });
  }
  return out;
}

// ---------------------------------------------------------------- streaming

export type Piece = { type: "token" | "reasoning"; text: string };

/** Separates <think> parts, also when a tag arrives split over two chunks. */
export class ThinkSplitter {
  private held = "";
  private thinking = false;

  push(text: string): Piece[] {
    let rest = this.held + text;
    this.held = "";
    const out: Piece[] = [];
    while (rest) {
      const tag = this.thinking ? "</think>" : "<think>";
      const type = this.thinking ? "reasoning" : "token";
      const at = rest.indexOf(tag);
      if (at >= 0) {
        if (at > 0) out.push({ type, text: rest.slice(0, at) });
        this.thinking = !this.thinking;
        rest = rest.slice(at + tag.length);
        continue;
      }
      let keep = Math.min(tag.length - 1, rest.length);
      while (keep > 0 && !rest.endsWith(tag.slice(0, keep))) keep--;
      if (rest.length > keep) out.push({ type, text: rest.slice(0, rest.length - keep) });
      this.held = keep ? rest.slice(rest.length - keep) : "";
      break;
    }
    return out;
  }

  end(): Piece[] {
    const text = this.held;
    this.held = "";
    return text ? [{ type: this.thinking ? "reasoning" : "token", text }] : [];
  }
}

export const CONTINUE_RULE =
  "Your reply was cut off. Carry on from the exact character where it stopped. Do not repeat anything, do not apologise or comment, and do not open a new code block if you were inside one.";

/** Engines often repeat the last few words, or reopen the code block, when they carry on. */
export function trimSeam(before: string, next: string): string {
  let text = next;
  const insideCode = (before.match(/```/g) || []).length % 2 === 1;
  if (insideCode || /<forge_artifact[^>]*>(?![\s\S]*<\/forge_artifact>)/.test(before)) text = text.replace(/^\s*```[a-z]*\n/i, "");
  for (let n = Math.min(before.length, text.length, 400); n >= 8; n--) if (before.endsWith(text.slice(0, n))) return text.slice(n);
  return text;
}

export type Ended = "complete" | "length" | "broken";
type Json = Record<string, unknown>;

/** Reads one engine's stream. "broken" means it stopped without saying it was finished. */
export async function readEngine(body: ReadableStream<Uint8Array>, onPiece: (p: Piece) => void, firstMs: number, idleMs: number): Promise<Ended> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const split = new ThinkSplitter();
  let buffer = "";
  let ended: Ended = "broken";
  let heard = false;

  const line = (raw: string) => {
    const s = raw.trim();
    if (!s.startsWith("data:")) return;
    const data = s.slice(5).trim();
    if (data === "[DONE]") {
      if (ended === "broken") ended = "complete";
      return;
    }
    let parsed: Json;
    try {
      parsed = JSON.parse(data);
    } catch {
      return;
    }
    if (parsed.error) throw new Error("engine error");
    const choice = (parsed.choices as Json[] | undefined)?.[0];
    const delta = choice?.delta as Json | undefined;
    const why = delta && (delta.reasoning_content || delta.reasoning);
    if (typeof why === "string" && why) onPiece({ type: "reasoning", text: why });
    if (typeof delta?.content === "string" && delta.content) split.push(delta.content).forEach(onPiece);
    if (choice?.finish_reason === "error") throw new Error("engine error");
    if (choice?.finish_reason) ended = choice.finish_reason === "length" ? "length" : "complete";
  };

  try {
    while (true) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const wait = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("silent")), heard ? idleMs : firstMs); });
      const { value, done } = await Promise.race([reader.read(), wait]).finally(() => clearTimeout(timer));
      if (done) break;
      heard = true;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      lines.forEach(line);
    }
    if (buffer) line(buffer);
  } catch {
    ended = "broken";
  } finally {
    reader.cancel().catch(() => {});
  }
  split.end().forEach(onPiece);
  return ended;
}

/**
 * Keeps going until there is a whole answer: carries on when the length limit is hit, and hands over to the
 * next engine when one fails, goes silent or says nothing. Returns false when the reply is missing its end.
 */
export async function writeAnswer<E>(
  engines: E[],
  open: (engine: E, soFar: string) => Promise<ReadableStream<Uint8Array> | null>,
  emit: (p: Piece, engine: E) => void,
  opts: { carryOn: boolean; firstMs: number; idleMs: number; stopped: () => boolean }
): Promise<{ text: string; whole: boolean }> {
  let text = "";
  let extra = 0;
  for (let i = 0; i < engines.length && !opts.stopped(); ) {
    const body = await open(engines[i], text);
    if (!body) {
      i++;
      continue;
    }
    const before = text;
    // The start of a continuation waits until there is enough of it to spot repeated words.
    let seam: string | null = before ? "" : null;
    const say = (t: string) => {
      if (!t) return;
      text += t;
      emit({ type: "token", text: t }, engines[i]);
    };
    const flush = () => {
      if (seam === null) return;
      const t = trimSeam(before, seam);
      seam = null;
      say(t);
    };
    const ended = await readEngine(body, (p) => {
      if (p.type === "reasoning") return emit(p, engines[i]);
      if (seam === null) return say(p.text);
      seam += p.text;
      if (seam.length > 420) flush();
    }, opts.firstMs, opts.idleMs);
    flush();

    const wrote = text.length > before.length;
    if (ended === "complete" && text.trim()) return { text, whole: true };
    if (ended === "length" && !opts.carryOn && text.trim()) return { text, whole: true };
    if (ended === "length" && wrote && extra < 3) {
      extra++;
      continue;
    }
    if (ended === "length" && wrote) return { text, whole: false };
    // Voice replies are short: better to speak what arrived than to splice two engines together.
    if (!opts.carryOn && text.trim()) return { text, whole: true };
    i++;
  }
  return { text, whole: false };
}
