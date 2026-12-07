"use strict";

const crypto = require("node:crypto");
const { RECIPIENT_MAP, LIMITS, DEVICE_TOKEN_REGEX, DEFAULT_AUTHOR, hasRecipient } = require("./constants");

const DEFAULT_TOKEN_SECRET = "atelier-ive-default-salt-v1";
const ZERO_WIDTH_AND_BIDI_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
const TAIPEI_DATE_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});
const TAIPEI_DST_CUTOFF_MS = 315532800000;
const TAIPEI_OFFSET_MS = 8 * 3600 * 1000;
let lastTaipeiDayKey = -1;
let lastTaipeiDayStr = "";

const fail = (code, message, status = 400) => ({ ok: false, status, code, message });

function validateDeviceToken(raw) {
  if (typeof raw !== "string") return { valid: false, token: "", error: "缺少裝置識別碼" };
  const token = raw.trim();
  if (!token) return { valid: false, token: "", error: "缺少裝置識別碼" };
  if (!DEVICE_TOKEN_REGEX.test(token)) return { valid: false, token: "", error: "裝置識別碼格式無效" };
  return { valid: true, token };
}

function hashIdentifier(value, secret) {
  return crypto
    .createHmac("sha256", secret || process.env.ATELIER_TOKEN_SECRET || DEFAULT_TOKEN_SECRET)
    .update(String(value ?? ""))
    .digest("hex");
}

function sanitizeText(str, options = {}) {
  if (typeof str !== "string") return "";
  const { maxLength, allowNewlines = false } = options;
  let text = str.replace(/\r\n?/g, "\n").replace(ZERO_WIDTH_AND_BIDI_REGEX, "");
  text = allowNewlines
    ? text.replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, "").replace(/\n{3,}/g, "\n\n")
    : text.replace(/[\u0000-\u001F\u007F-\u009F]/g, "");
  text = text.trim();

  if (typeof maxLength === "number" && Number.isFinite(maxLength) && maxLength >= 0) {
    const codePoints = Array.from(text);
    if (codePoints.length > maxLength) text = codePoints.slice(0, maxLength).join("").trim();
  }
  return text;
}

function detectSuspiciousContent(text) {
  if (typeof text !== "string" || !text) return false;
  const n = text.replace(ZERO_WIDTH_AND_BIDI_REGEX, "");
  if (
    /<script/i.test(n) ||
    /javascript\s*:/i.test(n) ||
    /data\s*:\s*text\/html/i.test(n) ||
    /\bon(?:error|load|click|mouseover|focus)\s*=/i.test(n)
  ) {
    return true;
  }
  const urlMatches = n.match(/(?:https?:\/\/|www\.)\S+/gi);
  return Boolean(urlMatches && urlMatches.length >= 2);
}

function validateLetterInput(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return fail("VALIDATION_ERROR", "請提供有效的短箋表單內容");
  }
  if (payload.website !== undefined && payload.website !== null && (typeof payload.website !== "string" || payload.website.trim().length > 0)) {
    return fail("SPAM_DETECTED", "偵測到異常提交，請重新確認表單內容");
  }
  const to = typeof payload.to === "string" ? payload.to.trim() : "";
  if (!hasRecipient(to)) return fail("VALIDATION_ERROR", "請選擇正確的收件對象");
  if (payload.author !== undefined && payload.author !== null && typeof payload.author !== "string") {
    return fail("VALIDATION_ERROR", "署名格式不正確");
  }

  const cleanedAuthor = sanitizeText(payload.author || "", { allowNewlines: false });
  if (Array.from(cleanedAuthor).length > LIMITS.authorMax) {
    return fail("VALIDATION_ERROR", `署名不可超過 ${LIMITS.authorMax} 個字元`);
  }
  const author = cleanedAuthor || DEFAULT_AUTHOR;

  if (typeof payload.body !== "string") {
    return fail("VALIDATION_ERROR", `請至少輸入 ${LIMITS.bodyMin} 個字的心意短箋`);
  }
  const body = sanitizeText(payload.body, { allowNewlines: true });
  const bodyLen = Array.from(body).length;
  if (bodyLen < LIMITS.bodyMin) return fail("VALIDATION_ERROR", `請至少輸入 ${LIMITS.bodyMin} 個字的心意短箋`);
  if (bodyLen > LIMITS.bodyMax) return fail("VALIDATION_ERROR", `短箋內容不可超過 ${LIMITS.bodyMax} 個字元`);

  if (detectSuspiciousContent(cleanedAuthor) || detectSuspiciousContent(body)) {
    return fail("SPAM_DETECTED", "偵測到疑似廣告或異常腳本內容，請移除後再試");
  }

  return { ok: true, data: { to, toLabel: RECIPIENT_MAP[to], author, body } };
}

function parseIntParam(raw, fallback, min, max = Infinity) {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === undefined || val === null || String(val).trim() === "") return fallback;
  const parsed = Number.parseInt(String(val), 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(max, parsed);
}

function parseListQuery(query) {
  const q = query && typeof query === "object" ? query : {};
  const firstStr = (v) => {
    const raw = Array.isArray(v) ? v[0] : v;
    return typeof raw === "string" ? raw.trim() : "";
  };
  const toCandidate = firstStr(q.to);
  return {
    to: hasRecipient(toCandidate) ? toCandidate : "all",
    sort: firstStr(q.sort) === "popular" ? "popular" : "newest",
    limit: parseIntParam(q.limit, LIMITS.defaultLimit, -Infinity, LIMITS.maxLimit) < 1 ? 1 : parseIntParam(q.limit, LIMITS.defaultLimit, -Infinity, LIMITS.maxLimit),
    offset: parseIntParam(q.offset, 0, 0)
  };
}

function formatDisplayDate(input = new Date()) {
  const ms = typeof input === "number" ? input : input instanceof Date ? input.getTime() : Date.parse(String(input));
  const safeMs = Number.isFinite(ms) ? ms : Date.now();
  if (safeMs >= TAIPEI_DST_CUTOFF_MS) {
    const taipeiMs = safeMs + TAIPEI_OFFSET_MS;
    const dayKey = Math.floor(taipeiMs / 86400000);
    if (dayKey === lastTaipeiDayKey) return lastTaipeiDayStr;
    const d = new Date(taipeiMs);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    lastTaipeiDayKey = dayKey;
    lastTaipeiDayStr = `${y}.${m < 10 ? "0" : ""}${m}.${day < 10 ? "0" : ""}${day}`;
    return lastTaipeiDayStr;
  }
  const map = {};
  for (const part of TAIPEI_DATE_FMT.formatToParts(new Date(safeMs))) {
    if (part.type !== "literal") map[part.type] = part.value;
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
