"use strict";

const { getHeader } = require("./http");

const LETTER_ID_REGEX = /^[A-Za-z0-9_-]{1,80}$/;
const MAX_URL_LENGTH = 2048;
const ALLOWED_CLIENT_ID = "atelier-ive-web";
const MUTATING_METHODS = new Set(["POST", "DELETE", "PUT", "PATCH"]);

const isValidLetterId = (id) => typeof id === "string" && LETTER_ID_REGEX.test(id);
const isUrlTooLong = (req) => String((req && req.url) || "").length > MAX_URL_LENGTH;
const fail = (status, code, message) => ({ ok: false, status, code, message });
const forbiddenOrigin = () => fail(403, "FORBIDDEN_ORIGIN", "拒絕跨來源 API 存取");

function verifyClientHeader(req) {
  const clientHeader = getHeader(req, "x-atelier-client");
  if (!clientHeader || clientHeader === ALLOWED_CLIENT_ID) return { ok: true };
  return fail(400, "INVALID_CLIENT", "無效的用戶端識別標頭");
}

function parseAllowedOrigins(envVal = process.env.ATELIER_ALLOWED_ORIGINS) {
  const set = new Set();
  if (typeof envVal !== "string" || !envVal.trim()) return set;
  for (const part of envVal.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if ((parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.origin && parsed.origin !== "null") {
        set.add(parsed.origin.toLowerCase());
      }
    } catch {
      // ignore invalid origin entries
    }
  }
  return set;
}

function resolveRequestHost(req) {
  for (const headerName of ["x-forwarded-host", "host"]) {
    const first = getHeader(req, headerName).split(",").map((p) => p.trim()).find(Boolean);
    if (first) return first.toLowerCase();
  }
  return "";
}

function isAllowedSourceUrl(rawUrl, allowedOrigins, requestHost) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  if (allowedOrigins.has(parsed.origin.toLowerCase())) return true;
  return Boolean(requestHost && parsed.host.toLowerCase() === requestHost);
}

function verifySameOriginRequest(req, options = {}) {
  if (getHeader(req, "sec-fetch-site").toLowerCase() === "cross-site") return forbiddenOrigin();

  const requestHost = resolveRequestHost(req);
  const allowedOrigins = options.allowedOrigins instanceof Set
    ? new Set(Array.from(options.allowedOrigins, (v) => String(v || "").trim().toLowerCase()).filter(Boolean))
    : parseAllowedOrigins(options.allowedOriginsEnv !== undefined ? options.allowedOriginsEnv : process.env.ATELIER_ALLOWED_ORIGINS);

  const origin = getHeader(req, "origin");
  if (origin) {
    if (origin.toLowerCase() === "null") return forbiddenOrigin();
    return isAllowedSourceUrl(origin, allowedOrigins, requestHost) ? { ok: true } : forbiddenOrigin();
  }

  const method = String((req && req.method) || "").toUpperCase();
  if (MUTATING_METHODS.has(method)) {
    const referer = getHeader(req, "referer");
    if (referer && !isAllowedSourceUrl(referer, allowedOrigins, requestHost)) {
      return forbiddenOrigin();
    }
  }
  return { ok: true };
}

function requireJsonContentType(req) {
  const mime = getHeader(req, "content-type").toLowerCase().split(";")[0].trim();
  return mime === "application/json"
    ? { ok: true }
    : fail(415, "UNSUPPORTED_MEDIA_TYPE", "請求標頭 Content-Type 必須為 application/json");
}

function applyRateLimitHeaders(res, rl, limit) {
  if (!res || typeof res.setHeader !== "function" || !rl || typeof rl !== "object") return;
  const resolvedLimit = limit !== undefined && limit !== null ? limit : rl.limit;
  if (resolvedLimit !== undefined && resolvedLimit !== null && Number.isFinite(Number(resolvedLimit))) {
    res.setHeader("X-RateLimit-Limit", String(Math.max(0, Math.trunc(Number(resolvedLimit)))));
  }
  const remaining = Number.isFinite(Number(rl.remaining)) ? Math.max(0, Math.trunc(Number(rl.remaining))) : 0;
  res.setHeader("X-RateLimit-Remaining", String(remaining));
  res.setHeader("X-RateLimit-Reset", String(Math.ceil((Number(rl.resetAt) || Date.now()) / 1000)));
}

module.exports = {
  LETTER_ID_REGEX,
  MAX_URL_LENGTH,
  ALLOWED_CLIENT_ID,
  isValidLetterId,
  isUrlTooLong,
  verifyClientHeader,
  parseAllowedOrigins,
  verifySameOriginRequest,
  requireJsonContentType,
  applyRateLimitHeaders
};
