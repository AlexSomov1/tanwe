import type { FastifyInstance, FastifyRequest } from "fastify";
import { ApiError } from "../lib/errors.js";

type Bucket = { tokens: number; lastRefillAt: number };
type Limit = { capacity: number; windowMs: number };

// These limits apply before Telegram authentication and before parsing a request
// body, so an invalid token or oversized upload cannot bypass them.
const LIMITS = {
  api: { capacity: 120, windowMs: 60_000 },
  invite: { capacity: 10, windowMs: 10 * 60_000 },
  photoUpload: { capacity: 30, windowMs: 10 * 60_000 },
} as const satisfies Record<string, Limit>;

function category(request: FastifyRequest): keyof typeof LIMITS | null {
  // Fastify accepts percent-encoded route segments. Its matched route URL is
  // canonical even when the incoming URL spells a segment as %6Aoin.
  const rawPath = request.url.split("?", 1)[0];
  let decodedPath = rawPath;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    // Malformed escapes will be rejected by routing; retain the global limit.
  }
  const path = request.routeOptions.url ?? decodedPath;
  if (path === "/api/health" || (path !== "/api" && !path.startsWith("/api/"))) return null;
  if (request.method === "POST" && path === "/api/pair/join") return "invite";
  if (request.method === "PUT" && (path === "/api/pair/photo" ||
    path === "/api/wishlists/:wishlistId/items/:itemId/photo")) return "photoUpload";
  return "api";
}

/** Per-process token buckets keyed by the network peer Fastify trusts as request.ip. */
export function registerApiRateLimits(fastify: FastifyInstance): void {
  const buckets = new Map<string, Bucket>();
  let lastSweepAt = 0;

  fastify.addHook("onRequest", async (request, reply) => {
    const kind = category(request);
    if (!kind) return;

    const now = Date.now();
    // Bound memory used by inactive peers without starting a background timer.
    if (now - lastSweepAt > 60_000) {
      for (const [key, bucket] of buckets) {
        const limit = LIMITS[key.slice(0, key.indexOf("|")) as keyof typeof LIMITS];
        if (now - bucket.lastRefillAt >= limit.windowMs) buckets.delete(key);
      }
      lastSweepAt = now;
    }

    const consume = (limitKind: keyof typeof LIMITS) => {
      const limit = LIMITS[limitKind];
      const key = `${limitKind}|${request.ip}`;
      const bucket = buckets.get(key) ?? { tokens: limit.capacity, lastRefillAt: now };
      const elapsed = Math.max(0, now - bucket.lastRefillAt);
      bucket.tokens = Math.min(limit.capacity, bucket.tokens + elapsed * limit.capacity / limit.windowMs);
      bucket.lastRefillAt = now;
      if (bucket.tokens < 1) {
        reply.header("Retry-After", String(Math.max(1, Math.ceil((1 - bucket.tokens) * limit.windowMs / limit.capacity / 1000))));
        throw new ApiError(429, "RATE_LIMITED", "Слишком много запросов. Попробуйте позже");
      }
      bucket.tokens -= 1;
      buckets.set(key, bucket);
    };

    consume("api");
    if (kind !== "api") consume(kind);
  });
}
