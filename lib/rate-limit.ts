/**
 * Per-IP sliding-window rate limiter, kept in memory.
 *
 * This guards the Gemini quota against casual abuse (someone refreshing or
 * scripting the endpoints). It is per server instance: Vercel reuses warm
 * instances, so it holds up well for normal traffic, but a determined attacker
 * spread across many cold instances could get past it. For a hard guarantee,
 * add a Vercel Firewall rate-limit rule or back this with Redis.
 */

interface Bucket {
  hits: number[];
}

const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

export interface RateLimitResult {
  ok: boolean;
  /** Seconds until the caller may try again (0 when ok). */
  retryAfterSec: number;
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function rateLimit(
  scope: string,
  request: Request,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  sweep(now, windowMs);

  const key = `${scope}:${clientIp(request)}`;
  const bucket = buckets.get(key) ?? { hits: [] };
  bucket.hits = bucket.hits.filter((t) => now - t < windowMs);

  if (bucket.hits.length >= limit) {
    buckets.set(key, bucket);
    const retryAfterSec = Math.max(1, Math.ceil((bucket.hits[0] + windowMs - now) / 1000));
    return { ok: false, retryAfterSec };
  }

  bucket.hits.push(now);
  buckets.set(key, bucket);
  return { ok: true, retryAfterSec: 0 };
}

/**
 * Give back the most recent hit, for requests that failed through no fault of
 * the caller (e.g. Gemini was busy), so a retry doesn't cost them quota.
 */
export function refund(scope: string, request: Request) {
  buckets.get(`${scope}:${clientIp(request)}`)?.hits.pop();
}

/** Drop stale buckets every few minutes so memory stays bounded. */
function sweep(now: number, windowMs: number) {
  if (now - lastSweep < 5 * 60_000) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    if (bucket.hits.every((t) => now - t >= windowMs)) buckets.delete(key);
  }
}

export function tooManyRequests(message: string, retryAfterSec: number): Response {
  return Response.json(
    { error: message, retryAfterSec },
    { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
  );
}

/** Human wording for a wait, e.g. "about 3 minutes". */
export function waitPhrase(sec: number): string {
  if (sec < 60) return `${sec} seconds`;
  const min = Math.ceil(sec / 60);
  return min === 1 ? "about a minute" : `about ${min} minutes`;
}
