/** Groq stopped serving these to free accounts on 16 Aug 2026. */
const RETIRED = /^llama-3\.(1-8b|3-70b)/;

export function groqModel(): string {
  const set = (process.env.GROQ_FAST_MODEL || "").trim();
  return set && !RETIRED.test(set) ? set : "openai/gpt-oss-120b";
}
