import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    groq: Boolean((process.env.GROQ_API_KEY || "").trim()),
    gemini: Boolean((process.env.GEMINI_API_KEY || "").trim()),
    openrouter: Boolean((process.env.OPENROUTER_API_KEY || "").trim()),
    serper: Boolean((process.env.SERPER_API_KEY || "").trim()),
    tavily: Boolean((process.env.TAVILY_API_KEY || "").trim()),
    firecrawl: Boolean((process.env.FIRECRAWL_API_KEY || "").trim()),
    serpapi: Boolean((process.env.SERPAPI_API_KEY || "").trim()),
    cloudflare: Boolean(
      (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim() &&
        (process.env.CLOUDFLARE_API_TOKEN || "").trim()
    ),
    pollinations: Boolean((process.env.POLLINATIONS_API_KEY || "").trim()),
    elevenlabs: Boolean((process.env.ELEVENLABS_API_KEY || "").trim()),
  });
}
