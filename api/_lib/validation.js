"use strict";

const crypto = require("node:crypto");
const {
  RECIPIENT_MAP,
  LIMITS,
  DEVICE_TOKEN_REGEX,
  DEFAULT_AUTHOR
} = require("./constants");

const DEFAULT_TOKEN_SECRET = "atelier-ive-default-salt-v1";

function validateDeviceToken(raw) {
  if (typeof raw !== "string") {
    return { valid: false, token: "", error: "缺少裝置識別碼" };
  }
  const token = raw.trim();
  if (!token) {
    return { valid: false, token: "", error: "缺少裝置識別碼" };
  }
  if (!DEVICE_TOKEN_REGEX.test(token)) {
    return { valid: false, token: "", error: "裝置識別碼格式無效" };
  }
  return { valid: true, token };
}

function hashIdentifier(value, secret) {
  const resolvedSecret =
    secret || process.env.ATELIER_TOKEN_SECRET || DEFAULT_TOKEN_SECRET;
  return crypto
    .createHmac("sha256", resolvedSecret)
    .update(String(value ?? ""))
    .digest("hex");
}

const ZERO_WIDTH_AND_BIDI_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

function sanitizeText(str, options = {}) {
  if (typeof str !== "string") return "";

  const { maxLength, allowNewlines = false } = options;

  let text = str.replace(/\r\n?/g, "\n");
  text = text.replace(ZERO_WIDTH_AND_BIDI_REGEX, "");
  if (allowNewlines) {
    text = text.replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, "");
    text = text.replace(/\n{3,}/g, "\n\n");
  } else {
    text = text.replace(/[\u0000-\u001F\u007F-\u009F]/g, "");
  }

  text = text.trim();

  if (typeof maxLength === "number" && Number.isFinite(maxLength) && maxLength >= 0) {
    const codePoints = Array.from(text);
    if (codePoints.length > maxLength) {
      text = codePoints.slice(0, maxLength).join("").trim();
    }
  }

  return text;
}

function detectSuspiciousContent(text) {
  if (typeof text !== "string" || !text) return false;
  const normalized = text.replace(ZERO_WIDTH_AND_BIDI_REGEX, "");
  if (/<script/i.test(normalized)) return true;
  if (/javascript:/i.test(normalized)) return true;
  if (/data:text\/html/i.test(normalized)) return true;
  if (/\bon(?:error|load|click|mouseover|focus)\s*=/i.test(normalized)) return true;
  const urlMatches = normalized.match(/(?:https?:\/\/|www\.)\S+/gi);
  if (urlMatches && urlMatches.length >= 2) return true;
  return false;
}

function validateLetterInput(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: "請提供有效的短箋表單內容"
    };
  }

  if (
    payload.website !== undefined &&
    payload.website !== null &&
    (typeof payload.website !== "string" || payload.website.trim().length > 0)
  ) {
    return {
      ok: false,
      status: 400,
      code: "SPAM_DETECTED",
      message: "偵測到異常提交，請重新確認表單內容"
    };
  }

  const to = typeof payload.to === "string" ? payload.to.trim() : "";
  if (!Object.prototype.hasOwnProperty.call(RECIPIENT_MAP, to)) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: "請選擇正確的收件對象"
    };
  }

  if (
    payload.author !== undefined &&
    payload.author !== null &&
    typeof payload.author !== "string"
  ) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: "署名格式不正確"
    };
  }

  const cleanedAuthor = sanitizeText(payload.author || "", {
    allowNewlines: false
  });
  if (Array.from(cleanedAuthor).length > LIMITS.authorMax) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: `署名不可超過 ${LIMITS.authorMax} 個字元`
    };
  }
  const author = cleanedAuthor || DEFAULT_AUTHOR;

  if (typeof payload.body !== "string") {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: `請至少輸入 ${LIMITS.bodyMin} 個字的心意短箋`
    };
  }

  const body = sanitizeText(payload.body, { allowNewlines: true });
  const bodyLength = Array.from(body).length;
  if (bodyLength < LIMITS.bodyMin) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: `請至少輸入 ${LIMITS.bodyMin} 個字的心意短箋`
    };
  }
  if (bodyLength > LIMITS.bodyMax) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: `短箋內容不可超過 ${LIMITS.bodyMax} 個字元`
    };
  }

  if (detectSuspiciousContent(cleanedAuthor) || detectSuspiciousContent(body)) {
    return {
      ok: false,
      status: 400,
      code: "SPAM_DETECTED",
      message: "偵測到疑似廣告或異常腳本內容，請移除後再試"
    };
  }

  return {
    ok: true,
    data: {
      to,
      toLabel: RECIPIENT_MAP[to],
      author,
      body
    }
  };
}

function parseListQuery(query) {
  const q = query && typeof query === "object" ? query : {};

  const pickFirst = (val) => (Array.isArray(val) ? val[0] : val);

  const rawTo = pickFirst(q.to);
  const toCandidate = typeof rawTo === "string" ? rawTo.trim() : "";
  const to =
    toCandidate && Object.prototype.hasOwnProperty.call(RECIPIENT_MAP, toCandidate)
      ? toCandidate
      : "all";

  const rawSort = pickFirst(q.sort);
  const sortCandidate = typeof rawSort === "string" ? rawSort.trim() : "";
  const sort = sortCandidate === "popular" ? "popular" : "newest";

  const rawLimit = pickFirst(q.limit);
  let limit = LIMITS.defaultLimit;
  if (rawLimit !== undefined && rawLimit !== null && String(rawLimit).trim() !== "") {
    const parsedLimit = Number.parseInt(String(rawLimit), 10);
    if (Number.isFinite(parsedLimit)) {
      limit = Math.min(LIMITS.maxLimit, Math.max(1, parsedLimit));
    }
  }

  const rawOffset = pickFirst(q.offset);
  let offset = 0;
  if (rawOffset !== undefined && rawOffset !== null && String(rawOffset).trim() !== "") {
    const parsedOffset = Number.parseInt(String(rawOffset), 10);
    if (Number.isFinite(parsedOffset) && parsedOffset >= 0) {
      offset = parsedOffset;
    }
  }

  return { to, sort, limit, offset };
}

function formatDisplayDate(input = new Date()) {
  const date = input instanceof Date ? input : new Date(input);
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(safeDate);

  const map = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }
  return `${map.year}.${map.month}.${map.day}`;
}

module.exports = {
  validateDeviceToken,
  hashIdentifier,
  sanitizeText,
  detectSuspiciousContent,
  validateLetterInput,
  parseListQuery,
  formatDisplayDate
};
