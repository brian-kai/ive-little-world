/* ==========================================================================
   ATELIER IVE — Dedicated Member Profile Page Engine
   Pure Testable Helpers + Progressive-Enhancement Monograph Controller
   ========================================================================== */

(function () {
  "use strict";

  const MEMBER_IDS = Object.freeze([
    "yujin",
    "gaeul",
    "rei",
    "wonyoung",
    "liz",
    "leeseo"
  ]);

  const STORAGE_KEYS = Object.freeze({
    bias: "atelier_ive_bias_v1",
    pass: "atelier_ive_pass_v1",
    deviceToken: "atelier_ive_device_token_v1",
    localLetters: "atelier_ive_letters_v1",
    localLiked: "atelier_ive_liked_v1"
  });

  const TOKEN_REGEX = /^[A-Za-z0-9_-]{16,128}$/;
  const TOKEN_ALPHABET =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
  const MAX_AUTHOR_CHARS = 24;
  const MIN_BODY_CHARS = 4;
  const MAX_BODY_CHARS = 260;
  const INVISIBLE_BIDI_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
  const ATELIER_CLIENT_HEADER = "atelier-ive-web";
  const DEFAULT_SECURITY_BADGE_TEXT =
    "⛨ 同源 API 防護 · 頻率限制 · 匿名雜湊驗證已啟用";

  const RECIPIENT_LABEL_MAP = Object.freeze({
    OT6: "致 IVE 全體",
    yujin: "致 安俞真",
    gaeul: "致 金秋天",
    rei: "致 直井怜",
    wonyoung: "致 張員瑛",
    liz: "致 Liz",
    leeseo: "致 李賢瑞"
  });

  const SEED_CREATED_AT_MAP = Object.freeze({
    "seed-1": "2026-12-01T00:00:00.000Z",
    "seed-2": "2026-12-02T00:00:00.000Z",
    "seed-3": "2026-12-03T00:00:00.000Z",
    "seed-4": "2026-12-03T01:00:00.000Z"
  });

  const DEFAULT_PASS_CONFIG = Object.freeze({
    name: "DIVE · BRIAN",
    bias: "OT6 · ALL MUSES",
    era: "REVIVE+ (2026)",
    year: "2021",
    theme: "ivory"
  });

  let audioCtx = null;
  let toastTimer = null;

  /* --------------------------------------------------------------------------
     Pure / Testable Helpers
     -------------------------------------------------------------------------- */

  function safeDecode(value) {
    if (typeof value !== "string") return "";
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }

  function resolveMemberIdFromLocation(
    pathname = "",
    search = "",
    hash = "",
    validIds = MEMBER_IDS
  ) {
    const rawList =
      Array.isArray(validIds) && validIds.length > 0 ? validIds : MEMBER_IDS;
    const validByLower = new Map();
    let fallbackId = "";

    for (let i = 0; i < rawList.length; i += 1) {
      const item = rawList[i];
      if (typeof item !== "string") continue;
      const trimmed = item.trim();
      if (!trimmed) continue;
      const lower = trimmed.toLowerCase();
      if (!validByLower.has(lower)) {
        validByLower.set(lower, trimmed);
      }
      if (!fallbackId) {
        fallbackId = trimmed;
      }
    }

    if (validByLower.has("yujin")) {
      fallbackId = validByLower.get("yujin");
    } else if (!fallbackId) {
      fallbackId = "yujin";
    }

    // 1. /members/<id> or /members/<id>/
    if (typeof pathname === "string" && pathname.trim()) {
      const cleanPathname = pathname.split(/[?#]/)[0].trim();
      const match = /^\/members\/([^/]+)\/?$/i.exec(cleanPathname);
      if (match) {
        const candidate = safeDecode(match[1]).trim().toLowerCase();
        if (validByLower.has(candidate)) {
          return { memberId: validByLower.get(candidate), isFallback: false };
        }
      }
    }

    // 2. ?id=<id>
    if (typeof search === "string" && search.trim()) {
      const rawQuery = search.trim().replace(/^\?/, "");
      try {
        const params = new URLSearchParams(rawQuery);
        const rawId = params.get("id");
        if (typeof rawId === "string" && rawId.trim()) {
          const candidate = rawId.trim().toLowerCase();
          if (validByLower.has(candidate)) {
            return { memberId: validByLower.get(candidate), isFallback: false };
          }
        }
      } catch {
        // Ignore malformed query string
      }
    }

    // 3. #<id>
    if (typeof hash === "string" && hash.trim()) {
      const rawHash = hash.trim().replace(/^#/, "");
      const candidate = safeDecode(rawHash).trim().toLowerCase();
      if (validByLower.has(candidate)) {
        return { memberId: validByLower.get(candidate), isFallback: false };
      }
    }

    // 4. Default fallback
    return { memberId: fallbackId, isFallback: true };
  }

  function buildMemberPageUrl(memberId, currentPathname = "") {
    const cleanId =
      typeof memberId === "string" && memberId.trim()
        ? memberId.trim().toLowerCase()
        : "yujin";
    const cleanPath =
      typeof currentPathname === "string"
        ? currentPathname.split(/[?#]/)[0].trim()
        : "";
    if (cleanPath.toLowerCase().endsWith("member.html")) {
      return `/member.html?id=${encodeURIComponent(cleanId)}`;
    }
    return `/members/${encodeURIComponent(cleanId)}`;
  }

  function resolveRootAssetPath(src) {
    if (typeof src !== "string") return "";
    const trimmed = src.trim();
    if (!trimmed) return "";
    if (/^(?:https?:\/\/|data:|blob:|\/\/)/i.test(trimmed)) {
      return trimmed;
    }
    if (trimmed.startsWith("/")) {
      return trimmed;
    }
    return `/${trimmed.replace(/^(?:\.\/)+/, "")}`;
  }

  function computeMemberAdjacent(memberIds = MEMBER_IDS, activeId = "yujin") {
    const list = (Array.isArray(memberIds) ? memberIds : MEMBER_IDS)
      .filter((id) => typeof id === "string" && id.trim())
      .map((id) => id.trim());

    const total = list.length;
    if (total === 0) {
      return { prevId: null, nextId: null, index: -1, total: 0 };
    }

    const needle = typeof activeId === "string" ? activeId.trim().toLowerCase() : "";
    let index = list.findIndex((id) => id.toLowerCase() === needle);
    if (index === -1) {
      index = 0;
    }

    const prevId = list[(index - 1 + total) % total];
    const nextId = list[(index + 1) % total];
    return { prevId, nextId, index, total };
  }

  function parseReferenceDate(nowDate) {
    if (nowDate instanceof Date && !Number.isNaN(nowDate.getTime())) {
      return nowDate;
    }
    if (typeof nowDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(nowDate.trim())) {
      const [y, m, d] = nowDate.trim().split("-").map(Number);
      return new Date(y, m - 1, d);
    }
    if (nowDate !== undefined && nowDate !== null) {
      const parsed = new Date(nowDate);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed;
      }
    }
    return new Date();
  }

  function computeAgeAndCountdown(isoDate, nowDate) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
      typeof isoDate === "string" ? isoDate.trim() : ""
    );
    if (!match) {
      return {
        birthdayDisplay: "",
        countdownText: "",
        age: 0
      };
    }

    const birthYear = Number(match[1]);
    const birthMonth = Number(match[2]);
    const birthDay = Number(match[3]);
    const birthdayDisplay = `${match[1]}.${match[2]}.${match[3]}`;

    const ref = parseReferenceDate(nowDate);
    const nowYear = ref.getFullYear();
    const nowMonth = ref.getMonth() + 1;
    const nowDay = ref.getDate();

    let age = nowYear - birthYear;
    if (
      nowMonth < birthMonth ||
      (nowMonth === birthMonth && nowDay < birthDay)
    ) {
      age -= 1;
    }
    age = Math.max(0, age);

    const today = new Date(nowYear, nowMonth - 1, nowDay);
    let nextBirthday = new Date(nowYear, birthMonth - 1, birthDay);
    if (nextBirthday < today) {
      nextBirthday = new Date(nowYear + 1, birthMonth - 1, birthDay);
    }

    const diffDays = Math.round(
      (nextBirthday.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
    );
    const countdownText =
      diffDays === 0 ? "今日壽星 · Happy Birthday" : `距離生日 ${diffDays} 天`;

    return {
      birthdayDisplay,
      countdownText,
      age
    };
  }

  function hexToRgba(hex, alpha = 1) {
    const rawAlpha = Number(alpha);
    const safeAlpha = Number.isFinite(rawAlpha)
      ? Math.min(1, Math.max(0, rawAlpha))
      : 1;

    if (typeof hex !== "string") {
      return `rgba(179, 144, 88, ${safeAlpha})`;
    }

    let cleaned = hex.trim().replace(/^#/, "");
    if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(cleaned)) {
      return `rgba(179, 144, 88, ${safeAlpha})`;
    }

    if (cleaned.length === 3) {
      cleaned = cleaned
        .split("")
        .map((ch) => ch + ch)
        .join("");
    }

    const r = Number.parseInt(cleaned.slice(0, 2), 16);
    const g = Number.parseInt(cleaned.slice(2, 4), 16);
    const b = Number.parseInt(cleaned.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`;
  }

  function resolveStorage(storage) {
    if (storage === null) return null;
    if (storage !== undefined) return storage;
    try {
      return typeof localStorage !== "undefined" ? localStorage : null;
    } catch {
      return null;
    }
  }

  function generateDeviceToken() {
    try {
      const gCrypto =
        typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
      if (gCrypto && typeof gCrypto.randomUUID === "function") {
        const uuid = gCrypto.randomUUID();
        if (typeof uuid === "string" && TOKEN_REGEX.test(uuid)) {
          return uuid;
        }
      }
      if (gCrypto && typeof gCrypto.getRandomValues === "function") {
        const bytes = new Uint8Array(32);
        gCrypto.getRandomValues(bytes);
        let token = "";
        for (let i = 0; i < bytes.length; i += 1) {
          token += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
        }
        return token;
      }
    } catch {
      // Fall through to Math.random fallback
    }

    let fallback = "atelier_";
    for (let i = 0; i < 24; i += 1) {
      fallback +=
        TOKEN_ALPHABET[Math.floor(Math.random() * TOKEN_ALPHABET.length)];
    }
    return fallback;
  }

  function getOrCreateDeviceToken(storage) {
    const store = resolveStorage(storage);

    if (store && typeof store.getItem === "function") {
      try {
        const existing = store.getItem(STORAGE_KEYS.deviceToken);
        if (typeof existing === "string" && TOKEN_REGEX.test(existing)) {
          return existing;
        }
      } catch {
        // Ignore restricted storage read errors
      }
    }

    const token = generateDeviceToken();

    if (store && typeof store.setItem === "function") {
      try {
        store.setItem(STORAGE_KEYS.deviceToken, token);
      } catch {
        // Ignore restricted storage write errors
      }
    }

    return token;
  }

  function isNonEmptyString(val) {
    return typeof val === "string" && val.trim().length > 0;
  }

  function validateMemberProfilesData(atelierData, stageData, profilesData) {
    const errors = [];

    const resolvedAtelier =
      atelierData !== undefined
        ? atelierData
        : typeof window !== "undefined"
          ? window.ATELIER_DATA
          : undefined;
    const resolvedStage =
      stageData !== undefined
        ? stageData
        : typeof window !== "undefined"
          ? window.ATELIER_STAGE_DATA
          : undefined;
    const resolvedProfiles =
      profilesData !== undefined
        ? profilesData
        : typeof window !== "undefined"
          ? window.ATELIER_MEMBER_PROFILES
          : undefined;

    if (!resolvedAtelier || typeof resolvedAtelier !== "object") {
      errors.push("atelierData must be an object");
      return { valid: false, errors };
    }
    if (!resolvedStage || typeof resolvedStage !== "object") {
      errors.push("stageData must be an object");
      return { valid: false, errors };
    }
    if (!resolvedProfiles || typeof resolvedProfiles !== "object") {
      errors.push("profilesData must be an object");
      return { valid: false, errors };
    }

    const members = Array.isArray(resolvedAtelier.members)
      ? resolvedAtelier.members
      : [];
    const discography = Array.isArray(resolvedAtelier.discography)
      ? resolvedAtelier.discography
      : [];
    const soundtrack = Array.isArray(resolvedAtelier.soundtrack)
      ? resolvedAtelier.soundtrack
      : [];
    const stages = Array.isArray(resolvedStage.stages)
      ? resolvedStage.stages
      : [];

    if (members.length === 0) {
      errors.push("atelierData.members must be a non-empty array");
    }

    const memberIds = new Set(
      members.map((m) => (m && typeof m.id === "string" ? m.id : "")).filter(Boolean)
    );
    const eraIds = new Set(
      discography.map((e) => (e && typeof e.id === "string" ? e.id : "")).filter(Boolean)
    );
    const trackIds = new Set(
      soundtrack.map((t) => (t && typeof t.id === "string" ? t.id : "")).filter(Boolean)
    );
    const stageIds = new Set(
      stages.map((s) => (s && typeof s.id === "string" ? s.id : "")).filter(Boolean)
    );

    const profilesMap =
      resolvedProfiles.profiles &&
      typeof resolvedProfiles.profiles === "object" &&
      !Array.isArray(resolvedProfiles.profiles)
        ? resolvedProfiles.profiles
        : null;

    if (!profilesMap) {
      errors.push("profilesData.profiles must be an object");
      return { valid: false, errors };
    }

    const memberOrder = Array.isArray(resolvedProfiles.memberOrder)
      ? resolvedProfiles.memberOrder
      : [];
    if (memberOrder.length !== memberIds.size) {
      errors.push(
        `profilesData.memberOrder length (${memberOrder.length}) does not match atelierData.members (${memberIds.size})`
      );
    }

    for (const id of memberIds) {
      if (!memberOrder.includes(id)) {
        errors.push(`profilesData.memberOrder is missing member "${id}"`);
      }
      if (!Object.prototype.hasOwnProperty.call(profilesMap, id)) {
        errors.push(`profilesData.profiles is missing profile for "${id}"`);
      }
    }

    for (const id of memberOrder) {
      if (!memberIds.has(id)) {
        errors.push(`profilesData.memberOrder references unknown member "${id}"`);
      }
    }

    for (const [key, p] of Object.entries(profilesMap)) {
      const label = `profile "${key}"`;
      if (!p || typeof p !== "object") {
        errors.push(`${label} must be an object`);
        continue;
      }

      if (!memberIds.has(key)) {
        errors.push(`${label} does not correspond to a member in atelierData.members`);
      }
      if (p.id !== key) {
        errors.push(`${label}.id ("${p.id}") must match key "${key}"`);
      }

      for (const strField of [
        "monographCode",
        "zodiac",
        "symbol",
        "fanNickname",
        "metaDescription"
      ]) {
        if (!isNonEmptyString(p[strField])) {
          errors.push(`${label}.${strField} must be a non-empty string`);
        }
      }

      if (
        !Array.isArray(p.chord) ||
        p.chord.length !== 5 ||
        p.chord.some((freq) => typeof freq !== "number" || !Number.isFinite(freq) || freq <= 0)
      ) {
        errors.push(`${label}.chord must be an array of 5 positive finite numbers`);
      }

      if (
        !p.signatureQuote ||
        typeof p.signatureQuote !== "object" ||
        !isNonEmptyString(p.signatureQuote.tc) ||
        !isNonEmptyString(p.signatureQuote.en) ||
        !isNonEmptyString(p.signatureQuote.source)
      ) {
        errors.push(`${label}.signatureQuote must have non-empty tc, en, and source`);
      }

      if (!Array.isArray(p.quotes) || p.quotes.length !== 3) {
        errors.push(`${label}.quotes must have exactly 3 items`);
      } else {
        p.quotes.forEach((q, idx) => {
          if (
            !q ||
            typeof q !== "object" ||
            !isNonEmptyString(q.tc) ||
            !isNonEmptyString(q.en) ||
            !isNonEmptyString(q.context)
          ) {
            errors.push(`${label}.quotes[${idx}] must have non-empty tc, en, and context`);
          }
        });
      }

      if (
        !Array.isArray(p.extendedBio) ||
        p.extendedBio.length !== 3 ||
        p.extendedBio.some((para) => !isNonEmptyString(para))
      ) {
        errors.push(`${label}.extendedBio must have 3 non-empty paragraphs`);
      }

      if (!Array.isArray(p.styleNotes) || p.styleNotes.length !== 4) {
        errors.push(`${label}.styleNotes must have exactly 4 items`);
      } else {
        p.styleNotes.forEach((note, idx) => {
          if (
            !note ||
            typeof note !== "object" ||
            !isNonEmptyString(note.label) ||
            !isNonEmptyString(note.title) ||
            !isNonEmptyString(note.detail)
          ) {
            errors.push(`${label}.styleNotes[${idx}] must have non-empty label, title, and detail`);
          }
        });
      }

      if (!Array.isArray(p.milestones) || p.milestones.length !== 5) {
        errors.push(`${label}.milestones must have exactly 5 items`);
      } else {
        p.milestones.forEach((ms, idx) => {
          if (!ms || typeof ms !== "object") {
            errors.push(`${label}.milestones[${idx}] must be an object`);
            return;
          }
          if (
            !isNonEmptyString(ms.year) ||
            !isNonEmptyString(ms.title) ||
            !isNonEmptyString(ms.detail)
          ) {
            errors.push(`${label}.milestones[${idx}] must have non-empty year, title, and detail`);
          }
          if (!isNonEmptyString(ms.eraId) || !eraIds.has(ms.eraId)) {
            errors.push(`${label}.milestones[${idx}] references unknown eraId "${ms.eraId}"`);
          }
        });
      }

      const solo = p.soloSpotlight;
      if (!solo || typeof solo !== "object") {
        errors.push(`${label}.soloSpotlight must be an object`);
      } else {
        for (const field of ["title", "album", "linerNote", "youtubeQuery"]) {
          if (!isNonEmptyString(solo[field])) {
            errors.push(`${label}.soloSpotlight.${field} must be a non-empty string`);
          }
        }
        if (!isNonEmptyString(solo.eraId) || !eraIds.has(solo.eraId)) {
          errors.push(`${label}.soloSpotlight references unknown eraId "${solo.eraId}"`);
        }
        if (!isNonEmptyString(solo.trackId) || !trackIds.has(solo.trackId)) {
          errors.push(`${label}.soloSpotlight references unknown trackId "${solo.trackId}"`);
        }
        if (
          !Array.isArray(solo.moodTags) ||
          solo.moodTags.length === 0 ||
          solo.moodTags.some((tag) => !isNonEmptyString(tag))
        ) {
          errors.push(`${label}.soloSpotlight.moodTags must be a non-empty array of strings`);
        }
      }

      if (!Array.isArray(p.credits) || p.credits.length < 4) {
        errors.push(`${label}.credits must have at least 4 items`);
      } else {
        p.credits.forEach((cr, idx) => {
          if (!cr || typeof cr !== "object") {
            errors.push(`${label}.credits[${idx}] must be an object`);
            return;
          }
          if (
            !isNonEmptyString(cr.song) ||
            !isNonEmptyString(cr.roleBadge) ||
            !isNonEmptyString(cr.note)
          ) {
            errors.push(`${label}.credits[${idx}] must have non-empty song, roleBadge, and note`);
          }
          if (!isNonEmptyString(cr.eraId) || !eraIds.has(cr.eraId)) {
            errors.push(`${label}.credits[${idx}] references unknown eraId "${cr.eraId}"`);
          }
          if (!isNonEmptyString(cr.trackId) || !trackIds.has(cr.trackId)) {
            errors.push(`${label}.credits[${idx}] references unknown trackId "${cr.trackId}"`);
          }
        });
      }

      if (!Array.isArray(p.featuredStages) || p.featuredStages.length !== 2) {
        errors.push(`${label}.featuredStages must have exactly 2 items`);
      } else {
        p.featuredStages.forEach((st, idx) => {
          if (!st || typeof st !== "object") {
            errors.push(`${label}.featuredStages[${idx}] must be an object`);
            return;
          }
          if (!isNonEmptyString(st.stageId) || !stageIds.has(st.stageId)) {
            errors.push(`${label}.featuredStages[${idx}] references unknown stageId "${st.stageId}"`);
          }
          if (!isNonEmptyString(st.memberMoment)) {
            errors.push(`${label}.featuredStages[${idx}].memberMoment must be a non-empty string`);
          }
        });
      }

      const lore = p.miniveLore;
      if (!lore || typeof lore !== "object") {
        errors.push(`${label}.miniveLore must be an object`);
      } else {
        for (const field of [
          "code",
          "nameKr",
          "species",
          "personality",
          "charmDetail",
          "paletteNote"
        ]) {
          if (!isNonEmptyString(lore[field])) {
            errors.push(`${label}.miniveLore.${field} must be a non-empty string`);
          }
        }
      }

      if (!Array.isArray(p.atelierNotes) || p.atelierNotes.length !== 3) {
        errors.push(`${label}.atelierNotes must have exactly 3 items`);
      } else {
        p.atelierNotes.forEach((an, idx) => {
          if (
            !an ||
            typeof an !== "object" ||
            !isNonEmptyString(an.kicker) ||
            !isNonEmptyString(an.text)
          ) {
            errors.push(`${label}.atelierNotes[${idx}] must have non-empty kicker and text`);
          }
        });
      }
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /* --------------------------------------------------------------------------
     DOM, Storage & Audio Helpers
     -------------------------------------------------------------------------- */

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message) {
    if (typeof document === "undefined") return;
    const toast = document.getElementById("atelier-toast");
    if (!toast) return;
    toast.textContent = String(message || "");
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("is-visible");
    }, 2800);
  }

  function loadBiasFromStorage() {
    const store = resolveStorage(undefined);
    if (!store || typeof store.getItem !== "function") return "wonyoung";
    try {
      const raw = store.getItem(STORAGE_KEYS.bias);
      if (!raw) return "wonyoung";
      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed === "string" && parsed.trim()) {
          return parsed.trim();
        }
      } catch {
        if (typeof raw === "string" && raw.trim()) {
          return raw.trim();
        }
      }
    } catch {
      // Ignore restricted storage read errors
    }
    return "wonyoung";
  }

  function saveBiasAndPassToStorage(member) {
    const store = resolveStorage(undefined);
    if (!store || typeof store.setItem !== "function" || !member) return;
    try {
      store.setItem(STORAGE_KEYS.bias, JSON.stringify(member.id));
    } catch {
      // Ignore quota / security errors
    }

    try {
      let currentPass = { ...DEFAULT_PASS_CONFIG };
      const rawPass =
        typeof store.getItem === "function"
          ? store.getItem(STORAGE_KEYS.pass)
          : null;
      if (rawPass) {
        const parsed = JSON.parse(rawPass);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          currentPass = { ...DEFAULT_PASS_CONFIG, ...parsed };
        }
      }
      currentPass.bias = `${member.nameEn} · ${member.nameTc}`;
      store.setItem(STORAGE_KEYS.pass, JSON.stringify(currentPass));
    } catch {
      // Ignore quota / JSON errors
    }
  }

  function loadJsonArray(key) {
    const store = resolveStorage(undefined);
    if (!store || typeof store.getItem !== "function") return [];
    try {
      const raw = store.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveJsonArray(key, list) {
    const store = resolveStorage(undefined);
    if (!store || typeof store.setItem !== "function") return;
    try {
      store.setItem(key, JSON.stringify(Array.isArray(list) ? list : []));
    } catch {
      // Ignore quota errors
    }
  }

  function playMemberChord(frequencies) {
    if (!Array.isArray(frequencies) || frequencies.length === 0) return false;
    try {
      const AudioContextCtor =
        window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return false;
      if (!audioCtx) {
        audioCtx = new AudioContextCtor();
      }
      if (audioCtx.state === "suspended" && typeof audioCtx.resume === "function") {
        audioCtx.resume();
      }

      const now = audioCtx.currentTime;
      const master = audioCtx.createGain();
      master.gain.setValueAtTime(0.11, now);
      master.connect(audioCtx.destination);

      frequencies.forEach((freq, idx) => {
        if (typeof freq !== "number" || !Number.isFinite(freq) || freq <= 0) {
          return;
        }
        const osc = audioCtx.createOscillator();
        const overtone = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const overtoneGain = audioCtx.createGain();

        osc.type = "sine";
        overtone.type = "triangle";
        osc.frequency.setValueAtTime(freq, now);
        overtone.frequency.setValueAtTime(freq * 2, now);
        overtoneGain.gain.setValueAtTime(0.12, now);

        const start = now + idx * 0.095;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(
          0.26 / frequencies.length,
          start + 0.05
        );
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 2.4);

        osc.connect(gain);
        overtone.connect(overtoneGain);
        overtoneGain.connect(gain);
        gain.connect(master);

        osc.start(start);
        overtone.start(start);
        osc.stop(start + 2.5);
        overtone.stop(start + 2.5);
      });
      return true;
    } catch {
      return false;
    }
  }

  function computeDaysSinceDebut(debutDate = "2021-12-01") {
    const debut = new Date(`${debutDate}T00:00:00+09:00`);
    const now = new Date();
    const diffMs = now.getTime() - debut.getTime();
    return Math.max(1, Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1);
  }

  function formatDisplayDate(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return "";
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}.${mm}.${dd}`;
  }

  function normalizeLetterItem(item) {
    const src = item && typeof item === "object" ? item : {};
    const id =
      src.id !== undefined && src.id !== null ? String(src.id).trim() : "";
    const to =
      typeof src.to === "string" && src.to.trim() ? src.to.trim() : "OT6";
    const toLabel =
      typeof src.toLabel === "string" && src.toLabel.trim()
        ? src.toLabel.trim()
        : RECIPIENT_LABEL_MAP[to] || "致 IVE 全體";
    const author =
      typeof src.author === "string" && src.author.trim()
        ? src.author.trim()
        : "匿名 DIVE";
    const createdAt =
      typeof src.createdAt === "string" && src.createdAt.trim()
        ? src.createdAt.trim()
        : "";
    const date =
      typeof src.date === "string" && src.date.trim()
        ? src.date.trim()
        : formatDisplayDate(createdAt);
    const body = typeof src.body === "string" ? src.body : String(src.body ?? "");
    const rawHearts = Number(src.hearts);
    const hearts = Number.isFinite(rawHearts)
      ? Math.max(0, Math.trunc(rawHearts))
      : 0;
    const isSeed = Boolean(src.isSeed);
    const canDelete =
      !isSeed &&
      (src.canDelete !== undefined && src.canDelete !== null
        ? Boolean(src.canDelete)
        : src.isOwner !== undefined && src.isOwner !== null
          ? Boolean(src.isOwner)
          : Boolean(src.userCreated));

    return {
      id,
      to,
      toLabel,
      author,
      date,
      createdAt,
      body,
      hearts,
      likedByMe: Boolean(src.likedByMe),
      canDelete,
      isOwner: canDelete,
      isSeed
    };
  }

  function getLetterTimestampMs(item) {
    if (!item) return 0;
    if (item.createdAt) {
      const t = Date.parse(item.createdAt);
      if (Number.isFinite(t)) return t;
    }
    if (item.date) {
      const t = Date.parse(String(item.date).replace(/\./g, "-"));
      if (Number.isFinite(t)) return t;
    }
    return 0;
  }

  function hasSuspiciousClientContent(text) {
    if (typeof text !== "string" || !text) return false;
    if (/<script/i.test(text)) return true;
    if (/javascript\s*:/i.test(text)) return true;
    if (/data\s*:\s*text\/html/i.test(text)) return true;
    if (/\bon(?:error|load|click|mouseover|focus)\s*=/i.test(text)) return true;
    const urlMatches = text.match(/(?:https?:\/\/|www\.)\S+/gi);
    if (urlMatches && urlMatches.length >= 2) return true;
    return false;
  }

  function sanitizeAndValidateClientInput(author, body) {
    const rawAuthor =
      typeof author === "string"
        ? author
        : author === undefined || author === null
          ? ""
          : String(author);
    const rawBody =
      typeof body === "string"
        ? body
        : body === undefined || body === null
          ? ""
          : String(body);

    const cleanedAuthor = rawAuthor.replace(INVISIBLE_BIDI_REGEX, "").trim();
    const cleanedBody = rawBody
      .replace(/\r\n?/g, "\n")
      .replace(INVISIBLE_BIDI_REGEX, "")
      .trim();

    if (Array.from(cleanedAuthor).length > MAX_AUTHOR_CHARS) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: "署名不可超過 24 個字元"
      };
    }

    const bodyLen = Array.from(cleanedBody).length;
    if (bodyLen < MIN_BODY_CHARS) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: "請至少輸入 4 個字的心意短箋"
      };
    }

    if (bodyLen > MAX_BODY_CHARS) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: "短箋內容請控制在 260 字以內"
      };
    }

    if (
      hasSuspiciousClientContent(cleanedAuthor) ||
      hasSuspiciousClientContent(cleanedBody)
    ) {
      return {
        ok: false,
        code: "SPAM_DETECTED",
        message: "偵測到疑似廣告連結或異常腳本內容，請移除後再試"
      };
    }

    return {
      ok: true,
      author: cleanedAuthor || "匿名 DIVE",
      body: cleanedBody
    };
  }

  function parseRetryAfterSeconds(res, fallbackSec = 15) {
    if (!res || !res.headers || typeof res.headers.get !== "function") {
      return fallbackSec;
    }
    const raw = res.headers.get("Retry-After");
    if (!raw) return fallbackSec;
    const trimmed = String(raw).trim();
    if (!trimmed) return fallbackSec;
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric)) {
      return Math.min(120, Math.max(1, Math.ceil(numeric)));
    }
    const parsedDateMs = Date.parse(trimmed);
    if (Number.isFinite(parsedDateMs)) {
      const diffSec = Math.ceil((parsedDateMs - Date.now()) / 1000);
      return Math.min(120, Math.max(1, diffSec));
    }
    return fallbackSec;
  }

  function resolveApiErrorMessage(res, payload, fallbackMsg) {
    const code =
      payload && payload.error && typeof payload.error.code === "string"
        ? payload.error.code
        : "";
    const serverMsg =
      payload && payload.error && typeof payload.error.message === "string"
        ? payload.error.message.trim()
        : "";

    if (res && res.status === 403 && code === "FORBIDDEN_ORIGIN") {
      return "拒絕跨來源 API 存取，請確認由本站同源頁面送出操作";
    }
    if (res && res.status === 415 && code === "UNSUPPORTED_MEDIA_TYPE") {
      return "請求資料格式不符（需為 JSON 格式），請重新整理頁面後再試";
    }
    if (res && res.status === 429) {
      const retrySec = parseRetryAfterSeconds(res, 15);
      return serverMsg || `操作過於頻繁，請稍候 ${retrySec} 秒後再試`;
    }
    if (res && res.status === 403) {
      return serverMsg || "拒絕執行此操作，請確認來源與權限後再試";
    }
    if (res && res.status === 415) {
      return serverMsg || "請求格式不受支援，請重新整理頁面後再試";
    }
    return serverMsg || fallbackMsg;
  }

  /* --------------------------------------------------------------------------
     Browser Controller
     -------------------------------------------------------------------------- */

  function initMemberPage() {
    if (typeof document === "undefined") return null;
    const bodyEl = document.body;
    if (!bodyEl || !document.querySelector(".member-page")) return null;
    if (bodyEl.dataset.memberPageBound === "true") return null;
    bodyEl.dataset.memberPageBound = "true";

    const atelierData =
      typeof window !== "undefined" ? window.ATELIER_DATA || null : null;
    const stageData =
      typeof window !== "undefined" ? window.ATELIER_STAGE_DATA || null : null;
    const profilesData =
      typeof window !== "undefined"
        ? window.ATELIER_MEMBER_PROFILES || null
        : null;

    if (!atelierData || !Array.isArray(atelierData.members)) return null;

    const memberIds =
      profilesData &&
      Array.isArray(profilesData.memberOrder) &&
      profilesData.memberOrder.length > 0
        ? profilesData.memberOrder.slice()
        : MEMBER_IDS.slice();

    const membersById = new Map(atelierData.members.map((m) => [m.id, m]));
    const erasById = new Map(
      (atelierData.discography || []).map((e) => [e.id, e])
    );
    const tracksById = new Map(
      (atelierData.soundtrack || []).map((t) => [t.id, t])
    );
    const stagesById = new Map(
      ((stageData && stageData.stages) || []).map((s) => [s.id, s])
    );

    const initialResolution = resolveMemberIdFromLocation(
      window.location.pathname,
      window.location.search,
      window.location.hash,
      memberIds
    );

    const state = {
      activeMemberId: initialResolution.memberId,
      biasId: loadBiasFromStorage(),
      quoteIndex: 0,
      lettersScope: "member",
      lettersMode: "live",
      letters: [],
      lettersRequestSeq: 0,
      deviceToken: getOrCreateDeviceToken(),
      isSubmittingLetter: false,
      cooldownTimer: null,
      cooldownRemaining: 0,
      inFlightLikes: new Set(),
      inFlightDeletes: new Set()
    };

    const initialSecurityBadgeEl = document.getElementById(
      "member-letters-security-badge"
    );
    const defaultSecurityBadgeText = initialSecurityBadgeEl
      ? initialSecurityBadgeEl.textContent.trim()
      : DEFAULT_SECURITY_BADGE_TEXT;

    const canUseRemoteApi = () =>
      typeof fetch === "function" &&
      typeof window !== "undefined" &&
      window.location &&
      window.location.protocol !== "file:";

    function getActiveBundle() {
      const member =
        membersById.get(state.activeMemberId) || atelierData.members[0];
      const profilesMap =
        profilesData && profilesData.profiles ? profilesData.profiles : {};
      const profile = profilesMap[member.id] || {};
      return { member, profile };
    }

    function buildApiHeaders(extraHeaders) {
      return {
        Accept: "application/json",
        "X-Atelier-Client": ATELIER_CLIENT_HEADER,
        "X-Atelier-Device-Token": state.deviceToken,
        ...(extraHeaders || {})
      };
    }

    function applyLetterCooldownUI(seconds) {
      const submitBtn = document.getElementById("member-letter-submit");
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = `冷卻中（請稍候 ${seconds} 秒）`;
      }
      const badgeEl = document.getElementById("member-letters-security-badge");
      if (badgeEl) {
        badgeEl.classList.add("is-cooldown");
        badgeEl.textContent = `⛨ 已觸發頻率保護冷卻，請於 ${seconds} 秒後再送出`;
      }
    }

    function clearLetterCooldown({ restoreUI = true } = {}) {
      if (state.cooldownTimer) {
        clearInterval(state.cooldownTimer);
        state.cooldownTimer = null;
      }
      state.cooldownRemaining = 0;

      if (restoreUI) {
        const submitBtn = document.getElementById("member-letter-submit");
        if (submitBtn && !state.isSubmittingLetter) {
          const { member } = getActiveBundle();
          submitBtn.disabled = false;
          submitBtn.textContent = `封緘並貼上${member.nameTc}短箋牆 →`;
        }
        const badgeEl = document.getElementById("member-letters-security-badge");
        if (badgeEl) {
          badgeEl.classList.remove("is-cooldown");
          badgeEl.textContent = defaultSecurityBadgeText;
        }
      }
    }

    function startLetterCooldown(seconds) {
      clearLetterCooldown({ restoreUI: false });
      let remaining = Math.min(120, Math.max(1, Math.trunc(Number(seconds) || 15)));
      state.cooldownRemaining = remaining;
      applyLetterCooldownUI(remaining);

      state.cooldownTimer = setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          clearLetterCooldown({ restoreUI: true });
          return;
        }
        state.cooldownRemaining = remaining;
        applyLetterCooldownUI(remaining);
      }, 1000);
    }

    let soloSpinTimer = null;

    function pulseSoloVinyl() {
      const soloStage = document.getElementById("member-solo-stage");
      if (!soloStage) return;
      soloStage.classList.add("is-playing");
      clearTimeout(soloSpinTimer);
      soloSpinTimer = setTimeout(() => {
        const el = document.getElementById("member-solo-stage");
        if (el) el.classList.remove("is-playing");
      }, 2600);
    }

    function updateBiasControls() {
      const { member } = getActiveBundle();
      const isActiveBias = state.biasId === member.id;
      const biasMember = membersById.get(state.biasId);

      const badge = document.getElementById("member-header-bias-badge");
      if (badge) {
        badge.setAttribute("data-is-bias", String(isActiveBias));
        badge.classList.toggle("is-bias", isActiveBias);
        badge.classList.toggle("is-active", isActiveBias);
        if (isActiveBias) {
          badge.textContent = `★ MY BIAS · ${member.nameTc}`;
        } else if (biasMember) {
          badge.textContent = `MY BIAS · ${biasMember.nameTc}`;
        } else {
          badge.textContent = "MY BIAS · OT6";
        }
      }

      const biasBtn = document.getElementById("member-bias-btn");
      if (biasBtn) {
        biasBtn.classList.toggle("is-active", isActiveBias);
        biasBtn.setAttribute("aria-pressed", String(isActiveBias));
        biasBtn.textContent = isActiveBias
          ? "★ 已收藏為我的本命 Bias"
          : "☆ 設為我的本命 Bias";
      }
    }

    function renderSwitcher() {
      const switcher = document.getElementById("member-switcher");
      if (!switcher) return;
      const currentPath = window.location.pathname;
      switcher.innerHTML = memberIds
        .map((id) => {
          const m = membersById.get(id);
          if (!m) return "";
          const active = m.id === state.activeMemberId;
          const shortEn = m.nameEn.split(" ").pop();
          const url = buildMemberPageUrl(m.id, currentPath);
          return `
            <a
              href="${escapeHtml(url)}"
              class="member-switcher__pill ${active ? "is-active" : ""}"
              data-member-id="${escapeHtml(m.id)}"
              ${active ? 'aria-current="page"' : ""}
            >${escapeHtml(shortEn)} · ${escapeHtml(m.nameTc)}</a>
          `;
        })
        .join("");
    }

    function renderHero(member, profile) {
      const eyebrow = document.getElementById("member-eyebrow");
      if (eyebrow) {
        const mono = profile.monographCode || `MONOGRAPH ${member.roman}`;
        const sym = profile.symbol || member.roleTc;
        eyebrow.textContent = `${mono} · ${sym}`;
      }

      const nameEn = document.getElementById("member-name-en");
      if (nameEn) nameEn.textContent = member.nameEn;

      const nameNative = document.getElementById("member-name-native");
      if (nameNative) {
        nameNative.textContent = `${member.nameTc} · ${member.nameKr} · ${member.role}`;
      }

      const frenchEl = document.getElementById("member-french-title");
      if (frenchEl) frenchEl.textContent = member.frenchTitle;

      const quoteEl = document.getElementById("member-hero-quote");
      if (quoteEl) {
        const sq = profile.signatureQuote;
        if (sq && sq.tc) {
          quoteEl.innerHTML = `
            <p>「${escapeHtml(sq.tc)}」</p>
            ${sq.en ? `<span class="member-hero__quote-en">${escapeHtml(sq.en)}</span>` : ""}
          `;
        } else {
          quoteEl.textContent = member.essay || "";
        }
      }

      const factsGrid = document.getElementById("member-facts-grid");
      if (factsGrid) {
        const ageInfo = computeAgeAndCountdown(member.birthday);
        const facts = [
          {
            label: "生日與年齡 Birthday",
            value: `${ageInfo.birthdayDisplay}（${ageInfo.age} 歲 · ${ageInfo.countdownText}）`
          },
          {
            label: "出生地 Birthplace",
            value: member.birthplace
          },
          {
            label: "身高與星座 Height / Zodiac",
            value: `${member.height}${profile.zodiac ? ` · ${profile.zodiac}` : ""}`
          },
          {
            label: "DIVE 暱稱 Moniker",
            value: profile.fanNickname || member.nameTc
          },
          {
            label: "官方角色 MINIVE",
            value: `${member.minive} · ${member.miniveDesc}`
          },
          {
            label: "二專個人曲 Solo Track",
            value: member.soloTrack
          }
        ];

        factsGrid.innerHTML = facts
          .map(
            (fact) => `
          <div class="member-fact">
            <div class="member-fact__label">${escapeHtml(fact.label)}</div>
            <div class="member-fact__val">${escapeHtml(fact.value)}</div>
          </div>`
          )
          .join("");
      }

      const writeCta = document.getElementById("member-write-letter-cta");
      if (writeCta) {
        writeCta.textContent = `寫短箋給${member.nameTc} ↓`;
        writeCta.setAttribute("href", "#member-letters");
      }

      const portraitFigure = document.getElementById("member-portrait-figure");
      if (portraitFigure) {
        const imgSrc = resolveRootAssetPath(member.photo);
        const photoPos = member.photoPosition || "center 18%";
        const creditParts = [member.swatchName, member.photoCredit]
          .filter(Boolean)
          .join(" · ");
        portraitFigure.innerHTML = `
          <div class="member-portrait__frame">
            <div class="member-portrait__img-wrap">
              <img
                class="member-portrait__img"
                id="member-portrait-img"
                src="${escapeHtml(imgSrc)}"
                alt="${escapeHtml(member.photoAlt)}"
                style="object-position: ${escapeHtml(photoPos)};"
              />
            </div>
            <figcaption class="member-portrait__meta">
              <div class="member-portrait__credit" id="member-portrait-credit">${escapeHtml(creditParts)}</div>
              <div class="member-portrait__seal" id="member-portrait-seal" aria-hidden="true">${member.emblemSvg || ""}</div>
            </figcaption>
          </div>
        `;
      }
    }

    function renderStory(member, profile) {
      const bioBody = document.getElementById("member-bio-body");
      if (bioBody) {
        const paragraphs =
          Array.isArray(profile.extendedBio) && profile.extendedBio.length > 0
            ? profile.extendedBio
            : [member.essay];
        bioBody.innerHTML = paragraphs
          .map(
            (text, idx) =>
              `<p class="member-bio__p${idx === 0 ? " member-bio__p--dropcap" : ""}">${escapeHtml(text)}</p>`
          )
          .join("");
      }

      const styleGrid = document.getElementById("member-style-notes");
      if (styleGrid) {
        const notes = Array.isArray(profile.styleNotes) ? profile.styleNotes : [];
        styleGrid.innerHTML = notes
          .map(
            (note) => `
          <article class="member-style-item">
            <div class="member-style-item__label">${escapeHtml(note.label)}</div>
            <h3 class="member-style-item__title">${escapeHtml(note.title)}</h3>
            <p class="member-style-item__detail">${escapeHtml(note.detail)}</p>
          </article>`
          )
          .join("");
      }

      const milestonesList = document.getElementById("member-milestones-list");
      if (milestonesList) {
        const milestones = Array.isArray(profile.milestones)
          ? profile.milestones
          : [];
        milestonesList.innerHTML = milestones
          .map((ms) => {
            const era = erasById.get(ms.eraId);
            const eraLabel = era ? `${era.title} (${era.typeLabel})` : ms.eraId;
            return `
            <li class="member-milestone">
              <span class="member-milestone__year">${escapeHtml(ms.year)}</span>
              <h3 class="member-milestone__title">${escapeHtml(ms.title)}</h3>
              <p class="member-milestone__detail">${escapeHtml(ms.detail)} <span class="kicker-muted">· ${escapeHtml(eraLabel)}</span></p>
            </li>`;
          })
          .join("");
      }
    }

    function renderMusicAndStages(member, profile) {
      const soloStage = document.getElementById("member-solo-stage");
      if (soloStage) {
        const solo = profile.soloSpotlight || {};
        const era = erasById.get(solo.eraId);
        const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
          solo.youtubeQuery || `IVE ${member.nameEn} ${solo.title || member.soloTrack}`
        )}`;
        const moodTags = Array.isArray(solo.moodTags) ? solo.moodTags : [];

        soloStage.innerHTML = `
          <div class="member-vinyl-stage">
            <div class="member-vinyl-sleeve" style="--era-color: ${escapeHtml(
              (era && era.sleeveColor) || "#2B2118"
            )}; --era-accent: ${escapeHtml(member.plateAccent || "#C7A773")};">
              <span class="vinyl-sleeve__top">${escapeHtml(
                solo.album || "REVIVE+ (2026)"
              )}</span>
              <div class="vinyl-sleeve__title">${escapeHtml(
                solo.title || member.soloTrack
              )}</div>
              <span class="vinyl-sleeve__year">${escapeHtml(
                member.nameEn
              )} SOLO</span>
            </div>
            <div class="member-vinyl-disc" style="--era-accent: ${escapeHtml(
              member.plateAccent || "#C7A773"
            )};" aria-hidden="true">
              <div class="vinyl-disc__label"></div>
            </div>
          </div>

          <div class="member-solo-notes">
            <div class="kicker">SOLO SPOTLIGHT · ${escapeHtml(
              solo.album || "REVIVE+ (2026)"
            )}</div>
            <h3>〈${escapeHtml(
              solo.title || member.soloTrack
            )}〉</h3>
            <p>${escapeHtml(
              solo.linerNote || member.essay
            )}</p>
            <div class="member-solo-tags">
              ${moodTags
                .map((tag) => `<span class="member-solo-tag">${escapeHtml(tag)}</span>`)
                .join("")}
            </div>
            <div class="member-solo-actions">
              <a
                href="${escapeHtml(searchUrl)}"
                target="_blank"
                rel="noopener noreferrer"
              >
                ▶ 在 YouTube 搜尋現場與音訊 ↗
              </a>
              <button type="button" class="btn-salon--ghost" id="member-solo-chord-btn">
                ♪ 試聽成員和弦 Voicing
              </button>
            </div>
          </div>
        `;

        const soloChordBtn = document.getElementById("member-solo-chord-btn");
        if (soloChordBtn) {
          soloChordBtn.addEventListener("click", () => {
            playMemberChord(profile.chord);
            pulseSoloVinyl();
            showToast(`正在播放 ${member.nameTc} 的專屬沙龍和弦`);
          });
        }
      }

      const creditsList = document.getElementById("member-credits-list");
      if (creditsList) {
        const credits = Array.isArray(profile.credits) ? profile.credits : [];
        creditsList.innerHTML = credits
          .map((cr) => {
            const era = erasById.get(cr.eraId);
            const track = tracksById.get(cr.trackId);
            const eraTitle = era ? `${era.title} · ${era.year}` : cr.eraId;
            const ytUrl =
              track && track.ytId
                ? `https://www.youtube.com/watch?v=${encodeURIComponent(track.ytId)}`
                : `https://www.youtube.com/results?search_query=${encodeURIComponent(
                    `IVE ${cr.song}`
                  )}`;
            return `
            <article class="member-credit-row">
              <span class="member-credit-badge">${escapeHtml(cr.roleBadge)}</span>
              <div class="member-credit-song">
                <div>${escapeHtml(cr.song)}</div>
                <div class="kicker" style="margin-top:0.2rem;font-size:0.6rem;">${escapeHtml(eraTitle)}</div>
              </div>
              <div class="member-credit-note">${escapeHtml(cr.note)}</div>
              <a
                href="${escapeHtml(ytUrl)}"
                target="_blank"
                rel="noopener noreferrer"
                class="member-credit-link"
              >
                YouTube 聆聽 ↗
              </a>
            </article>`;
          })
          .join("");
      }

      const stagesGrid = document.getElementById("member-stages-grid");
      if (stagesGrid) {
        const featured = Array.isArray(profile.featuredStages)
          ? profile.featuredStages
          : [];
        stagesGrid.innerHTML = featured
          .map((item) => {
            const stage = stagesById.get(item.stageId);
            if (!stage) return "";
            const hasPhoto = isNonEmptyString(stage.photo);
            const photoSrc = hasPhoto ? resolveRootAssetPath(stage.photo) : "";
            const photoPos = stage.photoPosition || "center 35%";
            const hasCredit = isNonEmptyString(stage.photoCredit);
            return `
            <article class="member-stage-card" style="--stage-bg: ${escapeHtml(
              stage.bg || "#1D1815"
            )}; --stage-accent: ${escapeHtml(
              stage.accent || "#DFC28E"
            )}; --photo-pos: ${escapeHtml(photoPos)};">
              <div class="member-stage-card__art${hasPhoto ? " has-photo" : ""}">
                ${
                  hasPhoto
                    ? `<img class="member-stage-card__photo" src="${escapeHtml(
                        photoSrc
                      )}" alt="${escapeHtml(
                        stage.photoAlt || stage.title
                      )}" loading="lazy" decoding="async" /><div class="member-stage-card__scrim" aria-hidden="true"></div>`
                    : ""
                }
                <div class="member-stage-card__svg-fallback" aria-hidden="true">${
                  stage.artworkSvg || ""
                }</div>
              </div>
              <div class="member-stage-card__body">
                <div class="member-stage-card__meta">
                  <span>${escapeHtml(stage.plateNo)}</span>
                  <span>${escapeHtml(stage.date)} · ${escapeHtml(stage.city)}</span>
                </div>
                <h4 class="member-stage-card__title">${escapeHtml(stage.title)}</h4>
                <div class="kicker" style="font-size:0.62rem;">${escapeHtml(stage.venue)}</div>
                <p class="member-stage-card__moment">${escapeHtml(item.memberMoment)}</p>
                ${
                  hasCredit
                    ? `<div class="member-stage-card__credit">${escapeHtml(stage.photoCredit)}</div>`
                    : ""
                }
              </div>
            </article>`;
          })
          .join("");

        stagesGrid.querySelectorAll(".member-stage-card__photo").forEach((img) => {
          img.addEventListener(
            "error",
            () => {
              const art = img.closest(".member-stage-card__art");
              if (art) {
                art.classList.remove("has-photo");
                const scrim = art.querySelector(".member-stage-card__scrim");
                if (scrim) scrim.remove();
              }
              img.remove();
            },
            { once: true }
          );
        });
      }
    }

    function renderQuoteCard(profile) {
      const quoteCard = document.getElementById("member-quote-card");
      if (!quoteCard) return;
      const quotes = Array.isArray(profile.quotes) ? profile.quotes : [];
      if (quotes.length === 0) {
        quoteCard.innerHTML = "";
        return;
      }
      const safeIndex =
        ((state.quoteIndex % quotes.length) + quotes.length) % quotes.length;
      const q = quotes[safeIndex];
      quoteCard.innerHTML = `
        <div class="member-quote-card__meta">
          <span>${escapeHtml(q.context || "MUSE QUOTE")}</span>
          <span>${String(safeIndex + 1).padStart(2, "0")} / ${String(
        quotes.length
      ).padStart(2, "0")}</span>
        </div>
        <blockquote class="member-quote-card__tc">「${escapeHtml(q.tc)}」</blockquote>
        <p class="member-quote-card__en">${escapeHtml(q.en)}</p>
      `;
    }

    function renderMiniveAndNotes(member, profile) {
      const miniveCard = document.getElementById("member-minive-card");
      if (miniveCard) {
        const lore = profile.miniveLore || {};
        const motifs = Array.isArray(member.motifs) ? member.motifs : [];
        miniveCard.innerHTML = `
          <div class="kicker">MINIVE COMPANION · ${escapeHtml(lore.code || member.minive)}</div>
          <div class="minive-plate__emblem" aria-hidden="true">
            ${member.emblemSvg || ""}
          </div>
          <h3 class="minive-plate__name">${escapeHtml(member.minive)}${
          lore.nameKr ? ` · ${escapeHtml(lore.nameKr)}` : ""
        }</h3>
          <div class="minive-plate__desc">${escapeHtml(
            lore.species || member.miniveDesc
          )}</div>
          <div class="minive-plate__lore">
            <p>${escapeHtml(lore.personality || "")}</p>
            ${lore.charmDetail ? `<p>${escapeHtml(lore.charmDetail)}</p>` : ""}
            ${lore.paletteNote ? `<p class="kicker-muted">${escapeHtml(lore.paletteNote)}</p>` : ""}
          </div>
          <div class="minive-plate__motifs">
            ${motifs
              .map((tag) => `<span class="dossier__tag">${escapeHtml(tag)}</span>`)
              .join("")}
          </div>
        `;
      }

      renderQuoteCard(profile);

      const notesContainer = document.getElementById("member-atelier-notes");
      if (notesContainer) {
        const notes = Array.isArray(profile.atelierNotes)
          ? profile.atelierNotes
          : [];
        notesContainer.innerHTML = notes
          .map(
            (item) => `
          <article class="atelier-note-item">
            <span class="atelier-note-item__kicker">${escapeHtml(item.kicker)}</span>
            <p class="atelier-note-item__text">${escapeHtml(item.text)}</p>
          </article>`
          )
          .join("");
      }
    }

    function renderAdjacentAndDirectory() {
      const currentPath = window.location.pathname;
      const { prevId, nextId } = computeMemberAdjacent(
        memberIds,
        state.activeMemberId
      );
      const prevMember = membersById.get(prevId);
      const nextMember = membersById.get(nextId);

      const prevCard = document.getElementById("member-prev-card");
      if (prevCard && prevMember) {
        prevCard.setAttribute("href", buildMemberPageUrl(prevMember.id, currentPath));
        prevCard.setAttribute("data-member-id", prevMember.id);
        prevCard.innerHTML = `
          <span class="member-adjacent-card__dir">← PREVIOUS MUSE</span>
          <strong class="member-adjacent-card__name">${escapeHtml(prevMember.nameEn)}</strong>
          <span class="member-adjacent-card__sub">${escapeHtml(prevMember.nameTc)} · ${escapeHtml(
          prevMember.frenchTitle
        )}</span>
        `;
      }

      const nextCard = document.getElementById("member-next-card");
      if (nextCard && nextMember) {
        nextCard.setAttribute("href", buildMemberPageUrl(nextMember.id, currentPath));
        nextCard.setAttribute("data-member-id", nextMember.id);
        nextCard.innerHTML = `
          <span class="member-adjacent-card__dir">NEXT MUSE →</span>
          <strong class="member-adjacent-card__name">${escapeHtml(nextMember.nameEn)}</strong>
          <span class="member-adjacent-card__sub">${escapeHtml(nextMember.nameTc)} · ${escapeHtml(
          nextMember.frenchTitle
        )}</span>
        `;
      }

      const directoryStrip = document.getElementById("member-directory-strip");
      if (directoryStrip) {
        directoryStrip.innerHTML = memberIds
          .map((id) => {
            const m = membersById.get(id);
            if (!m) return "";
            const active = m.id === state.activeMemberId;
            return `
            <a
              href="${escapeHtml(buildMemberPageUrl(m.id, currentPath))}"
              class="member-directory-pill ${active ? "is-active" : ""}"
              data-member-id="${escapeHtml(m.id)}"
              ${active ? 'aria-current="page"' : ""}
            >
              <span>NO. ${escapeHtml(m.roman)}</span>
              <span>${escapeHtml(m.nameTc)} ${escapeHtml(m.nameEn.split(" ").pop())}</span>
            </a>`;
          })
          .join("");
      }

      document
        .querySelectorAll(".member-colophon a[data-member-id]")
        .forEach((link) => {
          const id = link.getAttribute("data-member-id");
          if (id) {
            link.setAttribute("href", buildMemberPageUrl(id, currentPath));
          }
        });
    }

    /* ------------------------------------------------------------------------
       Live Member Letters Wall
       ------------------------------------------------------------------------ */

    function updateLettersHeaderAndScope(member) {
      const heading = document.getElementById("member-letters-heading");
      if (heading) {
        heading.textContent = `給${member.nameTc}的五週年短箋牆`;
      }

      const submitBtn = document.getElementById("member-letter-submit");
      if (submitBtn && !state.isSubmittingLetter && state.cooldownRemaining <= 0) {
        submitBtn.textContent = `封緘並貼上${member.nameTc}短箋牆 →`;
      }

      const scopeMemberBtn = document.getElementById("member-letters-scope-member");
      const scopeAllBtn = document.getElementById("member-letters-scope-all");
      if (scopeMemberBtn) {
        const active = state.lettersScope === "member";
        scopeMemberBtn.classList.toggle("is-active", active);
        scopeMemberBtn.setAttribute("aria-pressed", String(active));
        scopeMemberBtn.textContent = `只看給${member.nameTc}`;
      }
      if (scopeAllBtn) {
        const active = state.lettersScope === "all";
        scopeAllBtn.classList.toggle("is-active", active);
        scopeAllBtn.setAttribute("aria-pressed", String(active));
        scopeAllBtn.textContent = "含 OT6 全團祝福";
      }
    }

    function updateLettersSyncPill() {
      const pill = document.getElementById("member-letters-sync-status");
      if (!pill) return;
      pill.classList.remove("is-live", "is-offline");
      if (state.lettersMode === "live") {
        pill.classList.add("is-live");
        pill.textContent = "LIVE ARCHIVE · 雲端共享（即時同步）";
      } else {
        pill.classList.add("is-offline");
        pill.textContent = "LOCAL ARCHIVE · 離線典藏模式";
      }
    }

    function buildOfflineLetters() {
      const localUserLetters = loadJsonArray(STORAGE_KEYS.localLetters);
      const localLikedSet = new Set(
        loadJsonArray(STORAGE_KEYS.localLiked).map((id) => String(id))
      );
      const seen = new Set();
      const merged = [];

      for (const raw of localUserLetters) {
        if (!raw || typeof raw !== "object") continue;
        const normalized = normalizeLetterItem({
          ...raw,
          isSeed: false,
          canDelete: true
        });
        if (!normalized.id || seen.has(normalized.id)) continue;
        seen.add(normalized.id);
        const liked = localLikedSet.has(normalized.id);
        merged.push({
          ...normalized,
          likedByMe: liked,
          hearts: normalized.hearts + (liked ? 1 : 0)
        });
      }

      const defaultLetters = Array.isArray(atelierData.defaultLetters)
        ? atelierData.defaultLetters
        : [];
      for (const raw of defaultLetters) {
        if (!raw || typeof raw !== "object") continue;
        const id = raw.id ? String(raw.id) : "";
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const normalized = normalizeLetterItem({
          ...raw,
          createdAt: raw.createdAt || SEED_CREATED_AT_MAP[id] || "",
          isSeed: true,
          canDelete: false
        });
        const liked = localLikedSet.has(normalized.id);
        merged.push({
          ...normalized,
          likedByMe: liked,
          hearts: normalized.hearts + (liked ? 1 : 0)
        });
      }

      merged.sort((a, b) => getLetterTimestampMs(b) - getLetterTimestampMs(a));
      return merged;
    }

    function getFilteredLetters() {
      const activeId = state.activeMemberId;
      return state.letters.filter((item) => {
        if (!item) return false;
        if (state.lettersScope === "all") {
          return item.to === activeId || item.to === "OT6";
        }
        return item.to === activeId;
      });
    }

    function renderLettersList() {
      const listEl = document.getElementById("member-letters-list");
      const emptyEl = document.getElementById("member-letters-empty");
      if (!listEl) return;

      const visible = getFilteredLetters();
      if (emptyEl) {
        emptyEl.hidden = visible.length > 0;
      }

      if (visible.length === 0) {
        listEl.innerHTML = "";
        return;
      }

      listEl.innerHTML = visible
        .map((letter) => {
          const isOwner = Boolean(!letter.isSeed && (letter.canDelete === true || letter.isOwner === true));
          const isLiked = Boolean(letter.likedByMe);
          const hearts = Math.max(0, Number(letter.hearts) || 0);
          const likePending = state.inFlightLikes.has(letter.id);
          const deletePending = state.inFlightDeletes.has(letter.id);

          return `
          <article class="member-letter-card${isOwner ? " member-letter-card--own" : ""}" data-letter-id="${escapeHtml(letter.id)}">
            <div class="member-letter-card__head">
              <span class="member-letter-card__to">${escapeHtml(letter.toLabel)}</span>
              <span class="letter-note__meta member-letter-card__meta">
                ${isOwner ? '<span class="dossier__tag member-letter-card__own-badge">我的短箋</span>' : ""}
                <span>${escapeHtml(letter.date)}</span>
              </span>
            </div>
            <p class="member-letter-card__body">${escapeHtml(letter.body)}</p>
            <div class="member-letter-card__foot">
              <span class="member-letter-card__author">— ${escapeHtml(letter.author)}</span>
              <div class="letter-note__actions member-letter-card__actions">
                <button
                  type="button"
                  class="heart-btn${isLiked ? " is-liked" : ""}"
                  data-heart-id="${escapeHtml(letter.id)}"
                  aria-pressed="${isLiked ? "true" : "false"}"
                  aria-label="點亮愛心"
                  ${likePending ? "disabled" : ""}
                >
                  <span aria-hidden="true">${isLiked ? "♥" : "♡"}</span>
                  <span>${hearts}</span>
                </button>
                ${
                  isOwner
                    ? `<button type="button" class="delete-note-btn" data-delete-id="${escapeHtml(letter.id)}" aria-label="刪除此則短箋" ${deletePending ? "disabled" : ""}>移除</button>`
                    : ""
                }
              </div>
            </div>
          </article>`;
        })
        .join("");
    }

    async function loadMemberLetters() {
      const seq = ++state.lettersRequestSeq;
      const targetMemberId = state.activeMemberId;
      const targetScope = state.lettersScope;
      const listEl = document.getElementById("member-letters-list");
      const emptyEl = document.getElementById("member-letters-empty");

      if (listEl) {
        listEl.setAttribute("aria-busy", "true");
      }

      if (!canUseRemoteApi()) {
        if (seq !== state.lettersRequestSeq || targetMemberId !== state.activeMemberId) {
          return;
        }
        state.lettersMode = "offline";
        state.letters = buildOfflineLetters();
        updateLettersSyncPill();
        if (listEl) listEl.setAttribute("aria-busy", "false");
        renderLettersList();
        return;
      }

      const apiUrl =
        targetScope === "all"
          ? "/api/letters?to=all&sort=newest&limit=30"
          : `/api/letters?to=${encodeURIComponent(targetMemberId)}&sort=newest&limit=20`;

      try {
        const res = await fetch(apiUrl, {
          method: "GET",
          mode: "same-origin",
          credentials: "same-origin",
          headers: buildApiHeaders(),
          cache: "no-store"
        });

        if (!res.ok) {
          if (res.status === 403 || res.status === 415 || res.status === 429) {
            let errPayload = null;
            try {
              errPayload = await res.json();
            } catch {
              errPayload = null;
            }
            const errCode =
              errPayload && errPayload.error && errPayload.error.code;
            if (
              res.status === 429 ||
              errCode === "FORBIDDEN_ORIGIN" ||
              errCode === "UNSUPPORTED_MEDIA_TYPE"
            ) {
              showToast(
                resolveApiErrorMessage(res, errPayload, "無法載入短箋，請稍後再試")
              );
            }
          }
          throw new Error(`HTTP ${res.status}`);
        }

        const payload = await res.json();
        if (!payload || payload.ok !== true || !Array.isArray(payload.letters)) {
          throw new Error("Invalid letters payload");
        }

        if (seq !== state.lettersRequestSeq || targetMemberId !== state.activeMemberId) {
          return;
        }

        state.lettersMode = "live";
        state.letters = payload.letters.map(normalizeLetterItem);
        updateLettersSyncPill();
        renderLettersList();
      } catch {
        if (seq !== state.lettersRequestSeq || targetMemberId !== state.activeMemberId) {
          return;
        }
        state.lettersMode = "offline";
        state.letters = buildOfflineLetters();
        updateLettersSyncPill();
        renderLettersList();
      } finally {
        if (seq === state.lettersRequestSeq) {
          if (listEl) listEl.setAttribute("aria-busy", "false");
          if (emptyEl) {
            emptyEl.hidden = getFilteredLetters().length > 0;
          }
        }
      }
    }

    async function handleLetterSubmit(e) {
      e.preventDefault();
      if (state.isSubmittingLetter || state.cooldownRemaining > 0) return;

      const form = document.getElementById("member-letter-form");
      const authorInput = document.getElementById("member-letter-author");
      const bodyInput = document.getElementById("member-letter-body");
      const websiteInput = document.getElementById("member-letter-website");
      const submitBtn = document.getElementById("member-letter-submit");
      const charCountEl = document.getElementById("member-letter-char-count");

      const { member } = getActiveBundle();
      const rawAuthor = authorInput ? authorInput.value : "";
      const rawBody = bodyInput ? bodyInput.value : "";
      const website = websiteInput ? websiteInput.value : "";

      const validated = sanitizeAndValidateClientInput(rawAuthor, rawBody);
      if (!validated.ok) {
        showToast(validated.message);
        const cleanedAuthorForFocus = String(rawAuthor || "")
          .replace(INVISIBLE_BIDI_REGEX, "")
          .trim();
        if (
          (validated.message.includes("署名") ||
            hasSuspiciousClientContent(cleanedAuthorForFocus)) &&
          authorInput
        ) {
          authorInput.focus();
        } else if (bodyInput) {
          bodyInput.focus();
        }
        return;
      }

      const { author, body } = validated;

      if (state.lettersMode === "offline" || !canUseRemoteApi()) {
        const now = new Date();
        const newNote = {
          id: `user-${Date.now()}`,
          to: member.id,
          toLabel: RECIPIENT_LABEL_MAP[member.id] || `致 ${member.nameTc}`,
          author,
          date: formatDisplayDate(now),
          createdAt: now.toISOString(),
          body,
          hearts: 0,
          userCreated: true,
          canDelete: true,
          isSeed: false
        };
        const existingLocal = loadJsonArray(STORAGE_KEYS.localLetters);
        saveJsonArray(STORAGE_KEYS.localLetters, [newNote, ...existingLocal]);
        const existingLiked = loadJsonArray(STORAGE_KEYS.localLiked).map(String);
        if (!existingLiked.includes(newNote.id)) {
          saveJsonArray(STORAGE_KEYS.localLiked, [...existingLiked, newNote.id]);
        }
        state.letters = buildOfflineLetters();
        if (form) form.reset();
        if (charCountEl) {
          charCountEl.textContent = `0 / ${MAX_BODY_CHARS}`;
          charCountEl.classList.remove("is-near-limit", "is-at-limit");
        }
        renderLettersList();
        showToast(`已將給 ${member.nameTc} 的五週年短箋收錄進本機手札`);
        return;
      }

      state.isSubmittingLetter = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "封緘傳送中…";
      }

      try {
        const res = await fetch("/api/letters", {
          method: "POST",
          mode: "same-origin",
          credentials: "same-origin",
          headers: buildApiHeaders({
            "Content-Type": "application/json"
          }),
          body: JSON.stringify({
            to: member.id,
            author,
            body,
            website
          })
        });

        let payload = null;
        try {
          payload = await res.json();
        } catch {
          payload = null;
        }

        if (!res.ok || !payload || payload.ok !== true || !payload.letter) {
          if (res.status === 429) {
            const retrySec = parseRetryAfterSeconds(res, 15);
            const msg = resolveApiErrorMessage(
              res,
              payload,
              `送出過於頻繁，請於 ${retrySec} 秒後再試`
            );
            startLetterCooldown(retrySec);
            showToast(msg);
            return;
          }

          const msg = resolveApiErrorMessage(
            res,
            payload,
            "無法送出短箋，請稍後再試"
          );
          showToast(msg);
          return;
        }

        const created = normalizeLetterItem(payload.letter);
        if (member.id === state.activeMemberId) {
          state.letters = [
            created,
            ...state.letters.filter((item) => item.id !== created.id)
          ];
          renderLettersList();
        }

        if (form) form.reset();
        if (charCountEl) {
          charCountEl.textContent = `0 / ${MAX_BODY_CHARS}`;
          charCountEl.classList.remove("is-near-limit", "is-at-limit");
        }

        showToast(`已將給 ${member.nameTc} 的五週年短箋貼上共享牆`);
      } catch {
        showToast("暫時無法連線至共享手札伺服器，請稍後再試");
      } finally {
        state.isSubmittingLetter = false;
        const activeBtn = document.getElementById("member-letter-submit");
        if (activeBtn) {
          if (state.cooldownRemaining > 0) {
            activeBtn.disabled = true;
            activeBtn.textContent = `冷卻中（請稍候 ${state.cooldownRemaining} 秒）`;
          } else {
            const currentMember = getActiveBundle().member;
            activeBtn.disabled = false;
            activeBtn.textContent = `封緘並貼上${currentMember.nameTc}短箋牆 →`;
          }
        }
      }
    }

    async function handleHeartClick(letterId, btn) {
      if (!letterId || state.inFlightLikes.has(letterId)) return;

      if (state.lettersMode === "offline" || !canUseRemoteApi()) {
        const likedIds = loadJsonArray(STORAGE_KEYS.localLiked).map(String);
        const nextLiked = likedIds.includes(letterId)
          ? likedIds.filter((x) => x !== letterId)
          : [...likedIds, letterId];
        saveJsonArray(STORAGE_KEYS.localLiked, nextLiked);
        state.letters = buildOfflineLetters();
        renderLettersList();
        return;
      }

      state.inFlightLikes.add(letterId);
      if (btn) btn.disabled = true;

      try {
        const res = await fetch(
          `/api/letters/${encodeURIComponent(letterId)}/like`,
          {
            method: "POST",
            mode: "same-origin",
            credentials: "same-origin",
            headers: buildApiHeaders()
          }
        );

        let payload = null;
        try {
          payload = await res.json();
        } catch {
          payload = null;
        }

        if (!res.ok || !payload || payload.ok !== true) {
          const msg = resolveApiErrorMessage(
            res,
            payload,
            "無法更新愛心狀態，請稍後再試"
          );
          showToast(msg);
          return;
        }

        state.letters = state.letters.map((note) => {
          if (note.id !== letterId) return note;
          return {
            ...note,
            likedByMe: Boolean(payload.liked),
            hearts: Number.isFinite(Number(payload.hearts))
              ? Math.max(0, Math.trunc(Number(payload.hearts)))
              : note.hearts
          };
        });
      } catch {
        showToast("連線失敗，無法點亮愛心");
      } finally {
        state.inFlightLikes.delete(letterId);
        renderLettersList();
      }
    }

    async function handleDeleteClick(letterId, btn) {
      if (!letterId || state.inFlightDeletes.has(letterId)) return;

      if (state.lettersMode === "offline" || !canUseRemoteApi()) {
        const localLetters = loadJsonArray(STORAGE_KEYS.localLetters).filter(
          (item) => String(item.id) !== letterId
        );
        const localLiked = loadJsonArray(STORAGE_KEYS.localLiked).filter(
          (id) => String(id) !== letterId
        );
        saveJsonArray(STORAGE_KEYS.localLetters, localLetters);
        saveJsonArray(STORAGE_KEYS.localLiked, localLiked);
        state.letters = buildOfflineLetters();
        renderLettersList();
        showToast("已移除該則短箋");
        return;
      }

      state.inFlightDeletes.add(letterId);
      if (btn) btn.disabled = true;

      try {
        const res = await fetch(`/api/letters/${encodeURIComponent(letterId)}`, {
          method: "DELETE",
          mode: "same-origin",
          credentials: "same-origin",
          headers: buildApiHeaders()
        });

        let payload = null;
        try {
          payload = await res.json();
        } catch {
          payload = null;
        }

        if (!res.ok || !payload || payload.ok !== true) {
          const msg = resolveApiErrorMessage(
            res,
            payload,
            "無法移除該則短箋，請稍後再試"
          );
          showToast(msg);
          return;
        }

        state.letters = state.letters.filter((item) => item.id !== letterId);
        showToast("已移除該則短箋");
      } catch {
        showToast("連線失敗，無法移除短箋");
      } finally {
        state.inFlightDeletes.delete(letterId);
        renderLettersList();
      }
    }

    /* ------------------------------------------------------------------------
       Master Page Render & SPA Member Switching
       ------------------------------------------------------------------------ */

    function renderActiveMember({ reloadLetters = true } = {}) {
      const { member, profile } = getActiveBundle();

      document.title = `${member.nameTc} ${member.nameEn} — ATELIER IVE 五週年人物專誌`;
      const metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc) {
        metaDesc.setAttribute(
          "content",
          profile.metaDescription || member.essay || ""
        );
      }

      bodyEl.dataset.memberId = member.id;
      bodyEl.style.setProperty("--member-bg", member.plateBg || "#F7F1E5");
      bodyEl.style.setProperty("--member-accent", member.plateAccent || "#A67C3B");
      bodyEl.style.setProperty(
        "--member-accent-soft",
        hexToRgba(member.plateAccent, 0.14)
      );

      const folioNo = document.getElementById("member-folio-no");
      if (folioNo) {
        folioNo.textContent = `${
          profile.monographCode || `MONOGRAPH ${member.roman}`
        } — ATELIER IVE ARCHIVE`;
      }

      const debutCounter = document.getElementById("member-debut-counter");
      if (debutCounter) {
        const days = computeDaysSinceDebut(atelierData.debutDate || "2021-12-01");
        debutCounter.textContent = `D+${days.toLocaleString("en-US")} WITH DIVE`;
      }

      renderSwitcher();
      updateBiasControls();
      renderHero(member, profile);
      renderStory(member, profile);
      renderMusicAndStages(member, profile);
      renderMiniveAndNotes(member, profile);
      renderAdjacentAndDirectory();
      updateLettersHeaderAndScope(member);

      if (reloadLetters) {
        loadMemberLetters();
      }
    }

    function navigateToMember(nextMemberId, { pushHistory = true } = {}) {
      const cleanId =
        typeof nextMemberId === "string" ? nextMemberId.trim().toLowerCase() : "";
      if (!membersById.has(cleanId)) return;

      if (pushHistory && typeof window.history !== "undefined" && window.history.pushState) {
        const targetUrl = buildMemberPageUrl(cleanId, window.location.pathname);
        window.history.pushState({ memberId: cleanId }, "", targetUrl);
      }

      clearLetterCooldown({ restoreUI: true });
      state.activeMemberId = cleanId;
      state.quoteIndex = 0;
      renderActiveMember({ reloadLetters: true });

      try {
        window.scrollTo({ top: 0, behavior: "auto" });
      } catch {
        window.scrollTo(0, 0);
      }
    }

    function bindEvents() {
      // Delegated SPA navigation for switcher, adjacent cards, and directory strip
      document.addEventListener("click", (e) => {
        if (!e || e.defaultPrevented) return;
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
          return;
        }
        const target = e.target;
        if (!target || typeof target.closest !== "function") return;
        const link = target.closest(
          "#member-switcher a[data-member-id], #member-prev-card[data-member-id], #member-next-card[data-member-id], #member-directory-strip a[data-member-id]"
        );
        if (!link) return;

        const targetId = link.getAttribute("data-member-id");
        if (!targetId || !membersById.has(targetId)) return;

        e.preventDefault();
        if (targetId !== state.activeMemberId) {
          navigateToMember(targetId, { pushHistory: true });
        } else {
          window.scrollTo({ top: 0, behavior: "auto" });
        }
      });

      window.addEventListener("popstate", () => {
        const resolved = resolveMemberIdFromLocation(
          window.location.pathname,
          window.location.search,
          window.location.hash,
          memberIds
        );
        if (resolved.memberId !== state.activeMemberId) {
          clearLetterCooldown({ restoreUI: true });
          state.activeMemberId = resolved.memberId;
          state.quoteIndex = 0;
          renderActiveMember({ reloadLetters: true });
        }
      });

      const biasBtn = document.getElementById("member-bias-btn");
      if (biasBtn) {
        biasBtn.addEventListener("click", () => {
          const { member } = getActiveBundle();
          state.biasId = member.id;
          saveBiasAndPassToStorage(member);
          updateBiasControls();
          showToast(
            `已將 ${member.nameTc} (${member.nameEn}) 設為本命，並同步至 DIVE 會員卡`
          );
        });
      }

      const chordBtn = document.getElementById("member-chord-btn");
      if (chordBtn) {
        chordBtn.addEventListener("click", () => {
          const { member, profile } = getActiveBundle();
          playMemberChord(profile.chord);
          pulseSoloVinyl();
          showToast(`正在播放 ${member.nameTc} 的專屬沙龍和弦`);
        });
      }

      const nextQuoteBtn = document.getElementById("member-next-quote-btn");
      if (nextQuoteBtn) {
        nextQuoteBtn.addEventListener("click", () => {
          const { profile } = getActiveBundle();
          const quotes = Array.isArray(profile.quotes) ? profile.quotes : [];
          if (quotes.length === 0) return;
          state.quoteIndex = (state.quoteIndex + 1) % quotes.length;
          renderQuoteCard(profile);
        });
      }

      const scopeMemberBtn = document.getElementById("member-letters-scope-member");
      const scopeAllBtn = document.getElementById("member-letters-scope-all");
      if (scopeMemberBtn) {
        scopeMemberBtn.addEventListener("click", () => {
          if (state.lettersScope === "member") return;
          state.lettersScope = "member";
          const { member } = getActiveBundle();
          updateLettersHeaderAndScope(member);
          loadMemberLetters();
        });
      }
      if (scopeAllBtn) {
        scopeAllBtn.addEventListener("click", () => {
          if (state.lettersScope === "all") return;
          state.lettersScope = "all";
          const { member } = getActiveBundle();
          updateLettersHeaderAndScope(member);
          loadMemberLetters();
        });
      }

      const letterForm = document.getElementById("member-letter-form");
      const letterBody = document.getElementById("member-letter-body");
      const charCountEl = document.getElementById("member-letter-char-count");

      const updateCharCount = () => {
        if (!charCountEl) return;
        const len = letterBody ? String(letterBody.value || "").length : 0;
        charCountEl.textContent = `${len} / ${MAX_BODY_CHARS}`;
        charCountEl.classList.toggle(
          "is-near-limit",
          len >= 220 && len < MAX_BODY_CHARS
        );
        charCountEl.classList.toggle("is-at-limit", len >= MAX_BODY_CHARS);
      };

      if (letterBody) {
        letterBody.addEventListener("input", updateCharCount);
        updateCharCount();
      }

      if (letterForm) {
        letterForm.addEventListener("submit", handleLetterSubmit);
        letterForm.addEventListener("reset", () => {
          setTimeout(updateCharCount, 0);
        });
      }

      const lettersList = document.getElementById("member-letters-list");
      if (lettersList) {
        lettersList.addEventListener("click", (e) => {
          const target = e.target;
          if (!target || typeof target.closest !== "function") return;

          const heartBtn = target.closest(".heart-btn");
          if (heartBtn && lettersList.contains(heartBtn)) {
            const id = heartBtn.getAttribute("data-heart-id");
            handleHeartClick(id, heartBtn);
            return;
          }

          const deleteBtn = target.closest(".delete-note-btn");
          if (deleteBtn && lettersList.contains(deleteBtn)) {
            const id = deleteBtn.getAttribute("data-delete-id");
            handleDeleteClick(id, deleteBtn);
          }
        });
      }

      const masthead = document.getElementById("member-masthead");
      const progressBar = document.getElementById("member-reading-progress");
      const backToTopBtn = document.getElementById("member-back-to-top");

      const onScroll = () => {
        const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
        const docHeight =
          document.documentElement.scrollHeight -
          document.documentElement.clientHeight;
        const ratio =
          docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0;

        if (masthead) {
          masthead.classList.toggle("is-scrolled", scrollTop > 24);
        }
        if (progressBar) {
          progressBar.style.width = `${ratio}%`;
        }
        if (backToTopBtn) {
          backToTopBtn.hidden = !(scrollTop > 420);
        }
      };

      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();

      if (backToTopBtn) {
        backToTopBtn.addEventListener("click", () => {
          const reduced = Boolean(
            typeof window.matchMedia === "function" &&
              window.matchMedia("(prefers-reduced-motion: reduce)").matches
          );
          try {
            window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
          } catch {
            window.scrollTo(0, 0);
          }
        });
      }
    }

    bindEvents();
    renderActiveMember({ reloadLetters: true });

    return {
      getState: () => ({
        activeMemberId: state.activeMemberId,
        biasId: state.biasId,
        quoteIndex: state.quoteIndex,
        lettersScope: state.lettersScope,
        lettersMode: state.lettersMode
      }),
      navigateToMember,
      loadMemberLetters
    };
  }

  /* --------------------------------------------------------------------------
     Auto-Boot (Browser Only) & UMD Exports
     -------------------------------------------------------------------------- */

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initMemberPage);
    } else {
      initMemberPage();
    }
  }

  const exportedApi = {
    MEMBER_IDS,
    STORAGE_KEYS,
    resolveMemberIdFromLocation,
    buildMemberPageUrl,
    resolveRootAssetPath,
    computeMemberAdjacent,
    computeAgeAndCountdown,
    hexToRgba,
    getOrCreateDeviceToken,
    validateMemberProfilesData,
    sanitizeAndValidateClientInput,
    escapeHtml,
    initMemberPage
  };

  if (typeof window !== "undefined") {
    window.ATELIER_MEMBER_PAGE = exportedApi;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exportedApi;
  }
})();
