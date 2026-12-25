import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, protectApiRoute } from "@/lib/security";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const guard = await protectApiRoute(req, "report", 10);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const { messageId, reason, details } = (await req.json()) as {
      messageId?: string;
      reason?: string;
      details?: string;
    };

    const cleanReason = String(reason || "Inaccurate or unsafe output").slice(0, 200);
    const cleanDetails = String(details || "").slice(0, 1000);

    const admin = getSupabaseAdmin();
    if (admin && !guard.userId.startsWith("guest:")) {
      await admin.from("content_reports").insert({
        user_id: guard.userId,
        message_id: String(messageId || "").slice(0, 100),
        reason: cleanReason,
        details: cleanDetails,
      });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not submit report." }, { status: 500 });
  }
}
