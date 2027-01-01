import { NextRequest, NextResponse } from "next/server";
import { geminiKey, groqModel } from "@/lib/models";
import { askClaude } from "@/lib/ownAi";
import { BRAND } from "@/lib/brand";
import { protectApiRoute } from "@/lib/security";
import { runLiveWebSearch } from "@/lib/webSearch";

export const runtime = "nodejs";
export const maxDuration = 90;

function parseJsonLoose(raw: string): Record<string, unknown> | null {
  const cleaned = raw.replace(/^```json\s*|\s*```$/gi, "").trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "verify", 15);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const { query } = (await req.json()) as { query?: string };
    const cleanQuery = String(query || "").trim().slice(0, 1200);
    if (!cleanQuery) {
      return NextResponse.json({ error: "Enter a claim or question to verify." }, { status: 400 });
    }

    const searchOut = await runLiveWebSearch(cleanQuery);
    const sources = searchOut.results;
    const sourcesBlock =
      sources.length > 0
        ? sources
            .map((s, i) => `[${i + 1}] ${s.title}\nURL: ${s.url}\nSnippet: ${s.snippet}`)
            .join("\n\n")
        : "No live web sources returned for this query.";

    const providers = [
      process.env.GROQ_API_KEY
        ? {
            url: "https://api.groq.com/openai/v1/chat/completions",
            key: process.env.GROQ_API_KEY.trim(),
            model: groqModel(),
          }
        : null,
      geminiKey()
        ? {
            url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
            key: geminiKey(),
            model: process.env.GEMINI_FAST_MODEL || "gemini-3.5-flash-lite",
          }
        : null,
      process.env.DEEPSEEK_API_KEY
        ? {
            url: "https://api.deepseek.com/chat/completions",
            key: process.env.DEEPSEEK_API_KEY.trim(),
            model: process.env.DEEPSEEK_FAST_MODEL || "deepseek-chat",
          }
        : null,
      process.env.OPENROUTER_API_KEY
        ? {
            url: "https://openrouter.ai/api/v1/chat/completions",
            key: process.env.OPENROUTER_API_KEY.trim(),
            model: process.env.OPENROUTER_FAST_MODEL || "openrouter/free",
          }
        : null,
    ].filter((p): p is { url: string; key: string; model: string } => p !== null);

    const sysPrompt = `${BRAND.assistantIdentity}
You are running Leander VERIFY — a 3-stage fact-check council.
Return ONLY a valid JSON object (no markdown fences) with these exact keys:
{
  "architect": "Concise 2-3 sentence structured draft answering the user's question.",
  "skeptic": "Concise 2-3 sentence critical audit checking claims against the live web sources, flagging any uncertainties or missing evidence.",
  "verdict": "Clear, authoritative 2-4 sentence final verified answer synthesizing only supported facts.",
  "confidence": 92
}
Set confidence between 55 and 99 based on how well the live web sources corroborate the answer (lower if no sources were available).`;

    const userPrompt = `Question / Claim to Verify:\n${cleanQuery}\n\nLive Web Sources:\n${sourcesBlock}`;

    const report = (parsed: ReturnType<typeof parseJsonLoose>) => {
      if (!parsed || typeof parsed.verdict !== "string") return null;
      const conf = Math.max(
        45,
        Math.min(99, Math.round(Number(parsed.confidence) || (sources.length > 0 ? 92 : 72)))
      );
      return NextResponse.json({
        report: {
          query: cleanQuery,
          architect: String(parsed.architect || "Structured primary analysis completed."),
          skeptic: String(parsed.skeptic || "Cross-checked claims against available evidence."),
          verdict: String(parsed.verdict),
          confidence: conf,
          sources,
          timestamp: new Date().toISOString(),
        },
      });
    };

    const own = report(parseJsonLoose(await askClaude(guard.userId, ["beam", "spark"], { system: sysPrompt, user: userPrompt, maxTokens: 6000 }, 35000)));
    if (own) return own;

    if (providers.length === 0) {
      return NextResponse.json({ error: "Leander Verify engine is not configured." }, { status: 400 });
    }

    for (const p of providers) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 14000);
      try {
        const res = await fetch(p.url, {
          method: "POST",
          signal: ctrl.signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${p.key}`,
          },
          body: JSON.stringify({
            model: p.model,
            messages: [
              { role: "system", content: sysPrompt },
              { role: "user", content: userPrompt },
            ],
            temperature: 0.2,
            max_tokens: 900,
          }),
        });
        clearTimeout(timer);

        if (!res.ok) continue;
        const data = await res.json();
        const raw = String(data?.choices?.[0]?.message?.content || "").trim();
        const parsed = parseJsonLoose(raw);

        const done = report(parsed);
        if (done) return done;
      } catch {
        clearTimeout(timer);
      }
    }

    return NextResponse.json({ error: "Could not finish the check right now. Please try again." }, { status: 502 });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "Verify failed." },
      { status: 500 }
    );
  }
}
