import { Redis } from "@upstash/redis";

export interface RateLimitConfig {
  redisUrl?: string;
  redisToken?: string;
  limit?: number;
  windowSeconds?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
  backend: "redis" | "memory";
}

const memoryBuckets = new Map<string, { count: number; expiresAt: number }>();
const redisClients = new Map<string, Redis>();

function getRedisClient(url: string, token: string): Redis {
  const cacheKey = `${url}|${token}`;
  const existing = redisClients.get(cacheKey);
  if (existing) return existing;
  const client = new Redis({ url, token });
  redisClients.set(cacheKey, client);
  return client;
}
function hashClientKey(rawIp: string): string {
  let hash = 2166136261;
  for (let i = 0; i < rawIp.length; i++) {
    hash ^= rawIp.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function extractClientIp(request: Request): string {
  const vercelIp = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelIp) return vercelIp;
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return "local-client";
}

export async function checkChatRateLimit(
  clientIp: string,
  config: RateLimitConfig = {},
): Promise<RateLimitResult> {
  const limit = config.limit ?? 20;
  const windowSeconds = config.windowSeconds ?? 600;
  const key = `portfolio:chat:rl:${hashClientKey(clientIp)}`;

  if (config.redisUrl && config.redisToken) {
    try {
      const redis = getRedisClient(config.redisUrl, config.redisToken);
      const count = await redis.incr(key);
      let ttl = await redis.ttl(key);
      if (count === 1 || ttl < 0) {
        await redis.expire(key, windowSeconds);
        ttl = windowSeconds;
      }
      const resetSeconds = ttl > 0 ? ttl : windowSeconds;
      return {
        allowed: count <= limit,
        limit,
        remaining: Math.max(0, limit - count),
        resetSeconds,
        backend: "redis",
      };
    } catch {
      // Fail open to in-memory limiter if Redis is transiently unreachable
    }
  }

  const now = Date.now();
  if (memoryBuckets.size > 500) {
    for (const [bucketKey, bucket] of memoryBuckets) {
      if (bucket.expiresAt <= now) memoryBuckets.delete(bucketKey);
    }
  }
  const existing = memoryBuckets.get(key);
  if (!existing || existing.expiresAt <= now) {
    memoryBuckets.set(key, {
      count: 1,
      expiresAt: now + windowSeconds * 1000,
    });
    return {
      allowed: true,
      limit,
      remaining: limit - 1,
      resetSeconds: windowSeconds,
      backend: "memory",
    };
  }

  existing.count += 1;
  const resetSeconds = Math.max(1, Math.ceil((existing.expiresAt - now) / 1000));
  return {
    allowed: existing.count <= limit,
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetSeconds,
    backend: "memory",
  };
}

export function resetMemoryRateLimitsForTest() {
  memoryBuckets.clear();
}
