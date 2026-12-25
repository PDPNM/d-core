import { NextRequest, NextResponse } from "next/server";
import { protectApiRoute } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "forge-heal", 15);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const { title, type, code, errorMessage } = (await req.json()) as {
      title?: string;
      type?: string;
      code?: string;
      errorMessage?: string;
    };

    if (!code || !errorMessage) {
      return NextResponse.json({ error: "Missing code or runtime error details." }, { status: 400 });
    }

    const providers = [
      process.env.DEEPSEEK_API_KEY
        ? {
            url: "https://api.deepseek.com/chat/completions",
            key: process.env.DEEPSEEK_API_KEY.trim(),
            model: process.env.DEEPSEEK_FAST_MODEL || "deepseek-chat",
          }
        : null,
      process.env.GEMINI_API_KEY
        ? {
            url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
            key: process.env.GEMINI_API_KEY.trim(),
            model: process.env.GEMINI_FAST_MODEL || "gemini-2.5-flash",
          }
        : null,
      process.env.GROQ_API_KEY
        ? {
            url: "https://api.groq.com/openai/v1/chat/completions",
            key: process.env.GROQ_API_KEY.trim(),
            model: process.env.GROQ_FAST_MODEL || "llama-3.3-70b-versatile",
          }
        : null,
      process.env.OPENROUTER_API_KEY
        ? {
            url: "https://openrouter.ai/api/v1/chat/completions",
            key: process.env.OPENROUTER_API_KEY.trim(),
            model: process.env.OPENROUTER_FAST_MODEL || "openrouter/free",
          }
        : null,
    ].filter((p): p is { url: string; key: string; model: string } => p !== null);

    if (providers.length === 0) {
      return NextResponse.json({ error: "No AI provider configured for Auto-Heal." }, { status: 400 });
    }

    const systemPrompt =
      "You are an expert frontend & Three.js WebGL debugger. Fix the exact runtime error in the provided artifact code. Return ONLY the complete, runnable, fixed code with NO markdown fences and NO explanation.";

    const userPrompt = `Artifact: ${title || "Preview"} (type: ${type || "html"})\nRuntime Error Captured in Sandbox:\n${errorMessage.slice(
      0,
      1200
    )}\n\nBroken Code:\n${code.slice(0, 28000)}\n\nReturn the complete fixed code only:`;

    for (const p of providers) {
      try {
        const res = await fetch(p.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${p.key}`,
          },
          body: JSON.stringify({
            model: p.model,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
            temperature: 0.2,
            max_tokens: 8192,
          }),
        });

        if (!res.ok) continue;
        const data = await res.json();
        let fixed = String(data?.choices?.[0]?.message?.content || "").trim();
        fixed = fixed.replace(/^```[a-zA-Z]*\s*\n?/, "").replace(/\n?```\s*$/, "").trim();

        if (fixed.length > 20) {
          return NextResponse.json({ fixedCode: fixed, model: p.model });
        }
      } catch {
        // try next
      }
    }

    return NextResponse.json({ error: "Auto-Heal could not patch the code right now." }, { status: 502 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Auto-Heal failed." },
      { status: 500 }
    );
  }
}
