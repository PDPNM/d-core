import { NextRequest, NextResponse } from "next/server";
import { runLiveWebSearch } from "@/lib/webSearch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { query } = (await req.json()) as { query?: string };
    if (!query?.trim()) {
      return NextResponse.json({ results: [] });
    }
    const results = await runLiveWebSearch(query);
    return NextResponse.json({ results });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Search error";
    return NextResponse.json({ results: [], error: message }, { status: 500 });
  }
}
