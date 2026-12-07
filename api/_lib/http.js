"use strict";

const { LIMITS } = require("./constants");

const STANDARD_HEADERS = [
  ["Cache-Control", "no-store"],
  ["X-Content-Type-Options", "nosniff"],
  ["X-Frame-Options", "DENY"],
  ["Referrer-Policy", "no-referrer"],
  ["Cross-Origin-Resource-Policy", "same-origin"],
  ["Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'"],
  ["X-Robots-Tag", "noindex, nofollow"],
  ["Vary", "Origin"],
  ["Content-Type", "application/json; charset=utf-8"]
];

function createHttpError(statusCode, code, message, headers) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  if (headers) err.headers = headers;
  return err;
}

function setStandardHeaders(res) {
  for (let i = 0; i < STANDARD_HEADERS.length; i += 1) {
    res.setHeader(STANDARD_HEADERS[i][0], STANDARD_HEADERS[i][1]);
  }
}

function sendJson(res, statusCode, payload, extraHeaders) {
  setStandardHeaders(res);
  if (extraHeaders && typeof extraHeaders === "object") {
    for (const [key, value] of Object.entries(extraHeaders)) {
      if (value !== undefined && value !== null) res.setHeader(key, String(value));
    }
  }
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

function sendError(res, statusCode, code, message, extraHeaders) {
  sendJson(res, statusCode, { ok: false, error: { code, message } }, extraHeaders);
}

function parseJsonString(rawText) {
  const trimmed = rawText.trim();
  if (!trimmed) return {};
  try {
    return JSON.parse(trimmed);
  } catch {
    throw createHttpError(400, "INVALID_JSON", "請求內容必須為有效的 JSON 格式");
  }
}

async function readJsonBody(req, maxBytes = LIMITS.maxBodyBytes) {
  const limit = Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : LIMITS.maxBodyBytes;
  const tooLarge = () => createHttpError(413, "PAYLOAD_TOO_LARGE", "請求內容超過大小上限");

  if (req && req.body !== undefined) {
    if (req.body === null) return {};
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > limit) throw tooLarge();
      return parseJsonString(req.body.toString("utf8"));
    }
    if (typeof req.body === "string") {
      if (Buffer.byteLength(req.body, "utf8") > limit) throw tooLarge();
      return parseJsonString(req.body);
    }
    if (typeof req.body === "object") {
      let size;
      try {
        size = Buffer.byteLength(JSON.stringify(req.body), "utf8");
      } catch {
        throw createHttpError(400, "INVALID_JSON", "請求內容必須為有效的 JSON 格式");
      }
      if (size > limit) throw tooLarge();
      return req.body;
    }
    return req.body;
  }

  const contentLength = Number.parseInt(getHeader(req, "content-length"), 10);
  if (Number.isFinite(contentLength) && contentLength > limit) throw tooLarge();

  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    const done = (err, val) => {
      if (settled) return;
      settled = true;
      err ? reject(err) : resolve(val);
    };
    if (!req || typeof req.on !== "function") return done(null, {});

    req.on("data", (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8");
      totalBytes += buf.length;
      if (totalBytes > limit) {
        try { if (typeof req.pause === "function") req.pause(); } catch {}
        return done(tooLarge());
      }
      chunks.push(buf);
    });
    req.on("end", () => {
      if (settled) return;
      try { done(null, parseJsonString(Buffer.concat(chunks).toString("utf8"))); } catch (err) { done(err); }
    });
    req.on("error", (err) => done(err));
  });
}

function getHeader(req, headerName) {
  const headers = req && req.headers;
  if (!headers || typeof headers !== "object") return "";
  const target = String(headerName).toLowerCase();
  let raw = headers[target];
  if (raw === undefined) {
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === target) { raw = v; break; }
    }
  }
  if (Array.isArray(raw)) raw = raw[0];
  return typeof raw === "string" ? raw.trim() : "";
}

function getQueryParams(req) {
  const out = {};
  try {
    const url = new URL((req && req.url) || "/", "http://localhost");
    for (const [k, v] of url.searchParams.entries()) {
      if (!Object.prototype.hasOwnProperty.call(out, k)) out[k] = v;
    }
  } catch {}
  if (req && req.query && typeof req.query === "object") {
    for (const [k, v] of Object.entries(req.query)) {
      if (v !== undefined) out[k] = Array.isArray(v) ? v[0] : v;
    }
  }
  return out;
}

function getPathIdFromRequest(req, pattern) {
  if (req && req.query && req.query.id !== undefined) {
    const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
    if (typeof rawId === "string" && rawId.trim()) return rawId.trim();
  }
  try {
    const url = new URL((req && req.url) || "/", "http://localhost");
    const match = url.pathname.match(pattern);
    if (!match) return null;
    return decodeURIComponent(match[1]).trim() || null;
  } catch {
    return null;
  }
}

