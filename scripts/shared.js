/* ==========================================================================
   ATELIER IVE — Shared Browser & Node Helpers (UI, Storage, Audio & Letters)
   ========================================================================== */

(function () {
  "use strict";

  const DEVICE_TOKEN_KEY = "atelier_ive_device_token_v1";
  const LOCAL_LETTERS_KEY = "atelier_ive_letters_v1";
  const LOCAL_LIKED_KEY = "atelier_ive_liked_v1";
  const ATELIER_CLIENT_HEADER = "atelier-ive-web";
  const DEFAULT_SECURITY_BADGE_TEXT = "⛨ 同源 API 防護 · 頻率限制 · 匿名雜湊驗證已啟用";
  const TOKEN_REGEX = /^[A-Za-z0-9_-]{16,128}$/;
  const TOKEN_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
  const INVISIBLE_BIDI_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
  const MAX_AUTHOR_CHARS = 24;
  const MIN_BODY_CHARS = 4;
  const MAX_BODY_CHARS = 260;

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

  let audioCtx = null;
  let toastTimer = null;
  const TIME_MS_CACHE = new Map();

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
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2800);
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

  function safeStorageGet(key, fallback, storage) {
    const store = resolveStorage(storage);
    if (!store || typeof store.getItem !== "function") return fallback;
    try {
      const raw = store.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function safeStorageSet(key, value, storage) {
    const store = resolveStorage(storage);
    if (!store || typeof store.setItem !== "function") return;
    try {
      store.setItem(key, JSON.stringify(value));
    } catch {}
  }

  function loadJsonArray(key, storage) {
    const val = safeStorageGet(key, [], storage);
    return Array.isArray(val) ? val : [];
  }

  function saveJsonArray(key, list, storage) {
    safeStorageSet(key, Array.isArray(list) ? list : [], storage);
  }

  function playChord(frequencies) {
    if (!Array.isArray(frequencies) || frequencies.length === 0) return false;
    try {
      const Ctor = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
      if (!Ctor) return false;
      if (!audioCtx) audioCtx = new Ctor();
      if (audioCtx.state === "suspended" && typeof audioCtx.resume === "function") audioCtx.resume();
      const now = audioCtx.currentTime;
      const master = audioCtx.createGain();
      master.gain.setValueAtTime(0.11, now);
      master.connect(audioCtx.destination);
      for (let i = 0; i < frequencies.length; i += 1) {
        const freq = frequencies[i];
        if (typeof freq !== "number" || !Number.isFinite(freq) || freq <= 0) continue;
        const osc = audioCtx.createOscillator();
        const overtone = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const overtoneGain = audioCtx.createGain();
        osc.type = "sine";
        overtone.type = "triangle";
        osc.frequency.setValueAtTime(freq, now);
        overtone.frequency.setValueAtTime(freq * 2, now);
        overtoneGain.gain.setValueAtTime(0.12, now);
        const start = now + i * 0.095;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.26 / frequencies.length, start + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 2.4);
        osc.connect(gain);
        overtone.connect(overtoneGain);
        overtoneGain.connect(gain);
        gain.connect(master);
        osc.start(start);
        overtone.start(start);
        osc.stop(start + 2.5);
        overtone.stop(start + 2.5);
      }
      return true;
    } catch {
      return false;
    }
  }

  function computeDaysSinceDebut(debutDate = "2021-12-01") {
    const debut = new Date(`${debutDate}T00:00:00+09:00`);
    return Math.max(1, Math.floor((Date.now() - debut.getTime()) / 86400000) + 1);
  }

  function generateDeviceToken() {
    try {
      const gCrypto = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
      if (gCrypto && typeof gCrypto.randomUUID === "function") {
        const uuid = gCrypto.randomUUID();
        if (typeof uuid === "string" && TOKEN_REGEX.test(uuid)) return uuid;
      }
      if (gCrypto && typeof gCrypto.getRandomValues === "function") {
        const bytes = new Uint8Array(32);
        gCrypto.getRandomValues(bytes);
        let tok = "";
        for (let i = 0; i < bytes.length; i += 1) tok += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
        return tok;
      }
    } catch {}
    let fallback = "atelier_";
    for (let i = 0; i < 24; i += 1) fallback += TOKEN_ALPHABET[Math.floor(Math.random() * TOKEN_ALPHABET.length)];
    return fallback;
  }

  function getOrCreateDeviceToken(storage, key = DEVICE_TOKEN_KEY) {
    const store = resolveStorage(storage);
    if (store && typeof store.getItem === "function") {
      try {
        const existing = store.getItem(key);
        if (typeof existing === "string" && TOKEN_REGEX.test(existing)) return existing;
      } catch {}
    }
    const token = generateDeviceToken();
    if (store && typeof store.setItem === "function") {
      try { store.setItem(key, token); } catch {}
    }
    return token;
  }

  function buildLettersApiUrl(basePath, params) {
    const cleanBase = typeof basePath === "string" && basePath.trim() ? basePath.trim() : "/api/letters";
    if (!params || typeof params !== "object") return cleanBase;
    const search = new URLSearchParams();
    for (const k of ["to", "sort"]) {
      if (params[k] !== undefined && params[k] !== null) {
        const val = String(params[k]).trim();
        if (val) search.set(k, val);
      }
    }
    for (const [k, minVal] of [["limit", 1], ["offset", 0]]) {
      if (params[k] !== undefined && params[k] !== null && params[k] !== "") {
        const num = Number(params[k]);
        if (Number.isFinite(num) && num >= minVal) search.set(k, String(Math.trunc(num)));
      }
    }
    const qs = search.toString();
    if (!qs) return cleanBase;
    return cleanBase.includes("?")
      ? `${cleanBase}${cleanBase.endsWith("?") || cleanBase.endsWith("&") ? "" : "&"}${qs}`
      : `${cleanBase}?${qs}`;
  }

  function formatSyncStatus(mode, storageType) {
    if (mode === "remote") {
      return {
        label: storageType === "postgres" ? "LIVE ARCHIVE · 雲端共享" : "LIVE ARCHIVE · 共享短箋牆",
        badgeClass: "is-live",
        note: "短箋會即時同步至 ATELIER 共享手札牆，所有造訪的 DIVE 都能閱讀並點亮愛心；你本人可隨時移除自己發表的短箋。"
      };
    }
    return {
      label: "LOCAL ARCHIVE · 本機暫存",
      badgeClass: "is-local",
      note: "目前處於離線／純靜態預覽模式，短箋將保存在你的瀏覽器本地空間，隨時回來都能翻閱。"
    };
  }

  function formatDateFromTimestamp(isoOrDate) {
    if (!isoOrDate) return "";
    const parsed = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(parsed.getTime())) return "";
    const mm = String(parsed.getMonth() + 1).padStart(2, "0");
    const dd = String(parsed.getDate()).padStart(2, "0");
    return `${parsed.getFullYear()}.${mm}.${dd}`;
  }

  function normalizeLetter(item) {
    const src = item && typeof item === "object" ? item : {};
    const id = src.id !== undefined && src.id !== null ? String(src.id).trim() : "";
    const to = typeof src.to === "string" && src.to.trim() ? src.to.trim() : "OT6";
    const toLabel = typeof src.toLabel === "string" && src.toLabel.trim() ? src.toLabel.trim() : RECIPIENT_LABEL_MAP[to] || "致 IVE 全體";
    const author = typeof src.author === "string" && src.author.trim() ? src.author.trim() : "匿名 DIVE";
    let createdAt = "";
    if (typeof src.createdAt === "string" && src.createdAt.trim()) createdAt = src.createdAt.trim();
    else if (typeof src.createdAt === "number" && Number.isFinite(src.createdAt)) createdAt = new Date(src.createdAt).toISOString();
    const date = typeof src.date === "string" && src.date.trim() ? src.date.trim() : formatDateFromTimestamp(createdAt);
    const body = typeof src.body === "string" ? src.body : String(src.body ?? "");
    const rawHearts = Number(src.hearts);
    const hearts = Number.isFinite(rawHearts) ? Math.max(0, Math.trunc(rawHearts)) : 0;
    const isSeed = Boolean(src.isSeed);
    const canDelete = !isSeed && (src.canDelete !== undefined && src.canDelete !== null
      ? Boolean(src.canDelete)
      : src.isOwner !== undefined && src.isOwner !== null
        ? Boolean(src.isOwner)
        : Boolean(src.userCreated));
    return { id, to, toLabel, author, date, createdAt, body, hearts, likedByMe: Boolean(src.likedByMe), canDelete, isSeed };
  }

  function parseCachedTime(raw) {
    let cached = TIME_MS_CACHE.get(raw);
    if (cached !== undefined) return cached;
    cached = Date.parse(raw);
    if (Number.isFinite(cached)) {
      if (TIME_MS_CACHE.size >= 2048) TIME_MS_CACHE.clear();
      TIME_MS_CACHE.set(raw, cached);
      return cached;
    }
    return NaN;
  }

  function getLetterTimeMs(item) {
    if (!item || typeof item !== "object") return 0;
    if (typeof item.createdAt === "string" && item.createdAt.trim()) {
      const parsed = parseCachedTime(item.createdAt.trim());
      if (Number.isFinite(parsed)) return parsed;
    } else if (typeof item.createdAt === "number" && Number.isFinite(item.createdAt)) {
      return item.createdAt;
    }
    if (typeof item.date === "string" && item.date.trim()) {
      const normalized = item.date.trim().replace(/\./g, "-");
      const isoLike = /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? `${normalized}T00:00:00.000Z` : normalized;
      const parsedDate = parseCachedTime(isoLike);
      if (Number.isFinite(parsedDate)) return parsedDate;
    }
    return 0;
  }

  function isUserOwnedNote(item) {
    return Boolean(item && typeof item === "object" && item.isSeed !== true && (item.canDelete || item.userCreated));
  }

  function getUserIdTimestamp(item) {
    if (!item || typeof item.id !== "string" || !item.id.startsWith("user-")) return 0;
    const n = Number(item.id.slice(5));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  function sortAndFilterLocalLetters(letters, recipient = "all", sort = "newest") {
    const list = Array.isArray(letters) ? letters : [];
    const activeRecipient = typeof recipient === "string" && recipient.trim() ? recipient.trim() : "all";
    const isPopular = sort === "popular";
    const decorated = [];
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      if (!item || typeof item !== "object") continue;
      const itemTo = typeof item.to === "string" && item.to.trim() ? item.to.trim() : "OT6";
      if (activeRecipient !== "all" && itemTo !== activeRecipient) continue;
      const rawH = Number(item.hearts);
      decorated.push({
        item,
        index: i,
        hearts: isPopular && Number.isFinite(rawH) ? Math.max(0, Math.trunc(rawH)) : 0,
        timeMs: getLetterTimeMs(item),
        owned: isUserOwnedNote(item) ? 1 : 0,
        userIdTs: getUserIdTimestamp(item)
      });
    }
    decorated.sort((a, b) => {
      if (isPopular && b.hearts !== a.hearts) return b.hearts - a.hearts;
      if (b.timeMs !== a.timeMs) return b.timeMs - a.timeMs;
      if (b.owned !== a.owned) return b.owned - a.owned;
      if (b.userIdTs !== a.userIdTs) return b.userIdTs - a.userIdTs;
      return a.index - b.index;
    });
    const out = new Array(decorated.length);
    for (let i = 0; i < decorated.length; i += 1) out[i] = decorated[i].item;
    return out;
  }

  function hasSuspiciousClientContent(text) {
    if (typeof text !== "string" || !text) return false;
    if (
      /<script/i.test(text) ||
      /javascript\s*:/i.test(text) ||
      /data\s*:\s*text\/html/i.test(text) ||
      /\bon(?:error|load|click|mouseover|focus)\s*=/i.test(text)
    ) return true;
    const urlMatches = text.match(/(?:https?:\/\/|www\.)\S+/gi);
    return Boolean(urlMatches && urlMatches.length >= 2);
  }

  function sanitizeAndValidateClientInput(author, body) {
    const rawAuthor = typeof author === "string" ? author : author == null ? "" : String(author);
    const rawBody = typeof body === "string" ? body : body == null ? "" : String(body);
    const cleanedAuthor = rawAuthor.replace(INVISIBLE_BIDI_REGEX, "").trim();
    const cleanedBody = rawBody.replace(/\r\n?/g, "\n").replace(INVISIBLE_BIDI_REGEX, "").trim();

    if (Array.from(cleanedAuthor).length > MAX_AUTHOR_CHARS) {
      return { ok: false, code: "VALIDATION_ERROR", message: "署名不可超過 24 個字元" };
    }
    const bodyLen = Array.from(cleanedBody).length;
    if (bodyLen < MIN_BODY_CHARS) {
      return { ok: false, code: "VALIDATION_ERROR", message: "請至少輸入 4 個字的心意短箋" };
    }
    if (bodyLen > MAX_BODY_CHARS) {
      return { ok: false, code: "VALIDATION_ERROR", message: "短箋內容請控制在 260 字以內" };
    }
    if (hasSuspiciousClientContent(cleanedAuthor) || hasSuspiciousClientContent(cleanedBody)) {
      return { ok: false, code: "SPAM_DETECTED", message: "偵測到疑似廣告連結或異常腳本內容，請移除後再試" };
    }
    return { ok: true, author: cleanedAuthor || "匿名 DIVE", body: cleanedBody };
  }

  function parseRetryAfterSeconds(res, fallbackSec = 15) {
    if (!res || !res.headers || typeof res.headers.get !== "function") return fallbackSec;
    const raw = res.headers.get("Retry-After");
    if (!raw || !String(raw).trim()) return fallbackSec;
    const trimmed = String(raw).trim();
    const num = Number(trimmed);
    if (Number.isFinite(num)) return Math.min(120, Math.max(1, Math.ceil(num)));
    const parsedMs = Date.parse(trimmed);
    if (Number.isFinite(parsedMs)) return Math.min(120, Math.max(1, Math.ceil((parsedMs - Date.now()) / 1000)));
    return fallbackSec;
  }

  function resolveApiErrorMessage(res, payload, fallbackMsg) {
    const code = payload?.error && typeof payload.error.code === "string" ? payload.error.code : "";
    const serverMsg = payload?.error && typeof payload.error.message === "string" ? payload.error.message.trim() : "";
    if (res?.status === 403 && code === "FORBIDDEN_ORIGIN") return "拒絕跨來源 API 存取，請確認由本站同源頁面送出操作";
    if (res?.status === 415 && code === "UNSUPPORTED_MEDIA_TYPE") return "請求資料格式不符（需為 JSON 格式），請重新整理頁面後再試";
    if (res?.status === 429) return serverMsg || `操作過於頻繁，請稍候 ${parseRetryAfterSeconds(res, 15)} 秒後再試`;
    if (res?.status === 403) return serverMsg || "拒絕執行此操作，請確認來源與權限後再試";
    if (res?.status === 415) return serverMsg || "請求格式不受支援，請重新整理頁面後再試";
    return serverMsg || fallbackMsg;
  }

  function buildApiHeaders(token, extraHeaders) {
    return {
      Accept: "application/json",
      "X-Atelier-Client": ATELIER_CLIENT_HEADER,
      "X-Atelier-Device-Token": token,
      ...(extraHeaders || {})
    };
  }

  function buildOfflineLetters(userLetters, likedIds, defaultLetters) {
    const likedSet = new Set((Array.isArray(likedIds) ? likedIds : []).map((id) => String(id)));
    const seen = new Set();
    const combined = [];
    for (const raw of Array.isArray(userLetters) ? userLetters : []) {
      if (!raw || typeof raw !== "object") continue;
      const n = normalizeLetter({ ...raw, isSeed: false, canDelete: true });
      if (!n.id || seen.has(n.id)) continue;
      seen.add(n.id);
      const liked = likedSet.has(n.id);
      combined.push({ ...n, userCreated: true, canDelete: true, isSeed: false, likedByMe: liked, hearts: n.hearts + (liked ? 1 : 0) });
    }
    for (const raw of Array.isArray(defaultLetters) ? defaultLetters : []) {
      if (!raw || typeof raw !== "object") continue;
      const id = raw.id != null ? String(raw.id) : "";
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const n = normalizeLetter({ ...raw, createdAt: raw.createdAt || SEED_CREATED_AT_MAP[id] || "", isSeed: true, canDelete: false });
      const liked = likedSet.has(n.id);
      combined.push({ ...n, isSeed: true, canDelete: false, likedByMe: liked, hearts: n.hearts + (liked ? 1 : 0) });
    }
    return combined;
  }

  function createCooldownController(onTick, onRestore) {
    let timer = null;
    let remaining = 0;
    const clear = (restore = true) => {
      if (timer) { clearInterval(timer); timer = null; }
      remaining = 0;
      if (restore && typeof onRestore === "function") onRestore();
    };
    const start = (seconds) => {
      clear(false);
      remaining = Math.min(120, Math.max(1, Math.trunc(Number(seconds) || 15)));
      onTick(remaining);
      timer = setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) clear(true);
        else onTick(remaining);
      }, 1000);
    };
    return { start, clear, getRemaining: () => remaining };
  }

  const exported = {
    DEVICE_TOKEN_KEY,
    LOCAL_LETTERS_KEY,
    LOCAL_LIKED_KEY,
    ATELIER_CLIENT_HEADER,
    DEFAULT_SECURITY_BADGE_TEXT,
    TOKEN_REGEX,
    INVISIBLE_BIDI_REGEX,
    MAX_AUTHOR_CHARS,
    MIN_BODY_CHARS,
    MAX_BODY_CHARS,
    RECIPIENT_LABEL_MAP,
    SEED_CREATED_AT_MAP,
    escapeHtml,
    showToast,
    resolveStorage,
    safeStorageGet,
    safeStorageSet,
    loadJsonArray,
    saveJsonArray,
    playChord,
    computeDaysSinceDebut,
    generateDeviceToken,
    getOrCreateDeviceToken,
    buildLettersApiUrl,
    formatSyncStatus,
    formatDateFromTimestamp,
    normalizeLetter,
    getLetterTimeMs,
    isUserOwnedNote,
    getUserIdTimestamp,
    sortAndFilterLocalLetters,
    hasSuspiciousClientContent,
    sanitizeAndValidateClientInput,
    parseRetryAfterSeconds,
    resolveApiErrorMessage,
    buildApiHeaders,
    buildOfflineLetters,
    createCooldownController
  };

  if (typeof window !== "undefined") window.ATELIER_SHARED = exported;
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
})();
