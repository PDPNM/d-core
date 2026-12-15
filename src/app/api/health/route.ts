import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const lemonadeBase = (process.env.LEMONADE_BASE_URL || "").replace(/\/$/, "");
  const lemonadeKey = process.env.LEMONADE_API_KEY || "";
  const localModel = process.env.LEMONADE_CHAT_MODEL || "Qwen3.5-4B-GGUF-Q4_K_M";
  const imageModel = process.env.LEMONADE_IMAGE_MODEL || "SDXL-Turbo";
  const cloudConfigured = Boolean(
    process.env.OPENROUTER_API_KEY && !process.env.OPENROUTER_API_KEY.includes("your-key-here")
  );
  const tavilyConfigured = Boolean(process.env.TAVILY_API_KEY);
  const composioConfigured = Boolean(process.env.COMPOSIO_MCP_URL);

  let localOnline = false;
  let availableLocalModels: string[] = [];
  let latencyMs: number | null = null;
  let bridgeHost = "Not configured";

  if (lemonadeBase && !lemonadeBase.includes("your-laptop")) {
    try {
      bridgeHost = new URL(lemonadeBase).host;
    } catch {
      bridgeHost = lemonadeBase;
    }

    try {
      const started = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const headers: Record<string, string> = {};
      if (lemonadeKey) {
        headers["Authorization"] = `Bearer ${lemonadeKey}`;
      }
      const res = await fetch(`${lemonadeBase}/v1/models`, {
        method: "GET",
        headers,
        signal: controller.signal,
        cache: "no-store",
      });
      clearTimeout(timer);
      latencyMs = Date.now() - started;

      if (res.ok) {
        localOnline = true;
        const data = await res.json();
        if (Array.isArray(data?.data)) {
          availableLocalModels = data.data
            .map((m: { id?: string }) => m.id)
            .filter((id: string | undefined): id is string => Boolean(id));
        }
      }
    } catch {
      localOnline = false;
      latencyMs = null;
    }
  }

  return NextResponse.json({
    localOnline,
    localModel,
    imageModel,
    cloudConfigured,
    tavilyConfigured,
    webSearchReady: true,
    composioConfigured,
    vramCapGb: 6,
    availableLocalModels,
    latencyMs,
    bridgeHost,
    checkedAt: new Date().toISOString(),
  });
}
