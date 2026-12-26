import { NextRequest, NextResponse } from "next/server";
import { protectApiRoute } from "@/lib/security";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "live-token", 15);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return NextResponse.json({ available: false });
  }

  const expireTime = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();

  // Mint ephemeral token for browser WebSocket Live API (try v1alpha -> v1beta)
  const endpoints = [
    {
      url: `https://generativelanguage.googleapis.com/v1alpha/auth_tokens?key=${encodeURIComponent(apiKey)}`,
      wsBase:
        "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained",
    },
    {
      url: `https://generativelanguage.googleapis.com/v1beta/auth_tokens?key=${encodeURIComponent(apiKey)}`,
      wsBase:
        "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained",
    },
  ];

  for (const ep of endpoints) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2800);
    try {
      const res = await fetch(ep.url, {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uses: 1,
          expireTime,
          newSessionExpireTime,
        }),
      });
      clearTimeout(timer);

      if (res.ok) {
        const data = await res.json();
        if (data?.name) {
          return NextResponse.json({
            available: true,
            token: data.name,
            wsBase: ep.wsBase,
            primaryModel: "models/gemini-live-1",
            fallbackModel: "models/gemini-4-live",
          });
        }
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return NextResponse.json({ available: false });
}
