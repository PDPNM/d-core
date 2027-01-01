/** Groq stopped serving these to free accounts on 16 Aug 2026. */
const RETIRED = /^llama-3\.(1-8b|3-70b)/;

export function groqModel(): string {
  const set = (process.env.GROQ_FAST_MODEL || "").trim();
  return set && !RETIRED.test(set) ? set : "openai/gpt-oss-120b";
}

/** Gemini only fills in while there is no Claude key. With plans on it writes nothing; it is then used for speech alone. */
export function geminiKey(): string {
  const claude = process.env.PLANS_ENABLED === "true" && (process.env.ANTHROPIC_API_KEY || "").trim();
  return claude ? "" : (process.env.GEMINI_API_KEY || "").trim();
}
