import { NextRequest, NextResponse } from "next/server";
import { runLiveWebSearch } from "@/lib/webSearch";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const { query } = (await req.json()) as { query?: string };
    if (!query?.trim()) {
      return NextResponse.json({ results: [], provider: "none", attempted: false });
    }
    const out = await runLiveWebSearch(query);
    return NextResponse.json(out);
  } catch (err) {
    return NextResponse.json(
      { results: [], provider: "none", attempted: true, error: err instanceof Error ? err.message : "Search failed" },
      { status: 500 }
    );
  }
}
