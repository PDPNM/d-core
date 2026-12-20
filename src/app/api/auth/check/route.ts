import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const { email } = (await req.json()) as { email?: string };
    const allowRaw = (process.env.ALLOWED_EMAILS || "").trim();
    if (!allowRaw) {
      return NextResponse.json({ allowed: true });
    }

    const allowedList = allowRaw
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);

    const normalized = (email || "").trim().toLowerCase();
    const allowed = Boolean(normalized && allowedList.includes(normalized));
    return NextResponse.json({ allowed });
  } catch {
    return NextResponse.json({ allowed: true });
  }
}
