"use strict";

const DEFAULTS = Object.freeze({
  post: Object.freeze({
    maxEnv: "ATELIER_RATE_LIMIT_POST_MAX",
    maxDefault: 6,
    winEnv: "ATELIER_RATE_LIMIT_POST_WINDOW_SEC",
    winDefault: 600
  }),
  postIp: Object.freeze({
    maxEnv: "ATELIER_RATE_LIMIT_POST_IP_MAX",
    maxDefault: 12,
    winEnv: "ATELIER_RATE_LIMIT_POST_IP_WINDOW_SEC",
    winDefault: 600,
    parent: "post",
    minIpDefault: 12
  }),
  like: Object.freeze({
    maxEnv: "ATELIER_RATE_LIMIT_LIKE_MAX",
    maxDefault: 60,
    winEnv: "ATELIER_RATE_LIMIT_LIKE_WINDOW_SEC",
    winDefault: 60
  }),
  likeIp: Object.freeze({
    maxEnv: "ATELIER_RATE_LIMIT_LIKE_IP_MAX",
    maxDefault: 90,
    winEnv: "ATELIER_RATE_LIMIT_LIKE_IP_WINDOW_SEC",
    winDefault: 60,
    parent: "like",
    minIpDefault: 90
  }),
  delete: Object.freeze({
    maxEnv: "ATELIER_RATE_LIMIT_DELETE_MAX",
    maxDefault: 20,
    winEnv: "ATELIER_RATE_LIMIT_DELETE_WINDOW_SEC",
    winDefault: 60
  }),
  deleteIp: Object.freeze({
    maxEnv: "ATELIER_RATE_LIMIT_DELETE_IP_MAX",
    maxDefault: 30,
    winEnv: "ATELIER_RATE_LIMIT_DELETE_IP_WINDOW_SEC",
    winDefault: 60,
    parent: "delete",
    minIpDefault: 30
  }),
  read: Object.freeze({
    maxEnv: "ATELIER_RATE_LIMIT_READ_MAX",
    maxDefault: 120,
    winEnv: "ATELIER_RATE_LIMIT_READ_WINDOW_SEC",
    winDefault: 60
  }),
  health: Object.freeze({
    maxEnv: "ATELIER_RATE_LIMIT_HEALTH_MAX",
    maxDefault: 60,
    winEnv: "ATELIER_RATE_LIMIT_HEALTH_WINDOW_SEC",
    winDefault: 60
  })
});

function parsePositiveInt(raw, fallback) {
  if (raw === undefined || raw === null || raw === "") return fallback;
  const parsed = Number.parseInt(String(raw), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function getRateLimitConfig(action) {
  const spec = DEFAULTS[action] || DEFAULTS.like;
  if (spec.parent) {
    const parentConfig = getRateLimitConfig(spec.parent);
    const maxFallback = Math.max(spec.minIpDefault, parentConfig.limit);
    const winFallback = parentConfig.windowSec || spec.winDefault;
    return {
      limit: parsePositiveInt(process.env[spec.maxEnv], maxFallback),
      windowSec: parsePositiveInt(process.env[spec.winEnv], winFallback)
    };
  }
  return {
    limit: parsePositiveInt(process.env[spec.maxEnv], spec.maxDefault),
    windowSec: parsePositiveInt(process.env[spec.winEnv], spec.winDefault)
  };
}

function createMemoryRateLimiter(options = {}) {
  const maxBuckets = parsePositiveInt(options.maxBuckets, 1000);
  const buckets = new Map();

  function prune(now) {
    for (const [k, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(k);
      }
    }
    while (buckets.size >= maxBuckets) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
  }

  function check({ key, limit, windowSec, nowMs } = {}) {
    const now = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
    const safeLimit = Math.max(1, Number(limit) || 1);
    const safeWindowSec = Math.max(1, Number(windowSec) || 60);
    const windowMs = safeWindowSec * 1000;
    const bucketKey = String(key || "default");

    let bucket = buckets.get(bucketKey);
    if (!bucket || now >= bucket.resetAt) {
      if (!bucket && buckets.size >= maxBuckets) {
        prune(now);
      }
      bucket = {
        count: 0,
        resetAt: now + windowMs
      };
      buckets.set(bucketKey, bucket);
    }

    if (bucket.count >= safeLimit) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: bucket.resetAt,
        retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
      };
    }

    bucket.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, safeLimit - bucket.count),
      resetAt: bucket.resetAt,
      retryAfterSec: 0
    };
  }

  return {
    check,
    _size: () => buckets.size
  };
}

module.exports = {
  getRateLimitConfig,
  createMemoryRateLimiter
};
