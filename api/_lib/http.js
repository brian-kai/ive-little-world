"use strict";

const { LIMITS } = require("./constants");

function createHttpError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function setStandardHeaders(res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Vary", "Origin");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
}

function sendJson(res, statusCode, payload, extraHeaders) {
  setStandardHeaders(res);
  if (extraHeaders && typeof extraHeaders === "object") {
    for (const [key, value] of Object.entries(extraHeaders)) {
      if (value !== undefined && value !== null) {
        res.setHeader(key, String(value));
      }
    }
  }
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

function sendError(res, statusCode, code, message, extraHeaders) {
  sendJson(
    res,
    statusCode,
    {
      ok: false,
      error: {
        code,
        message
      }
    },
    extraHeaders
  );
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

  if (req && req.body !== undefined) {
    if (req.body === null) return {};
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > limit) {
        throw createHttpError(413, "PAYLOAD_TOO_LARGE", "請求內容超過大小上限");
      }
      return parseJsonString(req.body.toString("utf8"));
    }
    if (typeof req.body === "string") {
      if (Buffer.byteLength(req.body, "utf8") > limit) {
        throw createHttpError(413, "PAYLOAD_TOO_LARGE", "請求內容超過大小上限");
      }
      return parseJsonString(req.body);
    }
    if (typeof req.body === "object") {
      const serializedSize = Buffer.byteLength(JSON.stringify(req.body), "utf8");
      if (serializedSize > limit) {
        throw createHttpError(413, "PAYLOAD_TOO_LARGE", "請求內容超過大小上限");
      }
      return req.body;
    }
    return req.body;
  }

  const contentLengthRaw = getHeader(req, "content-length");
  if (contentLengthRaw) {
    const contentLength = Number.parseInt(contentLengthRaw, 10);
    if (Number.isFinite(contentLength) && contentLength > limit) {
      throw createHttpError(413, "PAYLOAD_TOO_LARGE", "請求內容超過大小上限");
    }
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const finishError = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const finishSuccess = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    if (!req || typeof req.on !== "function") {
      finishSuccess({});
      return;
    }

    req.on("data", (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8");
      totalBytes += buf.length;
      if (totalBytes > limit) {
        if (typeof req.pause === "function") {
          try {
            req.pause();
          } catch {
            // ignore stream pause errors
          }
        }
        finishError(createHttpError(413, "PAYLOAD_TOO_LARGE", "請求內容超過大小上限"));
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      if (settled) return;
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        finishSuccess(parseJsonString(raw));
      } catch (err) {
        finishError(err);
      }
    });

    req.on("error", (err) => {
      finishError(err);
    });
  });
}

function getHeader(req, headerName) {
  const headers = req && req.headers;
  if (!headers || typeof headers !== "object") return "";
  const target = String(headerName).toLowerCase();
  let raw = headers[target];
  if (raw === undefined) {
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === target) {
        raw = v;
        break;
      }
    }
  }
  if (Array.isArray(raw)) {
    raw = raw[0];
  }
  return typeof raw === "string" ? raw.trim() : "";
}

function getQueryParams(req) {
  const out = {};
  try {
    const url = new URL((req && req.url) || "/", "http://localhost");
    for (const [key, value] of url.searchParams.entries()) {
      out[key] = value;
    }
  } catch {
    // ignore malformed URL
  }

  if (req && req.query && typeof req.query === "object") {
    for (const [key, value] of Object.entries(req.query)) {
      if (value !== undefined) {
        out[key] = Array.isArray(value) ? value[0] : value;
      }
    }
  }
  return out;
}

function getLetterIdFromRequest(req) {
  if (req && req.query && req.query.id !== undefined) {
    const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
    if (typeof rawId === "string" && rawId.trim()) {
      return rawId.trim();
    }
  }

  try {
    const url = new URL((req && req.url) || "/", "http://localhost");
    const match = url.pathname.match(/^\/api\/letters\/([^/?#]+?)(?:\/like)?\/?$/);
    if (!match) return null;
    const decoded = decodeURIComponent(match[1]).trim();
    return decoded || null;
  } catch {
    return null;
  }
}

function getConcertIdFromRequest(req) {
  if (req && req.query && req.query.id !== undefined) {
    const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
    if (typeof rawId === "string" && rawId.trim()) {
      return rawId.trim();
    }
  }

  try {
    const url = new URL((req && req.url) || "/", "http://localhost");
    const match = url.pathname.match(/^\/api\/concerts\/([^/?#]+?)\/?$/);
    if (!match) return null;
    const decoded = decodeURIComponent(match[1]).trim();
    return decoded || null;
  } catch {
    return null;
  }
}

function getDeviceToken(req) {
  return getHeader(req, "x-atelier-device-token");
}

function sanitizeIp(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\u0000-\u001F\u007F-\u009F\s]+/g, "").slice(0, 64);
}

function getClientIp(req) {
  const vff = getHeader(req, "x-vercel-forwarded-for");
  if (vff) {
    const parts = vff
      .split(",")
      .map((part) => sanitizeIp(part))
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }

  const cfIp = sanitizeIp(getHeader(req, "cf-connecting-ip"));
  if (cfIp) return cfIp;

  const realIp = sanitizeIp(getHeader(req, "x-real-ip"));
  if (realIp) return realIp;

  const xff = getHeader(req, "x-forwarded-for");
  if (xff) {
    const first = xff
      .split(",")
      .map((part) => sanitizeIp(part))
      .find(Boolean);
    if (first) return first;
  }

  const remote = sanitizeIp(
    (req && req.socket && req.socket.remoteAddress) ||
      (req && req.connection && req.connection.remoteAddress) ||
      ""
  );
  return remote || "unknown";
}

function handleOptions(req, res, allowedMethods = ["GET", "OPTIONS"]) {
  if (!req || req.method !== "OPTIONS") return false;
  setStandardHeaders(res);
  const allowValue = Array.isArray(allowedMethods)
    ? allowedMethods.join(", ")
    : String(allowedMethods || "GET, OPTIONS");
  res.setHeader("Allow", allowValue);
  res.statusCode = 204;
  res.end();
  return true;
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
  handleOptions
};
