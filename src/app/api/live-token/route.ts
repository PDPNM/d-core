import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST() {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error: "GEMINI_API_KEY is not configured in Vercel Environment Variables.",
        fallbackRecommended: true,
      },
      { status: 503 }
    );
  }

  try {
    const now = Date.now();
    const expireTime = new Date(now + 30 * 60 * 1000).toISOString();
    const newSessionExpireTime = new Date(now + 2 * 60 * 1000).toISOString();

    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/auth_tokens",
      {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          uses: 2,
          expireTime,
          newSessionExpireTime,
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return NextResponse.json(
        {
          error: `Gemini ephemeral token error (${res.status}): ${errText.slice(0, 220)}`,
          fallbackRecommended: true,
        },
        { status: 502 }
      );
    }

    const data = await res.json();
    const token = String(data?.name || "");
    if (!token) {
      return NextResponse.json(
        { error: "Gemini returned an empty ephemeral token.", fallbackRecommended: true },
        { status: 502 }
      );
    }

    return NextResponse.json({
      token,
      model: "models/gemini-4-live",
      fallbackModel: "models/gemini-3.8-live",
      wsUrl: `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(
        token
      )}`,
      expireTime,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to mint Live API token",
        fallbackRecommended: true,
      },
      { status: 500 }
    );
  }
}
