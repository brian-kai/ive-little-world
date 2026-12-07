"use strict";

const { sanitizeText, detectSuspiciousContent } = require("./validation");

const VALID_CONCERT_CATEGORIES = ["full-show", "fancam", "festival", "vlog"];
const CONCERT_ID_REGEX = /^c_[a-zA-Z0-9_-]{8,32}$/;
const YT_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const DURATION_REGEX = /^(?:\d{1,2}:[0-5]\d:[0-5]\d|\d{1,2}:[0-5]\d)$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_YT_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
  "www.youtu.be"
]);

const isValidConcertId = (id) => typeof id === "string" && CONCERT_ID_REGEX.test(id);

function isValidIsoDate(value) {
  if (typeof value !== "string" || !DATE_REGEX.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const parsed = new Date(0);
  parsed.setUTCFullYear(year, month - 1, day);
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

function parseYouTubeId(urlOrId) {
  if (typeof urlOrId !== "string") return null;
  const trimmed = urlOrId.trim();
  if (!trimmed) return null;
  if (YT_ID_REGEX.test(trimmed)) return trimmed;

  let candidateUrl = trimmed;
  if (/^(www\.|m\.|music\.)?(youtube\.com|youtube-nocookie\.com|youtu\.be)\//i.test(candidateUrl)) {
    candidateUrl = "https://" + candidateUrl;
  }
  let parsed;
  try {
    parsed = new URL(candidateUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YT_HOSTS.has(host)) return null;

  const segments = parsed.pathname.split("/").filter(Boolean);
  let id = "";
  if (host === "youtu.be" || host === "www.youtu.be") {
    id = segments[0] || "";
  } else if (segments[0] === "watch" || parsed.searchParams.has("v")) {
    id = parsed.searchParams.get("v") || "";
  } else if (segments.length >= 2 && ["embed", "shorts", "live", "v"].includes(segments[0])) {
    id = segments[1] || "";
  }
  return YT_ID_REGEX.test(id) ? id : null;
}

function cleanStringList(value, arrayErr, countErr, typeErr, emptyErr, lenErr, maxItems, maxChars, errors) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return errors.push(arrayErr), [];
  if (value.length > maxItems) return errors.push(countErr), [];
  const out = [];
  for (const item of value) {
    if (typeof item !== "string") {
      errors.push(typeErr);
      break;
    }
    const cleaned = sanitizeText(item);
    if (!cleaned) {
      errors.push(emptyErr);
      break;
    }
    if (Array.from(cleaned).length > maxChars) {
      errors.push(lenErr);
      break;
    }
    out.push(cleaned);
  }
  return out;
}

function validateConcertInput(payload) {
  const errors = [];
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, errors: ["concert payload must be an object"] };
  }

  const strField = (val, allowNewlines) => sanitizeText(val !== undefined && val !== null ? String(val) : "", { allowNewlines });
  const title = sanitizeText(typeof payload.title === "string" ? payload.title : "");
  if (!title || Array.from(title).length > 120) errors.push("title is required and must be between 1 and 120 characters");

  const subtitle = strField(payload.subtitle);
  if (Array.from(subtitle).length > 160) errors.push("subtitle cannot exceed 160 characters");

  const rawDate = typeof payload.date === "string" ? payload.date.trim() : "";
  if (!isValidIsoDate(rawDate)) errors.push("date must be a valid YYYY-MM-DD calendar date");

  const venue = sanitizeText(typeof payload.venue === "string" ? payload.venue : "");
  if (!venue || Array.from(venue).length > 100) errors.push("venue is required and must be between 1 and 100 characters");

  const city = strField(payload.city);
  if (Array.from(city).length > 60) errors.push("city cannot exceed 60 characters");

  const rawCategory = typeof payload.category === "string" ? payload.category.trim() : "";
  if (!VALID_CONCERT_CATEGORIES.includes(rawCategory)) {
    errors.push(`category must be one of: ${VALID_CONCERT_CATEGORIES.join(", ")}`);
  }

  const rawYoutube = payload.youtubeUrl !== undefined
    ? payload.youtubeUrl
    : payload.youtubeId !== undefined
      ? payload.youtubeId
      : payload.source && payload.source.type === "youtube"
        ? payload.source.src
        : undefined;
  const youtubeId = parseYouTubeId(rawYoutube);
  if (!youtubeId) errors.push("youtubeUrl must be a valid YouTube URL or 11-character video ID");

  const rawDuration = payload.duration !== undefined && payload.duration !== null ? String(payload.duration).trim() : "";
  let duration = "";
  if (rawDuration) {
    if (!DURATION_REGEX.test(rawDuration)) errors.push("duration must match MM:SS or H:MM:SS format");
    else duration = rawDuration;
  }

  const description = strField(payload.description, true);
  if (Array.from(description).length > 600) errors.push("description cannot exceed 600 characters");

  const setlist = cleanStringList(
    payload.setlist,
    "setlist must be an array",
    "setlist cannot exceed 40 tracks",
    "setlist tracks must be strings",
    "setlist tracks cannot be empty",
    "setlist track cannot exceed 100 characters",
    40,
    100,
    errors
  );
  const tags = cleanStringList(
    payload.tags,
    "tags must be an array",
    "tags cannot exceed 12 items",
    "tags must be strings",
    "tags cannot be empty",
    "tag cannot exceed 30 characters",
    12,
    30,
    errors
  );

  if (detectSuspiciousContent([title, subtitle, venue, city, description, ...setlist, ...tags].join(" "))) {
    return { valid: false, errors: ["detected suspicious or XSS content"] };
  }
  if (errors.length > 0) return { valid: false, errors };

  return {
    valid: true,
    data: { title, subtitle, date: rawDate, venue, city, category: rawCategory, youtubeId, duration, description, setlist, tags }
  };
}

module.exports = {
  VALID_CONCERT_CATEGORIES,
  CONCERT_ID_REGEX,
  isValidConcertId,
  isValidIsoDate,
  parseYouTubeId,
  validateConcertInput
};
