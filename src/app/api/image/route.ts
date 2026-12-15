import { verifyAllowedRequest } from "@/lib/authGuard";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const authCheck = await verifyAllowedRequest(req);
    if (!authCheck.allowed) {
      return NextResponse.json({ error: authCheck.reason || "Unauthorized" }, { status: 403 });
    }
    const { prompt } = (await req.json()) as { prompt?: string };
    if (!prompt?.trim()) {
      return NextResponse.json({ error: "Please provide an image prompt after /img." }, { status: 400 });
    }

    const lemonadeBase = (process.env.LEMONADE_BASE_URL || "").replace(/\/$/, "");
    const lemonadeKey = process.env.LEMONADE_API_KEY || "";
    const imageModel = process.env.LEMONADE_IMAGE_MODEL || "SDXL-Turbo";

    if (!lemonadeBase || lemonadeBase.includes("your-laptop")) {
      return NextResponse.json(
        {
          error:
            "Local GPU bridge (LEMONADE_BASE_URL) is not configured yet. Connect Tailscale Funnel to generate free local SDXL-Turbo images.",
        },
        { status: 503 }
      );
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (lemonadeKey) headers["Authorization"] = `Bearer ${lemonadeKey}`;

    const res = await fetch(`${lemonadeBase}/v1/images/generations`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: imageModel,
        prompt: prompt.trim(),
        size: "512x512",
        n: 1,
        response_format: "b64_json",
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        {
          error: `Local SDXL-Turbo unreachable or busy (${res.status}). Make sure your laptop is awake and Lemonade Server is running. Details: ${errText.slice(0, 180)}`,
        },
        { status: 502 }
      );
    }

    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    const directUrl = data?.data?.[0]?.url;

    if (!b64 && !directUrl) {
      return NextResponse.json({ error: "No image data returned from Lemonade." }, { status: 502 });
    }

    return NextResponse.json({
      imageUrl: b64 ? `data:image/png;base64,${b64}` : directUrl,
      model: imageModel,
      resolution: "512x512",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to connect to laptop GPU";
    return NextResponse.json(
      { error: `Laptop GPU offline or timed out: ${message}` },
      { status: 503 }
    );
  }
}