const getLetterIdFromRequest = (req) => getPathIdFromRequest(req, /^\/api\/letters\/([^/?#]+?)(?:\/like)?\/?$/);
const getConcertIdFromRequest = (req) => getPathIdFromRequest(req, /^\/api\/concerts\/([^/?#]+?)\/?$/);
const getDeviceToken = (req) => getHeader(req, "x-atelier-device-token");

function sanitizeIp(raw) {
  return typeof raw === "string" ? raw.replace(/[\u0000-\u001F\u007F-\u009F\s]+/g, "").slice(0, 64) : "";
}

function getClientIp(req) {
  const vff = getHeader(req, "x-vercel-forwarded-for");
  if (vff) {
    const parts = vff.split(",").map(sanitizeIp).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  const direct = sanitizeIp(getHeader(req, "cf-connecting-ip")) || sanitizeIp(getHeader(req, "x-real-ip"));
  if (direct) return direct;
  const xff = getHeader(req, "x-forwarded-for");
  if (xff) {
    const first = xff.split(",").map(sanitizeIp).find(Boolean);
    if (first) return first;
  }
  return sanitizeIp((req?.socket?.remoteAddress) || (req?.connection?.remoteAddress) || "") || "unknown";
}

function handleOptions(req, res, allowedMethods = ["GET", "OPTIONS"]) {
  if (!req || req.method !== "OPTIONS") return false;
  setStandardHeaders(res);
  res.setHeader("Allow", Array.isArray(allowedMethods) ? allowedMethods.join(", ") : String(allowedMethods || "GET, OPTIONS"));
  res.statusCode = 204;
  res.end();
  return true;
}

function resolveViewerHash(req) {
  const { validateDeviceToken, hashIdentifier } = require("./validation");
  const raw = getDeviceToken(req);
  if (!raw) return null;
  const check = validateDeviceToken(raw);
  return check && check.valid ? hashIdentifier(check.token) : null;
}

function requireTokenHash(req) {
  const { validateDeviceToken, hashIdentifier } = require("./validation");
  const check = validateDeviceToken(getDeviceToken(req));
  if (!check || !check.valid) {
    throw createHttpError(400, "INVALID_TOKEN", "缺少或無效的裝置識別碼，請重新整理頁面");
  }
  return hashIdentifier(check.token);
}

async function enforceRateLimit(store, res, { primaryKey, action, ipKey, ipAction, message }) {
  const { getRateLimitConfig } = require("./rate-limit");
  const { applyRateLimitHeaders } = require("./security");
  const cfg = getRateLimitConfig(action);
  const rl = await store.checkRateLimit({ key: primaryKey, limit: cfg.limit, windowSec: cfg.windowSec });
  if (!rl.allowed) {
    applyRateLimitHeaders(res, rl, cfg.limit);
    throw createHttpError(429, "RATE_LIMITED", message, { "Retry-After": String(rl.retryAfterSec) });
  }
  if (!ipAction) {
    applyRateLimitHeaders(res, rl, cfg.limit);
    return;
  }
  const ipCfg = getRateLimitConfig(ipAction);
  const rlIp = await store.checkRateLimit({ key: ipKey, limit: ipCfg.limit, windowSec: ipCfg.windowSec });
  if (!rlIp.allowed) {
    applyRateLimitHeaders(res, rlIp, ipCfg.limit);
    throw createHttpError(429, "RATE_LIMITED", message, { "Retry-After": String(rlIp.retryAfterSec) });
  }
  const useIp = rlIp.remaining < rl.remaining || (rlIp.remaining === rl.remaining && ipCfg.limit < cfg.limit);
  applyRateLimitHeaders(res, useIp ? rlIp : rl, useIp ? ipCfg.limit : cfg.limit);
}

function createApiHandler({ methods, tag, includeReasonCode = false, run }) {
  return async function handler(req, res) {
    const { isUrlTooLong, verifySameOriginRequest, verifyClientHeader } = require("./security");
    setStandardHeaders(res);
    try {
      if (handleOptions(req, res, methods)) return;
      if (isUrlTooLong(req)) return sendError(res, 414, "URI_TOO_LONG", "請求網址長度超過上限");
      const originCheck = verifySameOriginRequest(req);
      if (!originCheck.ok) return sendError(res, originCheck.status, originCheck.code, originCheck.message);
      const clientCheck = verifyClientHeader(req);
      if (!clientCheck.ok) return sendError(res, clientCheck.status, clientCheck.code, clientCheck.message);
      const method = String(req.method || "").toUpperCase();
      if (!methods.includes(method) || method === "OPTIONS") {
        return sendError(res, 405, "METHOD_NOT_ALLOWED", "不支援的請求方法", { Allow: methods.join(", ") });
      }
      await run(req, res, method);
    } catch (err) {
      if (err && err.statusCode && err.code) {
        return sendError(res, err.statusCode, err.code, err.message, err.headers);
      }
      console.error(`[${tag}] Unhandled error:`, err);
      const reasonCode =
        includeReasonCode && err && typeof err.code === "string" && /^[A-Za-z0-9_-]{2,48}$/.test(err.code)
          ? err.code
          : undefined;
      return sendJson(res, 500, {
        ok: false,
        error: { code: "INTERNAL_ERROR", message: "伺服器發生預期外錯誤，請稍後再試", ...(reasonCode ? { reasonCode } : {}) }
      });
    }
  };
}

module.exports = {
  createHttpError,
  setStandardHeaders,
  sendJson,
  sendError,
  readJsonBody,
  getHeader,
  getQueryParams,
  getLetterIdFromRequest,
  getConcertIdFromRequest,
  getDeviceToken,
  getClientIp,
  handleOptions,
  resolveViewerHash,
  requireTokenHash,
  enforceRateLimit,
  createApiHandler
};
