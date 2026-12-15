import { verifyAllowedRequest } from "@/lib/authGuard";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function heuristicTitle(userMessage: string): string {
  const cleaned = userMessage
    .replace(/^\/img\s+/i, "Image: ")
    .replace(/```[\s\S]*?```/g, "code snippet")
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
    const authCheck = await verifyAllowedRequest(req);
    if (!authCheck.allowed) {
      return NextResponse.json({ error: authCheck.reason || "Unauthorized" }, { status: 403 });
    }
    const { userMessage = "", assistantMessage = "" } = (await req.json()) as {
      userMessage?: string;
      assistantMessage?: string;
    };

    const fallback = heuristicTitle(userMessage);
    const openRouterKey = process.env.OPENROUTER_API_KEY || "";
    const lemonadeBase = (process.env.LEMONADE_BASE_URL || "").replace(/\/$/, "");
    const lemonadeKey = process.env.LEMONADE_API_KEY || "";
    const lemonadeChatModel = process.env.LEMONADE_CHAT_MODEL || "Qwen3.5-4B-GGUF-Q4_K_M";

    const prompt = `Write a concise 3 to 5 word title (no quotes, no punctuation at the end) summarizing this chat:\nUser: ${userMessage.slice(
      0,
      300
    )}\nAssistant: ${assistantMessage.slice(0, 300)}`;

    // Try fast local model first if configured, then OpenRouter free
    if (lemonadeBase && !lemonadeBase.includes("your-laptop")) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 2500);
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (lemonadeKey) headers["Authorization"] = `Bearer ${lemonadeKey}`;
        const res = await fetch(`${lemonadeBase}/v1/chat/completions`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            model: lemonadeChatModel,
            messages: [
              { role: "system", content: "Return only a crisp 3-5 word title. No quotes." },
              { role: "user", content: prompt },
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
            .replace(/<think>[\s\S]*?<\/think>/gi, "")
            .replace(/^["'\s#*]+|["'\s.?!]+$/g, "")
            .trim();
          if (raw && raw.length >= 3 && raw.length <= 52) {
            return NextResponse.json({ title: raw });
          }
        }
      } catch {
        // fall through
      }
    }

    if (openRouterKey && !openRouterKey.includes("your-key-here")) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 3000);
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${openRouterKey}`,
            "HTTP-Referer": "https://v-core.vercel.app",
            "X-Title": "V.I.R.U.S. Title Generator",
          },
          body: JSON.stringify({
            model: process.env.OPENROUTER_FREE_MODEL || "openrouter/free",
            messages: [
              { role: "system", content: "Return only a crisp 3-5 word title. No quotes." },
              { role: "user", content: prompt },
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
            .replace(/<think>[\s\S]*?<\/think>/gi, "")
            .replace(/^["'\s#*]+|["'\s.?!]+$/g, "")
            .trim();
          if (raw && raw.length >= 3 && raw.length <= 52) {
            return NextResponse.json({ title: raw });
          }
        }
      } catch {
        // fall back cleanly
      }
    }

    return NextResponse.json({ title: fallback });
  } catch {
    return NextResponse.json({ title: "New chat" });
  }
}
