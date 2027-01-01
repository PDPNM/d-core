import { geminiKey, groqModel } from "./models";

export interface Engine { name: string; url: string; key: string; model: string }

/** The engines that have a key. `strong` puts the most careful one first. */
export function jsonEngines(strong = false): Engine[] {
  const key = (name: string) => (process.env[name] || "").trim();
  const google = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
  const gemini = (model: string) => ({ name: `gemini:${model}`, url: google, key: geminiKey(), model });
  const groq = { name: "groq", url: "https://api.groq.com/openai/v1/chat/completions", key: key("GROQ_API_KEY"), model: groqModel() };
  const fast = gemini(process.env.GEMINI_FAST_MODEL || "gemini-3.5-flash-lite");
  const open = { name: "openrouter", url: "https://openrouter.ai/api/v1/chat/completions", key: key("OPENROUTER_API_KEY"), model: process.env.OPENROUTER_FAST_MODEL || "openrouter/free" };
  const list = strong ? [gemini(process.env.GEMINI_SECOND_MODEL || "gemini-4-hydrogen"), groq, fast, open] : [groq, fast, open];
  return list.filter((e) => e.key);
}

/** The JSON in a reply, or null. */
export function readJson(text: string): unknown {
  try {
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
}

/** Asks for JSON, trying each engine in turn. `until` is a deadline in milliseconds since 1970. */
export async function askJson(engines: Engine[], system: string, user: string, maxTokens: number, until: number): Promise<{ data: unknown; engine: Engine } | null> {
  for (const engine of engines) {
    const left = until - Date.now();
    if (left < 3000) break;
    try {
      const res = await fetch(engine.url, {
        method: "POST",
        signal: AbortSignal.timeout(Math.min(left, 25000)),
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${engine.key}` },
        body: JSON.stringify({ model: engine.model, max_tokens: maxTokens, temperature: 0.2, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
      });
      if (!res.ok) continue;
      const text = String((await res.json())?.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "");
      return { data: JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)), engine };
    } catch {
      // try the next engine
    }
  }
  return null;
}
