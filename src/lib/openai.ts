import type { Meter } from "./cost";

/** OpenAI writes and checks code, and makes pictures. It never answers normal chat. Only for what is counted against a plan. */
export const OPENAI_CHAT = "https://api.openai.com/v1/chat/completions";
export const openaiKey = () => (process.env.OPENAI_API_KEY || "").trim();
export const gptModel = () => process.env.OPENAI_MODEL || "gpt-6.2-sol";
const imageModel = () => process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-flare";

interface GptUsage { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } }

export function countGpt(meter: Meter, engine: string, u: GptUsage) {
  const read = u.prompt_tokens_details?.cached_tokens ?? 0;
  meter.add(engine, { in: Math.max(0, (u.prompt_tokens ?? 0) - read), out: u.completion_tokens ?? 0, read });
}

/** Passes a streamed reply on and counts what it cost. The real number comes last, so a stopped reply is estimated high. */
export function countedStream(body: ReadableStream<Uint8Array>, meter: Meter, engine: string, asked: number): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let rest = "";
  let letters = 0;
  let counted = false;
  const guess = () => {
    if (counted) return;
    counted = true;
    meter.add(engine, { in: asked, out: Math.ceil(letters / 2) + 2000 });
  };
  const look = (text: string) => {
    const lines = (rest + text).split("\n");
    rest = lines.pop() ?? "";
    for (const l of lines) {
      if (!l.startsWith("data: {")) continue;
      try {
        const d = JSON.parse(l.slice(6));
        letters += String(d.choices?.[0]?.delta?.content ?? "").length;
        if (d.usage && !counted) {
          counted = true;
          countGpt(meter, engine, d.usage);
        }
      } catch {
        // not a complete line of data
      }
    }
  };
  return new ReadableStream<Uint8Array>({
    async pull(out) {
      try {
        const { value, done } = await reader.read();
        if (done) {
          look("\n");
          guess();
          return out.close();
        }
        look(dec.decode(value, { stream: true }));
        out.enqueue(value);
      } catch (e) {
        guess();
        out.error(e);
      }
    },
    async cancel() {
      guess();
      await reader.cancel().catch(() => {});
    },
  });
}

/** What is set aside for one picture, in millionths of a dollar. A usual one costs about 14,000. */
export const IMAGE_HOLD = 20000;
/** Changing a photo also costs for reading it. */
export const EDIT_HOLD = 60000;

export type Picture = { image: Buffer; cost: number } | { declined: true } | null;

/** One picture. Null when the service is down, so the free ones can step in. */
export const paintPicture = (prompt: string) =>
  askPicture("generations", { "Content-Type": "application/json" }, JSON.stringify({ model: imageModel(), prompt, size: "1024x1024", quality: "medium", output_format: "jpeg", n: 1 }), IMAGE_HOLD);

export type Shape = "1024x1024" | "1536x1024" | "1024x1536";
/** Changes the first photo. Others are only looked at. */
export function editPicture(asked: string, photos: { type: string; data: Buffer }[], size: Shape): Promise<Picture> {
  const form = new FormData();
  form.set("model", imageModel());
  form.set("prompt", `Edit the first photo as asked. Change only what is asked and keep everything else the same, above all faces, bodies and skin tone. Never undress or sexualise anyone.\n\nAsked: ${asked}`);
  form.set("size", size);
  form.set("quality", "medium");
  form.set("output_format", "jpeg");
  form.set("n", "1");
  photos.forEach((p, i) => form.append("image[]", new Blob([new Uint8Array(p.data)], { type: p.type }), `photo${i + 1}.${p.type.split("/")[1]}`));
  return askPicture("edits", {}, form, EDIT_HOLD);
}

async function askPicture(what: "generations" | "edits", headers: Record<string, string>, body: BodyInit, hold: number): Promise<Picture> {
  try {
    const res = await fetch(`https://api.openai.com/v1/images/${what}`, {
      method: "POST",
      signal: AbortSignal.timeout(55000),
      headers: { ...headers, Authorization: `Bearer ${openaiKey()}` },
      body,
    });
    const data = await res.json().catch(() => null);
    // A declined request must not be handed to a service with weaker rules.
    if (!res.ok) return /moderation|safety|content_policy/i.test(`${data?.error?.code} ${data?.error?.message}`) ? { declined: true } : null;
    const b64 = data?.data?.[0]?.b64_json;
    if (typeof b64 !== "string") return null;
    const u = data.usage;
    return { image: Buffer.from(b64, "base64"), cost: u ? Math.ceil((u.input_tokens ?? 0) * 8 + (u.output_tokens ?? 0) * 30) : hold };
  } catch {
    return null;
  }
}
