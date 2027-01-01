import { NextRequest, NextResponse } from "next/server";
import { fromOwnPage, verifyRequestAuth } from "@/lib/security";
import { planState, plansOn } from "@/lib/usage";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!fromOwnPage(req)) return NextResponse.json({ error: "Please open Leander to use this." }, { status: 403 });
  if (!plansOn()) return NextResponse.json({ state: null });
  const auth = await verifyRequestAuth(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  return NextResponse.json({ state: await planState(auth.userId) }, { headers: { "Cache-Control": "private, no-store" } });
}
