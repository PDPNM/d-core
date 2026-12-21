import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const { prompt } = (await req.json()) as { prompt?: string };
    const clean = (prompt || "").trim().slice(0, 300);
    if (!clean) return NextResponse.json({ title: "New Chat" });

    const groqKey = (process.env.GROQ_API_KEY || "").trim();
    const geminiKey = (process.env.GEMINI_API_KEY || "").trim();

    if (groqKey) {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${groqKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "openai/gpt-oss-20b",
          max_tokens: 24,
          temperature: 0.2,
          messages: [
            {
              role: "system",
              content: "Return ONLY a concise 3 to 5 word title for this chat. No quotes, no markdown, no trailing punctuation.",
            },
            { role: "user", content: clean },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const raw = String(data?.choices?.[0]?.message?.content || "")
          .replace(/["'`*#]/g, "")
          .trim()
          .slice(0, 52);
        if (raw) return NextResponse.json({ title: raw });
      }
    }

    if (geminiKey) {
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${geminiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gemini-3.5-flash-lite",
          max_tokens: 24,
          messages: [
            {
              role: "system",
              content: "Return ONLY a concise 3 to 5 word title for this chat. No quotes, no punctuation.",
            },
            { role: "user", content: clean },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const raw = String(data?.choices?.[0]?.message?.content || "")
          .replace(/["'`*#]/g, "")
          .trim()
          .slice(0, 52);
        if (raw) return NextResponse.json({ title: raw });
      }
    }

    const fallback = clean.split(/\s+/).slice(0, 5).join(" ");
    return NextResponse.json({ title: fallback || "New Chat" });
  } catch {
    return NextResponse.json({ title: "New Chat" });
  }
}
