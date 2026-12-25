import { NextRequest, NextResponse } from "next/server";
import { protectApiRoute } from "@/lib/security";
import { runLiveWebSearch } from "@/lib/webSearch";

export const runtime = "nodejs";
export const maxDuration = 20;

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "search", 20);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  try {
    const { query } = (await req.json()) as { query?: string };
    const out = await runLiveWebSearch(String(query || ""));
    return NextResponse.json(out);
  } catch (err) {
    return NextResponse.json(
      { results: [], provider: "none", error: err instanceof Error ? err.message : "Search failed" },
      { status: 500 }
    );
  }
}
