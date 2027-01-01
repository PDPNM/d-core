import { NextRequest, NextResponse } from "next/server";
import { claudeKey } from "@/lib/claude";
import { geminiKey } from "@/lib/models";
import { openaiKey } from "@/lib/openai";
import { isR2Configured } from "@/lib/r2Storage";
import { fromOwnPage, verifyRequestAuth } from "@/lib/security";
import { plansOn } from "@/lib/usage";
import type { CloudHealth } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Says what works, never which outside service or limit is behind it: that would help an attacker.
export async function GET(req: NextRequest) {
  const auth = fromOwnPage(req) ? await verifyRequestAuth(req) : null;
  if (!auth?.ok) return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });

  const on = (...names: string[]) => names.some((n) => Boolean((process.env[n] || "").trim()));
  const claude = plansOn() && Boolean(claudeKey());
  const health: CloudHealth = {
    fast: claude || on("GROQ_API_KEY", "DEEPSEEK_API_KEY"),
    strong: claude || Boolean(geminiKey()) || on("DEEPSEEK_API_KEY"),
    seeing: claude || Boolean(geminiKey()) || on("OPENROUTER_API_KEY"),
    voice: on("GEMINI_API_KEY", "GROQ_API_KEY"),
    search: on("SERPER_API_KEY", "TAVILY_API_KEY", "FIRECRAWL_API_KEY"),
    pictures: (plansOn() && Boolean(openaiKey())) || on("CLOUDFLARE_API_TOKEN", "FAL_KEY", "POLLINATIONS_API_KEY"),
    saving: isR2Configured(),
  };
  return NextResponse.json(health, { headers: { "Cache-Control": "private, no-store" } });
}
