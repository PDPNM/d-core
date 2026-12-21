import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const groqKey = process.env.GROQ_API_KEY || "";
  const geminiKey = process.env.GEMINI_API_KEY || "";
  const openRouterKey = process.env.OPENROUTER_API_KEY || "";
  const cfAccount = process.env.CLOUDFLARE_ACCOUNT_ID || "";
  const cfToken = process.env.CLOUDFLARE_API_TOKEN || "";
  const pollinationsKey = process.env.POLLINATIONS_API_KEY || "";
  const serperKey = process.env.SERPER_API_KEY || "";
  const tavilyKey = process.env.TAVILY_API_KEY || "";
  const firecrawlKey = process.env.FIRECRAWL_API_KEY || "";
  const serpApiKey = process.env.SERPAPI_API_KEY || "";

  return NextResponse.json({
    groqConfigured: Boolean(groqKey && !groqKey.includes("your_groq")),
    groqModel: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
    geminiConfigured: Boolean(geminiKey && !geminiKey.includes("your_gemini")),
    geminiModel: process.env.GEMINI_MODEL || "gemini-3.8-flash",
    geminiProModel: process.env.GEMINI_PRO_MODEL || "gemini-4-hydrogen",
    openRouterConfigured: Boolean(openRouterKey && !openRouterKey.includes("your_openrouter")),
    cloudflareConfigured: Boolean(
      cfAccount && cfToken && !cfAccount.includes("your_cloudflare")
    ),
    pollinationsConfigured: Boolean(
      pollinationsKey && !pollinationsKey.includes("your_pollinations")
    ),
    serperConfigured: Boolean(serperKey),
    tavilyConfigured: Boolean(tavilyKey),
    firecrawlConfigured: Boolean(firecrawlKey),
    serpApiConfigured: Boolean(serpApiKey),
    checkedAt: new Date().toISOString(),
  });
}
