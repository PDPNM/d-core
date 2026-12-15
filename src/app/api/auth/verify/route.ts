import { NextRequest, NextResponse } from "next/server";
import { verifyAllowedRequest } from "@/lib/authGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const result = await verifyAllowedRequest(req);
  return NextResponse.json(result, { status: result.allowed ? 200 : 403 });
}
