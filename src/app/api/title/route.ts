import { NextRequest, NextResponse } from "next/server";
import { protectApiRoute } from "@/lib/security";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "title", 30);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const { prompt } = (await req.json()) as { prompt?: string };
    const clean = String(prompt || "").trim().slice(0, 400);
    if (!clean) return NextResponse.json({ title: "New Chat" });
    const fallback = clean.replace(/\s+/g, " ").split(" ").slice(0, 5).join(" ").slice(0, 46);

    const provider = process.env.GROQ_API_KEY
      ? {
          url: "https://api.groq.com/openai/v1/chat/completions",
          key: process.env.GROQ_API_KEY.trim(),
          model: process.env.GROQ_FAST_MODEL || "llama-3.3-70b-versatile",
        }
      : process.env.GEMINI_API_KEY
      ? {
          url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
          key: process.env.GEMINI_API_KEY.trim(),
          model: process.env.GEMINI_FAST_MODEL || "gemini-3.5-flash-lite",
        }
      : process.env.DEEPSEEK_API_KEY
      ? {
          url: "https://api.deepseek.com/chat/completions",
          key: process.env.DEEPSEEK_API_KEY.trim(),
          model: process.env.DEEPSEEK_FAST_MODEL || "deepseek-chat",
        }
      : null;

    if (!provider) return NextResponse.json({ title: fallback || "New Chat" });

    const res = await fetch(provider.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${provider.key}`,
      },
      body: JSON.stringify({
        model: provider.model,
        messages: [
          {
            role: "system",
            content:
              "Generate a crisp 3 to 5 word title summarizing the user's message. Output ONLY the plain title, no quotes, no punctuation at the end.",
          },
          { role: "user", content: clean },
        ],
        max_tokens: 24,
        temperature: 0.3,
      }),
    });

    if (!res.ok) return NextResponse.json({ title: fallback || "New Chat" });
    const data = await res.json();
    const rawTitle = String(data?.choices?.[0]?.message?.content || "")
      .replace(/^["'\s]+|["'\s.]+$/g, "")
      .slice(0, 52);

    return NextResponse.json({ title: rawTitle || fallback || "New Chat" });
  } catch {
    return NextResponse.json({ title: "New Chat" });
  }
}
