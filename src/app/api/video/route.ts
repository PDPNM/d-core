import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

async function discoverVideoModels(): Promise<string[]> {
  try {
    const res = await fetch("https://gen.pollinations.ai/v1/models", { cache: "no-store" });
    if (!res.ok) return [];
    const json = await res.json();
    const list = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
    const videoIds: string[] = [];
    for (const item of list) {
      const id = String(item?.id || item?.name || "");
      const outMods: string[] = item?.output_modalities || item?.modalities || [];
      const isVideo =
        outMods.includes("video") ||
        item?.type === "video" ||
        /wan|seedance|veo|ltx|kling|video/i.test(id);
      if (id && isVideo) videoIds.push(id);
    }
    return videoIds;
  } catch {
    return [];
  }
}

export async function POST(req: NextRequest) {
  try {
    const { prompt, duration = 4, aspectRatio = "16:9" } = (await req.json()) as {
      prompt?: string;
      duration?: number;
      aspectRatio?: string;
    };

    if (!prompt?.trim()) {
      return NextResponse.json({ error: "Please describe the video scene." }, { status: 400 });
    }

    const apiKey = (process.env.POLLINATIONS_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "POLLINATIONS_API_KEY is missing in Vercel Environment Variables." },
        { status: 400 }
      );
    }

    const discovered = await discoverVideoModels();
    const candidates = Array.from(
      new Set(
        [
          ...discovered.filter((m) => /wan|seedance|ltx|flux/i.test(m)),
          ...discovered,
          "seedance",
          "wan",
          "ltx-2",
        ].filter(Boolean) as string[]
      )
    ).slice(0, 4);

    const errors: string[] = [];
    const encodedPrompt = encodeURIComponent(prompt.trim().slice(0, 1200));

    for (const candidateModel of candidates) {
      const urls = [
        `https://gen.pollinations.ai/video/${encodedPrompt}?model=${encodeURIComponent(
          candidateModel
        )}&duration=${duration}&aspectRatio=${encodeURIComponent(aspectRatio)}`,
        `https://gen.pollinations.ai/image/${encodedPrompt}?model=${encodeURIComponent(
          candidateModel
        )}&duration=${duration}&aspectRatio=${encodeURIComponent(aspectRatio)}`,
      ];

      for (const targetUrl of urls) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 52000);
          const res = await fetch(targetUrl, {
            method: "GET",
            headers: { Authorization: `Bearer ${apiKey}` },
            signal: controller.signal,
          });
          clearTimeout(timer);

          if (!res.ok) {
            const text = await res.text();
            errors.push(`${candidateModel} (${res.status}): ${text.slice(0, 140)}`);
            if (res.status === 402) {
              return NextResponse.json(
                {
                  error:
                    "Your Pollinations free credit/Quest balance is empty. Complete a quick Quest at enter.pollinations.ai to refill video credits.",
                },
                { status: 402 }
              );
            }
            continue;
          }

          const contentType = res.headers.get("content-type") || "video/mp4";
          if (contentType.includes("video/") || contentType.includes("application/octet-stream")) {
            const arr = await res.arrayBuffer();
            if (arr.byteLength < 1024) {
              errors.push(`${candidateModel}: returned empty stream`);
              continue;
            }
            const b64 = Buffer.from(arr).toString("base64");
            return NextResponse.json({
              videoUrl: `data:video/mp4;base64,${b64}`,
              model: `Pollinations · ${candidateModel}`,
              duration,
              aspectRatio,
            });
          } else if (contentType.includes("application/json")) {
            const json = await res.json();
            const url = json?.url || json?.data?.[0]?.url || json?.video_url;
            if (url) {
              return NextResponse.json({
                videoUrl: url,
                model: `Pollinations · ${candidateModel}`,
                duration,
                aspectRatio,
              });
            }
          }
        } catch (err) {
          errors.push(`${candidateModel}: ${err instanceof Error ? err.message : "Timeout"}`);
        }
      }
    }

    return NextResponse.json(
      {
        error: `Cloud video did not complete within 55s.\nTry a shorter scene description or check your Quest balance at enter.pollinations.ai.\nDetails: ${errors
          .slice(0, 3)
          .join(" | ")}`,
      },
      { status: 502 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Video generation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
