import type { NextRequest } from "next/server";

export interface AuthCheckResult {
  allowed: boolean;
  enforced: boolean;
  email: string | null;
  reason?: string;
}

export function getAllowedEmails(): string[] {
  const raw = process.env.ALLOWED_EMAILS || "";
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export async function verifyAllowedRequest(req: NextRequest): Promise<AuthCheckResult> {
  const allowedList = getAllowedEmails();
  if (allowedList.length === 0) {
    return { allowed: true, enforced: false, email: null };
  }

  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!token) {
    return {
      allowed: false,
      enforced: true,
      email: null,
      reason: "Sign in with an authorized Google account to continue.",
    };
  }

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "";

  if (!supabaseUrl || !supabaseKey) {
    return {
      allowed: false,
      enforced: true,
      email: null,
      reason: "Supabase environment variables are not configured.",
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);

    if (!res.ok) {
      return {
        allowed: false,
        enforced: true,
        email: null,
        reason: "Your session expired. Please sign in with Google again.",
      };
    }

    const user = (await res.json()) as { email?: string };
    const email = (user?.email || "").trim().toLowerCase();

    if (!email || !allowedList.includes(email)) {
      return {
        allowed: false,
        enforced: true,
        email: email || null,
        reason: "Access restricted. This private workspace is limited to authorized accounts.",
      };
    }

    return { allowed: true, enforced: true, email };
  } catch {
    return {
      allowed: false,
      enforced: true,
      email: null,
      reason: "Could not verify your account right now. Please try again.",
    };
  }
}
