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

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2800);
  try {
    const expireTime = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1alpha/auth_tokens?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uses: 1,
          expireTime,
        }),
      }
    );
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json();
      if (data?.name) {
        return NextResponse.json({
          available: true,
          token: data.name,
          primaryModel: "models/gemini-4-live",
          fallbackModel: "models/gemini-live-1",
        });
      }
    }
    return NextResponse.json({ available: false });
  } catch {
    clearTimeout(timer);
    return NextResponse.json({ available: false });
  }
}
