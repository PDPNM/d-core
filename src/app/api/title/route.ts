import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function heuristicTitle(userMessage: string): string {
  const cleaned = userMessage
    .replace(/^\/(img|video|voice)\s+/i, "")
    .replace(/```[\s\S]*?```/g, "code")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[^\w\s:+/-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "New chat";
  const words = cleaned.split(" ").slice(0, 5).join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export async function POST(req: NextRequest) {
  try {
    const { userMessage = "", assistantMessage = "" } = (await req.json()) as {
      userMessage?: string;
      assistantMessage?: string;
    };

    const fallback = heuristicTitle(userMessage);
    const groqKey = (process.env.GROQ_API_KEY || "").trim();

    if (groqKey && !groqKey.includes("your_groq")) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 3000);
        const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${groqKey}`,
          },
          body: JSON.stringify({
            model: "openai/gpt-oss-20b",
            messages: [
              {
                role: "system",
                content: "Return only a crisp 3 to 5 word title. No quotes or trailing punctuation.",
              },
              {
                role: "user",
                content: `User: ${userMessage.slice(0, 260)}\nAssistant: ${assistantMessage.slice(
                  0,
                  260
                )}`,
              },
            ],
            temperature: 0.3,
            max_tokens: 24,
          }),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (res.ok) {
          const data = await res.json();
          const raw = (data?.choices?.[0]?.message?.content || "")
            .replace(/^["'\s#*]+|["'\s.?!]+$/g, "")
            .trim();
          if (raw && raw.length >= 3 && raw.length <= 48) {
            return NextResponse.json({ title: raw });
          }
        }
      } catch {
        // fall through cleanly
      }
    }

    return NextResponse.json({ title: fallback });
  } catch {
    return NextResponse.json({ title: "New chat" });
  }
}
