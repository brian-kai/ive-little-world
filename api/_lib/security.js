"use strict";

const { getHeader } = require("./http");

const LETTER_ID_REGEX = /^[A-Za-z0-9_-]{1,80}$/;
const MAX_URL_LENGTH = 2048;
const ALLOWED_CLIENT_ID = "atelier-ive-web";
const MUTATING_METHODS = new Set(["POST", "DELETE", "PUT", "PATCH"]);

function isValidLetterId(id) {
  return typeof id === "string" && LETTER_ID_REGEX.test(id);
}

function isUrlTooLong(req) {
  return String((req && req.url) || "").length > MAX_URL_LENGTH;
}

function verifyClientHeader(req) {
  const clientHeader = getHeader(req, "x-atelier-client");
  if (!clientHeader) {
    return { ok: true };
  }
  if (clientHeader !== ALLOWED_CLIENT_ID) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_CLIENT",
      message: "無效的用戶端識別標頭"
    };
  }
  return { ok: true };
}

function parseAllowedOrigins(envVal = process.env.ATELIER_ALLOWED_ORIGINS) {
  const set = new Set();
  if (typeof envVal !== "string" || !envVal.trim()) {
    return set;
  }
  for (const part of envVal.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (
        (parsed.protocol === "http:" || parsed.protocol === "https:") &&
        parsed.origin &&
        parsed.origin !== "null"
      ) {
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
    const raw = getHeader(req, headerName);
    if (!raw) continue;
    const first = raw
      .split(",")
      .map((part) => part.trim())
      .find(Boolean);
    if (first) {
      return first.toLowerCase();
    }
  }
  return "";
}

function forbiddenOriginResult() {
  return {
    ok: false,
    status: 403,
    code: "FORBIDDEN_ORIGIN",
    message: "拒絕跨來源 API 存取"
  };
}

function verifySameOriginRequest(req, options = {}) {
  const secFetchSite = getHeader(req, "sec-fetch-site").toLowerCase();
  if (secFetchSite === "cross-site") {
    return forbiddenOriginResult();
  }

  const requestHost = resolveRequestHost(req);
  const allowedOrigins =
    options.allowedOrigins instanceof Set
      ? new Set(
          Array.from(options.allowedOrigins, (v) =>
            String(v || "").trim().toLowerCase()
          ).filter(Boolean)
        )
      : parseAllowedOrigins(
          options.allowedOriginsEnv !== undefined
            ? options.allowedOriginsEnv
            : process.env.ATELIER_ALLOWED_ORIGINS
        );

  const origin = getHeader(req, "origin");
  if (origin) {
    if (origin.toLowerCase() === "null") {
      return forbiddenOriginResult();
    }
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      return forbiddenOriginResult();
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return forbiddenOriginResult();
    }
    if (allowedOrigins.has(parsed.origin.toLowerCase())) {
      return { ok: true };
    }
    if (!requestHost || parsed.host.toLowerCase() !== requestHost) {
      return forbiddenOriginResult();
    }
    return { ok: true };
  }

  const method = String((req && req.method) || "").toUpperCase();
  if (MUTATING_METHODS.has(method)) {
    const referer = getHeader(req, "referer");
    if (referer) {
      let refUrl;
      try {
        refUrl = new URL(referer);
      } catch {
        return forbiddenOriginResult();
      }
      if (refUrl.protocol !== "http:" && refUrl.protocol !== "https:") {
        return forbiddenOriginResult();
      }
      if (allowedOrigins.has(refUrl.origin.toLowerCase())) {
        return { ok: true };
      }
      if (requestHost && refUrl.host.toLowerCase() === requestHost) {
        return { ok: true };
      }
      return forbiddenOriginResult();
    }
  }

  return { ok: true };
}

function requireJsonContentType(req) {
  const ct = getHeader(req, "content-type");
  const mime = ct.toLowerCase().split(";")[0].trim();
  if (mime !== "application/json") {
    return {
      ok: false,
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: "請求標頭 Content-Type 必須為 application/json"
    };
  }
  return { ok: true };
}

function applyRateLimitHeaders(res, rl, limit) {
  if (!res || typeof res.setHeader !== "function" || !rl || typeof rl !== "object") {
    return;
  }
  const resolvedLimit =
    limit !== undefined && limit !== null ? limit : rl.limit;
  if (
    resolvedLimit !== undefined &&
    resolvedLimit !== null &&
    Number.isFinite(Number(resolvedLimit))
  ) {
    res.setHeader(
      "X-RateLimit-Limit",
      String(Math.max(0, Math.trunc(Number(resolvedLimit))))
    );
  }
  const remaining = Number.isFinite(Number(rl.remaining))
    ? Math.max(0, Math.trunc(Number(rl.remaining)))
    : 0;
  const resetEpochSec = Math.ceil((Number(rl.resetAt) || Date.now()) / 1000);
  res.setHeader("X-RateLimit-Remaining", String(remaining));
  res.setHeader("X-RateLimit-Reset", String(resetEpochSec));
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
