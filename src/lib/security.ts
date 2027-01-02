import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";

let adminClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient | null {
  if (adminClient) return adminClient;
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceKey) return null;

  adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return adminClient;
}

export function getClientIp(req: NextRequest): string {
  // Only headers that Vercel itself sets. "cf-connecting-ip" can be typed in by any caller.
  const ip =
    req.headers.get("x-vercel-forwarded-for") ||
    req.headers.get("x-real-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0];
  return ip?.trim() || "unknown";
}

function allowedEmails(): string[] {
  return (process.env.ALLOWED_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** True when the request comes from Leander's own pages. Browsers set these headers themselves, so another website
 * can't fake them. A hand-written script still can: the limits below are what stops that one. */
export function fromOwnPage(req: NextRequest): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = req.headers.get("origin");
  if (!origin) return req.method === "GET" || site === "same-origin";
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

/** The most one person may ask of the costlier tools in a day. */
const DAY_MOST: Record<string, number> = { "live-token": 40, video: 10, image: 80, audio: 40, verify: 100, quiz: 60, "forge-heal": 60, search: 150, pilot: 300, apps: 200 };

interface Turn { minute: number; kind: number; day: number; everyone: number; blocked?: boolean }

/** Counted in the database, as the signed-in person, so every server sees the same numbers. Null when it is not set up. */
async function takeTurn(req: NextRequest, kind: string): Promise<Turn | null> {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const key = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
  if (!url || !key) return null;
  try {
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: req.headers.get("authorization") || "" } } });
    const { data, error } = await client.rpc("take_turn", { kind }).abortSignal(AbortSignal.timeout(3000));
    return error || (typeof data?.day !== "number" && !data?.blocked) ? null : (data as Turn);
  } catch {
    return null;
  }
}

export async function verifyRequestAuth(req: NextRequest): Promise<
  | { ok: true; userId: string; email: string }
  | { ok: false; status: number; error: string }
> {
  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();

  if (!supabaseUrl || !anonKey) {
    // Fail closed: a live deployment without sign-in would let anyone spend the API keys.
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_GUEST_MODE !== "true") {
      return { ok: false, status: 503, error: "Sign-in is not configured on this server." };
    }
    return { ok: true, userId: `guest:${getClientIp(req)}`, email: "" };
  }

  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!token) {
    return { ok: false, status: 401, error: "Please sign in to continue." };
  }

  try {
    const client =
      getSupabaseAdmin() ||
      createClient(supabaseUrl, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user) {
      return { ok: false, status: 401, error: "Session expired. Please sign in again." };
    }

    // Throwaway sign-ins: no confirmed email or phone, no AI.
    if (data.user.is_anonymous || !(data.user.email_confirmed_at || data.user.phone_confirmed_at)) {
      return { ok: false, status: 403, error: "Please confirm your email first. Check your inbox for the link." };
    }

    const email = (data.user.email || "").toLowerCase();
    const allow = allowedEmails();
    if (allow.length > 0 && (!data.user.email_confirmed_at || !allow.includes(email))) {
      return { ok: false, status: 403, error: "This account is not allowed to use this Leander." };
    }

    return { ok: true, userId: data.user.id, email };
  } catch {
    return { ok: false, status: 500, error: "Authentication check failed." };
  }
}

const memBuckets = new Map<string, { count: number; resetAt: number }>();

function checkMemoryRateLimit(key: string, maxReq: number, windowSec: number): boolean {
  const now = Date.now();
  if (memBuckets.size > 5000) {
    memBuckets.forEach((v, k) => {
      if (now > v.resetAt) memBuckets.delete(k);
    });
  }
  const entry = memBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    memBuckets.set(key, { count: 1, resetAt: now + windowSec * 1000 });
    return true;
  }
  entry.count += 1;
  return entry.count <= maxReq;
}

export async function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowSeconds: number
): Promise<{ allowed: boolean; remaining: number }> {
  const baseUrl = (process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/$/, "");
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();

  const fallback = () => {
    const ok = checkMemoryRateLimit(bucketKey, maxRequests, windowSeconds);
    return { allowed: ok, remaining: ok ? 1 : 0 };
  };

  if (!baseUrl || !token) return fallback();

  try {
    const res = await fetch(`${baseUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", bucketKey],
        ["TTL", bucketKey],
      ]),
    });

    if (!res.ok) return fallback();
    const data = (await res.json()) as Array<{ result?: number }>;
    const count = Number(data?.[0]?.result ?? 1);
    const ttl = Number(data?.[1]?.result ?? -1);

    if (count === 1 || ttl < 0) {
      await fetch(`${baseUrl}/expire/${encodeURIComponent(bucketKey)}/${windowSeconds}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    }

    return {
      allowed: count <= maxRequests,
      remaining: Math.max(0, maxRequests - count),
    };
  } catch {
    return fallback();
  }
}

export async function protectApiRoute(
  req: NextRequest,
  routeTag: string,
  maxPerMinute = 26,
  /** False for a page that only looks something up every few seconds: it must not use up the day. */
  countsToday = true
): Promise<
  | { ok: true; userId: string; ip: string }
  | { ok: false; status: number; error: string }
> {
  if (!fromOwnPage(req)) return { ok: false, status: 403, error: "Please open Leander to use this." };
  const auth = await verifyRequestAuth(req);
  if (!auth.ok) return auth;

  const ip = getClientIp(req);
  const dailyMax = Number(process.env.DAILY_LIMIT_PER_USER) || 500;
  const day = countsToday ? await checkRateLimit(`rl:day:${auth.userId}`, dailyMax, 86400) : null;
  if (day && !day.allowed) {
    return { ok: false, status: 429, error: "Daily limit reached. Please try again tomorrow." };
  }
  const turn = countsToday ? await takeTurn(req, routeTag) : null;
  if (turn?.blocked) return { ok: false, status: 403, error: "This account has been paused. Contact the owner if you think this is a mistake." };
  if (turn) {
    if (turn.day > dailyMax || turn.kind > (DAY_MOST[routeTag] ?? Infinity)) return { ok: false, status: 429, error: "Daily limit reached. Please try again tomorrow." };
    if (turn.minute > maxPerMinute) return { ok: false, status: 429, error: "Too many requests in a short window. Please wait a few seconds." };
    // While everything is free, many new accounts together must not empty the keys. Paid plans have their own money limit.
    if (process.env.PLANS_ENABLED !== "true" && turn.everyone > (Number(process.env.DAILY_LIMIT_EVERYONE) || 5000)) {
      return { ok: false, status: 429, error: "Leander is very busy today. Please try again tomorrow." };
    }
  }
  const [userRl, ipRl] = await Promise.all([
    checkRateLimit(`rl:u:${auth.userId}:${routeTag}`, maxPerMinute, 60),
    checkRateLimit(`rl:ip:${ip}:${routeTag}`, maxPerMinute * 2, 60),
  ]);

  if (!userRl.allowed || !ipRl.allowed) {
    return {
      ok: false,
      status: 429,
      error: "Too many requests in a short window. Please wait a few seconds.",
    };
  }

  return { ok: true, userId: auth.userId, ip };
}
