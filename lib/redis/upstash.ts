/**
 * Upstash Redis REST API client for serverless rate limiting and caching.
 * Uses UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN from server env.
 * Falls back gracefully to ephemeral in-process structures only in local preview
 * when Upstash environment variables are not configured.
 */

const fallbackCache = new Map<string, { value: string; expiresAt: number }>();
const fallbackCounters = new Map<string, { count: number; expiresAt: number }>();

function getUpstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url, token };
}

const MAX_FALLBACK_CACHE_SIZE = 1000;
const MAX_FALLBACK_COUNTERS_SIZE = 2000;

async function upstashPipeline(commands: (string | number)[][]): Promise<Array<{ result?: unknown; error?: string }> | null> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;

  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ result?: unknown; error?: string }>;
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

export async function getRedisCache<T>(key: string): Promise<T | null> {
  const cfg = getUpstashConfig();
  if (cfg) {
    const results = await upstashPipeline([['GET', key]]);
    const raw = results?.[0]?.result;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    }
    return null;
  }

  const entry = fallbackCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    fallbackCache.delete(key);
    return null;
  }
  try {
    return JSON.parse(entry.value) as T;
  } catch {
    return null;
  }
}

export async function setRedisCache<T>(key: string, value: T, ttlMs: number): Promise<void> {
  const serialized = JSON.stringify(value);
  const cfg = getUpstashConfig();
  if (cfg) {
    await upstashPipeline([['SET', key, serialized, 'PX', Math.max(1000, Math.floor(ttlMs))]]);
    return;
  }

  if (fallbackCache.size >= MAX_FALLBACK_CACHE_SIZE) {
    const now = Date.now();
    for (const [k, v] of fallbackCache.entries()) {
      if (v.expiresAt <= now) fallbackCache.delete(k);
    }
    if (fallbackCache.size >= MAX_FALLBACK_CACHE_SIZE) {
      let toDrop = Math.ceil(MAX_FALLBACK_CACHE_SIZE * 0.2);
      for (const k of fallbackCache.keys()) {
        fallbackCache.delete(k);
        if (--toDrop <= 0) break;
      }
    }
  }
  fallbackCache.set(key, { value: serialized, expiresAt: Date.now() + ttlMs });
}

export async function checkRateLimitRedis(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<boolean> {
  const redisKey = `rl:${key}`;
  const cfg = getUpstashConfig();

  if (cfg) {
    const results = await upstashPipeline([
      ['INCR', redisKey],
      ['PTTL', redisKey],
    ]);
    if (results && typeof results[0]?.result === 'number') {
      const count = results[0].result;
      const pttl = typeof results[1]?.result === 'number' ? results[1].result : -1;
      if (count === 1 || pttl < 0) {
        await upstashPipeline([['PEXPIRE', redisKey, Math.max(1000, Math.floor(windowMs))]]);
      }
      return count <= maxRequests;
    }
  }

  const now = Date.now();
  const current = fallbackCounters.get(redisKey);
  if (!current || current.expiresAt <= now) {
    if (fallbackCounters.size >= MAX_FALLBACK_COUNTERS_SIZE) {
      for (const [k, v] of fallbackCounters.entries()) {
        if (v.expiresAt <= now) fallbackCounters.delete(k);
      }
      if (fallbackCounters.size >= MAX_FALLBACK_COUNTERS_SIZE) {
        let toDrop = Math.ceil(MAX_FALLBACK_COUNTERS_SIZE * 0.2);
        for (const k of fallbackCounters.keys()) {
          fallbackCounters.delete(k);
          if (--toDrop <= 0) break;
        }
      }
    }
    fallbackCounters.set(redisKey, { count: 1, expiresAt: now + windowMs });
    return true;
  }

  if (current.count >= maxRequests) {
    return false;
  }

  current.count += 1;
  return true;
}
