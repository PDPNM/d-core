import { NextRequest, NextResponse } from "next/server";
import { sendNotification } from "web-push";
import { readAlerts } from "@/lib/pushAlerts";
import { checkRateLimit, getClientIp } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 60;

// Called by the database once a minute, only when a reminder is due. It holds no secrets and reads no
// data: the caller must already have a device's own keys, and only real push services can be reached.
export async function POST(req: NextRequest) {
  const limit = await checkRateLimit(`rl:ip:${getClientIp(req)}:ring`, 10, 60);
  if (!limit.allowed) return NextResponse.json({ error: "Too many requests." }, { status: 429 });

  const text = await req.text().catch(() => "");
  const alerts = readAlerts(text);
  if (!alerts) return NextResponse.json({ error: "Not understood." }, { status: 400 });

  const results = await Promise.allSettled(
    alerts.map((a) =>
      sendNotification(
        { endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
        JSON.stringify({ id: a.id, title: a.title }),
        {
          TTL: 3600,
          urgency: "high",
          timeout: 10000,
          vapidDetails: { subject: "https://doom-core.vercel.app", publicKey: a.public_key, privateKey: a.private_key },
        }
      )
    )
  );
  return NextResponse.json({ sent: results.filter((r) => r.status === "fulfilled").length, failed: results.filter((r) => r.status === "rejected").length });
}
