"use strict";

const DEFAULTS = Object.freeze({
  post: ["ATELIER_RATE_LIMIT_POST_MAX", 6, "ATELIER_RATE_LIMIT_POST_WINDOW_SEC", 600],
  postIp: ["ATELIER_RATE_LIMIT_POST_IP_MAX", 12, "ATELIER_RATE_LIMIT_POST_IP_WINDOW_SEC", 600, "post", 12],
  like: ["ATELIER_RATE_LIMIT_LIKE_MAX", 60, "ATELIER_RATE_LIMIT_LIKE_WINDOW_SEC", 60],
  likeIp: ["ATELIER_RATE_LIMIT_LIKE_IP_MAX", 90, "ATELIER_RATE_LIMIT_LIKE_IP_WINDOW_SEC", 60, "like", 90],
  delete: ["ATELIER_RATE_LIMIT_DELETE_MAX", 20, "ATELIER_RATE_LIMIT_DELETE_WINDOW_SEC", 60],
  deleteIp: ["ATELIER_RATE_LIMIT_DELETE_IP_MAX", 30, "ATELIER_RATE_LIMIT_DELETE_IP_WINDOW_SEC", 60, "delete", 30],
  read: ["ATELIER_RATE_LIMIT_READ_MAX", 120, "ATELIER_RATE_LIMIT_READ_WINDOW_SEC", 60],
  health: ["ATELIER_RATE_LIMIT_HEALTH_MAX", 60, "ATELIER_RATE_LIMIT_HEALTH_WINDOW_SEC", 60]
});
const EMPTY_OPTS = {};

function parsePositiveInt(raw, fallback) {
  if (raw === undefined || raw === null || raw === "") return fallback;
  const parsed = Number.parseInt(String(raw), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function getRateLimitConfig(action) {
  const [maxEnv, maxDef, winEnv, winDef, parent, minIp] = DEFAULTS[action] || DEFAULTS.like;
  if (parent) {
    const parentCfg = getRateLimitConfig(parent);
    return {
      limit: parsePositiveInt(process.env[maxEnv], Math.max(minIp, parentCfg.limit)),
      windowSec: parsePositiveInt(process.env[winEnv], parentCfg.windowSec || winDef)
    };
  }
  return {
    limit: parsePositiveInt(process.env[maxEnv], maxDef),
    windowSec: parsePositiveInt(process.env[winEnv], winDef)
  };
}

function createMemoryRateLimiter(options = EMPTY_OPTS) {
  const maxBuckets = parsePositiveInt(options.maxBuckets, 1000);
  const activeIdx = new Map();
  const keyArr = new Array(maxBuckets).fill("");
  const countArr = new Int32Array(maxBuckets);
  const resetArr = new Float64Array(maxBuckets);
  const freeSlots = [];
  const blocked = new Map();
  let head = 0;
  let nextAlloc = 0;
  let activeCount = 0;
  let minBlockedResetAt = Infinity;

  function pruneExpiredBlocked(now) {
    let nextMin = Infinity;
    for (const [k, b] of blocked.entries()) {
      if (b.resetAt <= now) blocked.delete(k);
      else if (b.resetAt < nextMin) nextMin = b.resetAt;
    }
    minBlockedResetAt = nextMin;
  }

  function check(opts) {
    const o = opts || EMPTY_OPTS;
    const rawNow = o.nowMs;
    const now = typeof rawNow === "number" && Number.isFinite(rawNow) ? rawNow : Date.now();
    const safeLimit = Math.max(1, Math.trunc(Number(o.limit) || 1));
    const safeWin = Math.max(1, Number(o.windowSec) || 60);
    const rawKey = o.key;
    const bucketKey = typeof rawKey === "string" && rawKey ? rawKey : String(rawKey || "default");

    if (blocked.size > 0) {
      const b = blocked.get(bucketKey);
      if (b) {
        if (now >= b.resetAt) {
          blocked.delete(bucketKey);
        } else if (b.count >= safeLimit) {
          return { allowed: false, remaining: 0, resetAt: b.resetAt, retryAfterSec: Math.max(1, Math.ceil((b.resetAt - now) / 1000)) };
        } else {
          b.count += 1;
          return { allowed: true, remaining: safeLimit - b.count, resetAt: b.resetAt, retryAfterSec: 0 };
        }
      }
    }

    let slot = activeIdx.get(bucketKey);
    if (slot === undefined) {
      if (blocked.size > 0 && activeCount + blocked.size >= maxBuckets && now >= minBlockedResetAt) {
        pruneExpiredBlocked(now);
      }
      if (nextAlloc < maxBuckets && activeCount + blocked.size < maxBuckets) {
        slot = nextAlloc++;
        activeCount += 1;
      } else if (freeSlots.length > 0 && activeCount + blocked.size < maxBuckets) {
        slot = freeSlots.pop();
        activeCount += 1;
      } else if (activeCount > 0) {
        if (blocked.size > 0) {
          while (keyArr[head] === "") {
            if (++head === maxBuckets) head = 0;
          }
        }
        slot = head;
        if (++head === maxBuckets) head = 0;
        activeIdx.delete(keyArr[slot]);
      } else {
        const oldest = blocked.keys().next().value;
        if (oldest !== undefined) blocked.delete(oldest);
        slot = freeSlots.length > 0 ? freeSlots.pop() : 0;
        activeCount += 1;
      }
      keyArr[slot] = bucketKey;
      activeIdx.set(bucketKey, slot);
      countArr[slot] = 0;
      resetArr[slot] = now + safeWin * 1000;
    } else if (now >= resetArr[slot]) {
      countArr[slot] = 0;
      resetArr[slot] = now + safeWin * 1000;
    }

    const nextCount = (countArr[slot] += 1);
    const resetAt = resetArr[slot];
    const remaining = Math.max(0, safeLimit - nextCount);
    if (remaining === 0) {
      activeIdx.delete(bucketKey);
      keyArr[slot] = "";
      freeSlots.push(slot);
      activeCount -= 1;
      blocked.set(bucketKey, { count: nextCount, resetAt });
      if (resetAt < minBlockedResetAt) minBlockedResetAt = resetAt;
    }
    return { allowed: true, remaining, resetAt, retryAfterSec: 0 };
  }

  return { check, _size: () => activeCount + blocked.size };
}

module.exports = { getRateLimitConfig, createMemoryRateLimiter };
