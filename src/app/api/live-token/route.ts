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
    return NextResponse.json({ available: false, reason: "GEMINI_API_KEY not configured" });
  }

  try {
    const expireTime = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1alpha/auth_tokens?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uses: 1,
          expireTime,
        }),
      }
    );

    if (res.ok) {
      const data = await res.json();
      if (data?.name) {
        return NextResponse.json({
          available: true,
          token: data.name,
          isEphemeral: true,
          primaryModel: "models/gemini-2.5-flash-native-audio-preview-09-2025",
          fallbackModel: "models/gemini-2.0-flash-live-001",
        });
      }
    }

    return NextResponse.json({
      available: false,
      reason: "Live ephemeral token unavailable; using Grounded Jarvis Voice automatically.",
    });
  } catch {
    return NextResponse.json({
      available: false,
      reason: "Live token request failed; using Grounded Jarvis Voice.",
    });
  }
}
