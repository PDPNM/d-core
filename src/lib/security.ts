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
  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return "unknown";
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

    return { ok: true, userId: data.user.id, email: data.user.email || "" };
  } catch {
    return { ok: false, status: 500, error: "Authentication check failed." };
  }
}

const memBuckets = new Map<string, { count: number; resetAt: number }>();

function checkMemoryRateLimit(key: string, maxReq: number, windowSec: number): boolean {
  const now = Date.now();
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

  if (!baseUrl || !token) {
    const ok = checkMemoryRateLimit(bucketKey, maxRequests, windowSeconds);
    return { allowed: ok, remaining: ok ? 1 : 0 };
  }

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

    if (!res.ok) return { allowed: true, remaining: 1 };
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
    return { allowed: true, remaining: 1 };
  }
}

export async function protectApiRoute(
  req: NextRequest,
  routeTag: string,
  maxPerMinute = 26
): Promise<
  | { ok: true; userId: string; ip: string }
  | { ok: false; status: number; error: string }
> {
  const auth = await verifyRequestAuth(req);
  if (!auth.ok) return auth;

  const ip = getClientIp(req);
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
