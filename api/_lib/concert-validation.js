"use strict";

const { sanitizeText, detectSuspiciousContent } = require("./validation");

const VALID_CONCERT_CATEGORIES = ["full-show", "fancam", "festival", "vlog"];
const CONCERT_ID_REGEX = /^c_[a-zA-Z0-9_-]{8,32}$/;
const YT_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const DURATION_REGEX = /^\d{1,2}:\d{2}(:\d{2})?$/;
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

function isValidConcertId(id) {
  return typeof id === "string" && CONCERT_ID_REGEX.test(id);
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || !DATE_REGEX.test(value)) return false;
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function parseYouTubeId(urlOrId) {
  if (typeof urlOrId !== "string") return null;
  const trimmed = urlOrId.trim();
  if (!trimmed) return null;

  if (YT_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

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

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YT_HOSTS.has(host)) {
    return null;
  }

  const pathSegments = parsed.pathname.split("/").filter(Boolean);

  if (host === "youtu.be" || host === "www.youtu.be") {
    const id = pathSegments[0] || "";
    return YT_ID_REGEX.test(id) ? id : null;
  }

  if (pathSegments[0] === "watch" || parsed.searchParams.has("v")) {
    const v = parsed.searchParams.get("v") || "";
    return YT_ID_REGEX.test(v) ? v : null;
  }

  if (
    pathSegments.length >= 2 &&
    (pathSegments[0] === "embed" ||
      pathSegments[0] === "shorts" ||
      pathSegments[0] === "live" ||
      pathSegments[0] === "v")
  ) {
    const id = pathSegments[1] || "";
    return YT_ID_REGEX.test(id) ? id : null;
  }

  return null;
}

function validateConcertInput(payload) {
  const errors = [];

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, errors: ["concert payload must be an object"] };
  }

  // Title: 1..120 required
  const rawTitle = typeof payload.title === "string" ? payload.title : "";
  const title = sanitizeText(rawTitle, { maxLength: 120 });
  if (!title || Array.from(title).length > 120) {
    errors.push("title is required and must be between 1 and 120 characters");
  }

  // Subtitle: 0..160 optional
  const rawSubtitle = payload.subtitle !== undefined && payload.subtitle !== null ? String(payload.subtitle) : "";
  const subtitle = sanitizeText(rawSubtitle, { maxLength: 160 });
  if (Array.from(subtitle).length > 160) {
    errors.push("subtitle cannot exceed 160 characters");
  }

  // Date: YYYY-MM-DD valid calendar date required
  const rawDate = typeof payload.date === "string" ? payload.date.trim() : "";
  if (!isValidIsoDate(rawDate)) {
    errors.push("date must be a valid YYYY-MM-DD calendar date");
  }

  // Venue: 1..100 required
  const rawVenue = typeof payload.venue === "string" ? payload.venue : "";
  const venue = sanitizeText(rawVenue, { maxLength: 100 });
  if (!venue || Array.from(venue).length > 100) {
    errors.push("venue is required and must be between 1 and 100 characters");
  }

  // City: 0..60 optional
  const rawCity = payload.city !== undefined && payload.city !== null ? String(payload.city) : "";
  const city = sanitizeText(rawCity, { maxLength: 60 });
  if (Array.from(city).length > 60) {
    errors.push("city cannot exceed 60 characters");
  }

  // Category: in VALID_CATEGORIES
  const rawCategory = typeof payload.category === "string" ? payload.category.trim() : "";
  if (!VALID_CONCERT_CATEGORIES.includes(rawCategory)) {
    errors.push(`category must be one of: ${VALID_CONCERT_CATEGORIES.join(", ")}`);
  }

  // YouTube URL / ID
  const rawYoutube = payload.youtubeUrl !== undefined ? payload.youtubeUrl : payload.youtubeId;
  const youtubeId = parseYouTubeId(rawYoutube);
  if (!youtubeId) {
    errors.push("youtubeUrl must be a valid YouTube URL or 11-character video ID");
  }

  // Duration: optional empty or MM:SS or H:MM:SS
  const rawDuration = payload.duration !== undefined && payload.duration !== null ? String(payload.duration).trim() : "";
  let duration = "";
  if (rawDuration) {
    if (!DURATION_REGEX.test(rawDuration)) {
      errors.push("duration must match MM:SS or H:MM:SS format");
    } else {
      duration = rawDuration;
    }
  }

  // Description: 0..600 optional
  const rawDesc = payload.description !== undefined && payload.description !== null ? String(payload.description) : "";
  const description = sanitizeText(rawDesc, { maxLength: 600, allowNewlines: true });
  if (Array.from(description).length > 600) {
    errors.push("description cannot exceed 600 characters");
  }

  // Setlist: array of <=40 trimmed non-empty strings each <=100 chars
  let setlist = [];
  if (payload.setlist !== undefined && payload.setlist !== null) {
    if (!Array.isArray(payload.setlist)) {
      errors.push("setlist must be an array");
    } else if (payload.setlist.length > 40) {
      errors.push("setlist cannot exceed 40 tracks");
    } else {
      for (const track of payload.setlist) {
        if (typeof track !== "string") {
          errors.push("setlist tracks must be strings");
          break;
        }
        const cleanedTrack = sanitizeText(track, { maxLength: 100 });
        if (!cleanedTrack) {
          errors.push("setlist tracks cannot be empty");
          break;
        }
        if (Array.from(cleanedTrack).length > 100) {
          errors.push("setlist track cannot exceed 100 characters");
          break;
        }
        setlist.push(cleanedTrack);
      }
    }
  }

  // Tags: array of <=12 trimmed non-empty strings each <=30 chars
  let tags = [];
  if (payload.tags !== undefined && payload.tags !== null) {
    if (!Array.isArray(payload.tags)) {
      errors.push("tags must be an array");
    } else if (payload.tags.length > 12) {
      errors.push("tags cannot exceed 12 items");
    } else {
      for (const tag of payload.tags) {
        if (typeof tag !== "string") {
          errors.push("tags must be strings");
          break;
        }
        const cleanedTag = sanitizeText(tag, { maxLength: 30 });
        if (!cleanedTag) {
          errors.push("tags cannot be empty");
          break;
        }
        if (Array.from(cleanedTag).length > 30) {
          errors.push("tag cannot exceed 30 characters");
          break;
        }
        tags.push(cleanedTag);
      }
    }
  }

  // Suspicious content check
  const textToCheck = [title, subtitle, venue, city, description, ...setlist, ...tags].join(" ");
  if (detectSuspiciousContent(textToCheck)) {
    return {
      valid: false,
      errors: ["detected suspicious or XSS content"]
    };
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      title,
      subtitle,
      date: rawDate,
      venue,
      city,
      category: rawCategory,
      youtubeId,
      duration,
      description,
      setlist,
      tags
    }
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
