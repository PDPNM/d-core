import { NextRequest, NextResponse } from "next/server";
import { verifyRequestAuth } from "@/lib/security";
import { isR2Configured } from "@/lib/r2Storage";
import type { CloudHealth } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  // Which services are configured is only for signed-in, allowed users.
  if (!(await verifyRequestAuth(req)).ok) return NextResponse.json({ ok: true });

  const health: CloudHealth = {
    ok: true,
    providers: {
      deepseek: Boolean(process.env.DEEPSEEK_API_KEY),
      gemini: Boolean(process.env.GEMINI_API_KEY),
      groq: Boolean(process.env.GROQ_API_KEY),
      openrouter: Boolean(process.env.OPENROUTER_API_KEY),
    },
    search: {
      serper: Boolean(process.env.SERPER_API_KEY),
      tavily: Boolean(process.env.TAVILY_API_KEY),
      firecrawl: Boolean(process.env.FIRECRAWL_API_KEY),
      serpapi: Boolean(process.env.SERPAPI_API_KEY),
    },
    media: {
      cloudflareFlux: Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN),
      fal: Boolean(process.env.FAL_KEY),
      pollinations: Boolean(process.env.POLLINATIONS_API_KEY),
      r2Storage: isR2Configured(),
    },
    security: {
      supabaseAuth: Boolean(
        process.env.NEXT_PUBLIC_SUPABASE_URL &&
          (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
      ),
      upstashRateLimit: Boolean(
        process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
      ),
    },
    voice: {
      geminiLive: Boolean(process.env.GEMINI_API_KEY),
      groqVoice: Boolean(process.env.GROQ_API_KEY),
      elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY),
    },
  };

  return NextResponse.json(health);
}
