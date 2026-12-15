import { NextRequest, NextResponse } from "next/server";
import { runExternalTools } from "@/lib/toolsRunner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { prompt } = (await req.json()) as { prompt?: string };
    const result = await runExternalTools(prompt || "");
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Tools error";
    return NextResponse.json({ toolsUsed: [], contextBlock: "", error: message }, { status: 500 });
  }
}
