/* ==========================================================================
   ATELIER IVE — Shared 5th Anniversary Letters Wall Client
   Pure Testable Helpers + Progressive-Enhancement Guestbook Controller
   ========================================================================== */

(function () {
  "use strict";

  const DEVICE_TOKEN_KEY = "atelier_ive_device_token_v1";
  const LOCAL_LETTERS_KEY = "atelier_ive_letters_v1";
  const LOCAL_LIKED_KEY = "atelier_ive_liked_v1";

  const DEFAULT_PAGE_LIMIT = 50;
  const MAX_AUTHOR_CHARS = 24;
  const MAX_BODY_CHARS = 260;
  const MIN_BODY_CHARS = 4;
  const INVISIBLE_BIDI_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
  const ATELIER_CLIENT_HEADER = "atelier-ive-web";
  const DEFAULT_SECURITY_BADGE_TEXT =
    "⛨ 同源 API 防護 · 頻率限制 · 匿名雜湊驗證已啟用";
  const TOKEN_REGEX = /^[A-Za-z0-9_-]{16,128}$/;
  const TOKEN_ALPHABET =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";

  const RECIPIENT_LABEL_MAP = {
    OT6: "致 IVE 全體",
    yujin: "致 安俞真",
    gaeul: "致 金秋天",
    rei: "致 直井怜",
    wonyoung: "致 張員瑛",
    liz: "致 Liz",
    leeseo: "致 李賢瑞"
  };

  const SEED_CREATED_AT_MAP = {
    "seed-1": "2026-12-01T00:00:00.000Z",
    "seed-2": "2026-12-02T00:00:00.000Z",
    "seed-3": "2026-12-03T00:00:00.000Z",
    "seed-4": "2026-12-03T01:00:00.000Z"
  };

  const DEFAULT_MEMBERS_FALLBACK = [
    { id: "yujin", nameTc: "安俞真", nameEn: "AN YUJIN" },
    { id: "gaeul", nameTc: "金秋天", nameEn: "GAEUL" },
    { id: "rei", nameTc: "直井怜", nameEn: "REI" },
    { id: "wonyoung", nameTc: "張員瑛", nameEn: "JANG WONYOUNG" },
    { id: "liz", nameTc: "金志垣", nameEn: "LIZ" },
    { id: "leeseo", nameTc: "李賢瑞", nameEn: "LEESEO" }
  ];

  let fallbackToastTimer = null;

  /* --------------------------------------------------------------------------
     Pure / Testable Functions
     -------------------------------------------------------------------------- */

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
        const existing = store.getItem(DEVICE_TOKEN_KEY);
        if (typeof existing === "string" && TOKEN_REGEX.test(existing)) {
          return existing;
        }
      } catch {
        // Ignore storage read errors in restricted modes
      }
    }

    const token = generateDeviceToken();

    if (store && typeof store.setItem === "function") {
      try {
        store.setItem(DEVICE_TOKEN_KEY, token);
      } catch {
        // Ignore storage write errors in restricted modes
      }
    }

    return token;
  }

  function buildLettersApiUrl(basePath, params) {
    const cleanBase =
      typeof basePath === "string" && basePath.trim()
        ? basePath.trim()
        : "/api/letters";

    if (!params || typeof params !== "object") {
      return cleanBase;
    }

    const search = new URLSearchParams();

    if (params.to !== undefined && params.to !== null) {
      const toVal = String(params.to).trim();
      if (toVal) {
        search.set("to", toVal);
      }
    }

    if (params.sort !== undefined && params.sort !== null) {
      const sortVal = String(params.sort).trim();
      if (sortVal) {
        search.set("sort", sortVal);
      }
    }

    if (params.limit !== undefined && params.limit !== null && params.limit !== "") {
      const limitNum = Number(params.limit);
      if (Number.isFinite(limitNum) && limitNum > 0) {
        search.set("limit", String(Math.trunc(limitNum)));
      }
    }

    if (params.offset !== undefined && params.offset !== null && params.offset !== "") {
      const offsetNum = Number(params.offset);
      if (Number.isFinite(offsetNum) && offsetNum >= 0) {
        search.set("offset", String(Math.trunc(offsetNum)));
      }
    }

    const qs = search.toString();
    if (!qs) return cleanBase;

    if (cleanBase.includes("?")) {
      const separator =
        cleanBase.endsWith("?") || cleanBase.endsWith("&") ? "" : "&";
      return `${cleanBase}${separator}${qs}`;
    }

    return `${cleanBase}?${qs}`;
  }

  function formatSyncStatus(mode, storageType) {
    if (mode === "remote") {
      return {
        label:
          storageType === "postgres"
            ? "LIVE ARCHIVE · 雲端共享"
            : "LIVE ARCHIVE · 共享短箋牆",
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
    const parsed = new Date(isoOrDate);
    if (Number.isNaN(parsed.getTime())) return "";
    const yyyy = parsed.getFullYear();
    const mm = String(parsed.getMonth() + 1).padStart(2, "0");
    const dd = String(parsed.getDate()).padStart(2, "0");
    return `${yyyy}.${mm}.${dd}`;
  }

  function normalizeLetter(item) {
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

    let createdAt = "";
    if (typeof src.createdAt === "string" && src.createdAt.trim()) {
      createdAt = src.createdAt.trim();
    } else if (typeof src.createdAt === "number" && Number.isFinite(src.createdAt)) {
      createdAt = new Date(src.createdAt).toISOString();
    }

    const date =
      typeof src.date === "string" && src.date.trim()
        ? src.date.trim()
        : formatDateFromTimestamp(createdAt);

    const body =
      typeof src.body === "string"
        ? src.body
        : src.body !== undefined && src.body !== null
          ? String(src.body)
          : "";

    const rawHearts = Number(src.hearts);
    const hearts = Number.isFinite(rawHearts)
      ? Math.max(0, Math.trunc(rawHearts))
      : 0;

    const likedByMe = Boolean(src.likedByMe);
    const isSeed = Boolean(src.isSeed);
    const canDelete =
      src.canDelete !== undefined && src.canDelete !== null
        ? Boolean(src.canDelete) && !isSeed
        : Boolean(src.userCreated) && !isSeed;

    return {
      id,
      to,
      toLabel,
      author,
      date,
      createdAt,
      body,
      hearts,
      likedByMe,
      canDelete,
      isSeed
    };
  }

  function getLetterTimeMs(item) {
    if (!item || typeof item !== "object") return 0;

    if (typeof item.createdAt === "string" && item.createdAt.trim()) {
      const parsed = Date.parse(item.createdAt.trim());
      if (Number.isFinite(parsed)) return parsed;
    } else if (typeof item.createdAt === "number" && Number.isFinite(item.createdAt)) {
      return item.createdAt;
    }

    if (typeof item.date === "string" && item.date.trim()) {
      const normalizedDate = item.date.trim().replace(/\./g, "-");
      const isoLike = /^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)
        ? `${normalizedDate}T00:00:00.000Z`
        : normalizedDate;
      const parsedDate = Date.parse(isoLike);
      if (Number.isFinite(parsedDate)) return parsedDate;
    }

    return 0;
  }

  function isUserOwnedNote(item) {
    if (!item || typeof item !== "object") return false;
    if (item.isSeed === true) return false;
    return Boolean(item.canDelete || item.userCreated);
  }

  function getUserIdTimestamp(item) {
    if (!item || typeof item.id !== "string") return 0;
    const match = /^user-(\d+)$/.exec(item.id);
    return match ? Number(match[1]) : 0;
  }

  function sortAndFilterLocalLetters(letters, recipient = "all", sort = "newest") {
    const list = Array.isArray(letters) ? letters : [];
    const activeRecipient =
      typeof recipient === "string" && recipient.trim()
        ? recipient.trim()
        : "all";
    const activeSort = sort === "popular" ? "popular" : "newest";

    const filtered = [];
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      if (!item || typeof item !== "object") continue;
      const itemTo =
        typeof item.to === "string" && item.to.trim() ? item.to.trim() : "OT6";
      if (activeRecipient !== "all" && itemTo !== activeRecipient) {
        continue;
      }
      filtered.push({ item, index: i });
    }

    filtered.sort((a, b) => {
      if (activeSort === "popular") {
        const heartsA = Number.isFinite(Number(a.item.hearts))
          ? Math.max(0, Math.trunc(Number(a.item.hearts)))
          : 0;
        const heartsB = Number.isFinite(Number(b.item.hearts))
          ? Math.max(0, Math.trunc(Number(b.item.hearts)))
          : 0;
        if (heartsB !== heartsA) {
          return heartsB - heartsA;
        }
      }

      const timeDiff = getLetterTimeMs(b.item) - getLetterTimeMs(a.item);
      if (timeDiff !== 0) {
        return timeDiff;
      }

      const userDiff =
        (isUserOwnedNote(b.item) ? 1 : 0) - (isUserOwnedNote(a.item) ? 1 : 0);
      if (userDiff !== 0) {
        return userDiff;
      }

      const userIdTimeDiff =
        getUserIdTimestamp(b.item) - getUserIdTimestamp(a.item);
      if (userIdTimeDiff !== 0) {
        return userIdTimeDiff;
      }

      return a.index - b.index;
    });

    return filtered.map((entry) => entry.item);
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
     DOM, Escape & Local Storage Helpers
     -------------------------------------------------------------------------- */

  function fallbackEscapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeHtml(str) {
    if (
      typeof window !== "undefined" &&
      window.ATELIER_API &&
      typeof window.ATELIER_API.escapeHtml === "function"
    ) {
      return window.ATELIER_API.escapeHtml(str);
    }
    return fallbackEscapeHtml(str);
  }

  function showToast(message) {
    if (
      typeof window !== "undefined" &&
      window.ATELIER_API &&
      typeof window.ATELIER_API.showToast === "function"
    ) {
      window.ATELIER_API.showToast(message);
      return;
    }

    if (typeof document === "undefined") return;
    const toast = document.getElementById("atelier-toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(fallbackToastTimer);
    fallbackToastTimer = setTimeout(() => {
      toast.classList.remove("is-visible");
    }, 2800);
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
      // Ignore quota / restricted mode storage errors
    }
  }

  function getAtelierData() {
    if (typeof window === "undefined") return null;
    return window.ATELIER_DATA || null;
  }

  function buildLocalDisplayLetters(userLetters, likedIds, defaultLetters) {
    const likedSet = new Set(
      (Array.isArray(likedIds) ? likedIds : []).map((id) => String(id))
    );
    const seen = new Set();
    const combined = [];

    const userList = Array.isArray(userLetters) ? userLetters : [];
    for (let i = 0; i < userList.length; i += 1) {
      const raw = userList[i];
      if (!raw || typeof raw !== "object") continue;
      const normalized = normalizeLetter({
        ...raw,
        isSeed: false,
        canDelete: true
      });
      if (!normalized.id || seen.has(normalized.id)) continue;
      seen.add(normalized.id);
      const isLiked = likedSet.has(normalized.id);
      combined.push({
        ...normalized,
        userCreated: true,
        canDelete: true,
        isSeed: false,
        likedByMe: isLiked,
        hearts: normalized.hearts + (isLiked ? 1 : 0)
      });
    }

    const seedList = Array.isArray(defaultLetters) ? defaultLetters : [];
    for (let i = 0; i < seedList.length; i += 1) {
      const raw = seedList[i];
      if (!raw || typeof raw !== "object") continue;
      const seedId = raw.id !== undefined && raw.id !== null ? String(raw.id) : "";
      if (!seedId || seen.has(seedId)) continue;
      seen.add(seedId);
      const normalized = normalizeLetter({
        ...raw,
        createdAt: raw.createdAt || SEED_CREATED_AT_MAP[seedId] || "",
        isSeed: true,
        canDelete: false
      });
      const isLiked = likedSet.has(normalized.id);
      combined.push({
        ...normalized,
        isSeed: true,
        canDelete: false,
        likedByMe: isLiked,
        hearts: normalized.hearts + (isLiked ? 1 : 0)
      });
    }

    return combined;
  }

  /* --------------------------------------------------------------------------
     Interactive Letters Wall Controller
     -------------------------------------------------------------------------- */

  function initLettersWall() {
    if (typeof document === "undefined") return null;

    const form = document.getElementById("letter-form");
    const grid = document.getElementById("letters-wall-grid");
    if (!form || !grid) return null;

    if (form.dataset.lettersBound === "true") {
      return null;
    }
    form.dataset.lettersBound = "true";

    const toSelect = document.getElementById("letter-to-input");
    const authorInput = document.getElementById("letter-author-input");
    const bodyInput = document.getElementById("letter-body-input");
    const websiteInput = document.getElementById("letter-website-input");
    const charCountEl = document.getElementById("letter-char-count");
    const submitBtn = document.getElementById("letter-submit-btn");
    const syncStatusEl = document.getElementById("letters-sync-status");
    const storageNoteEl = document.getElementById("letters-storage-note");
    const securityBadgeEl = document.getElementById("letters-security-badge");

    const countEl = document.getElementById("letters-count");
    const filterSelect = document.getElementById("letter-filter-select");
    const sortSelect = document.getElementById("letter-sort-select");
    const refreshBtn = document.getElementById("letters-refresh-btn");
    const bannerEl = document.getElementById("letters-status-banner");
    const loadMoreBtn = document.getElementById("letters-load-more-btn");

    const data = getAtelierData();
    const members =
      data && Array.isArray(data.members) && data.members.length > 0
        ? data.members
        : DEFAULT_MEMBERS_FALLBACK;
    const defaultLetters =
      data && Array.isArray(data.defaultLetters) ? data.defaultLetters : [];

    const recipientOptions = [
      { value: "OT6", label: "致 IVE 全體 (OT6)" },
      ...members.map((m) => ({
        value: m.id,
        label: `致 ${m.nameTc} (${m.nameEn})`
      }))
    ];

    const state = {
      mode: "local",
      storageType: "local",
      deviceToken: getOrCreateDeviceToken(),
      filter: "all",
      sort: "newest",
      limit: DEFAULT_PAGE_LIMIT,
      letters: [],
      total: 0,
      hasMore: false,
      countsByRecipient: null,
      localLetters: loadJsonArray(LOCAL_LETTERS_KEY),
      localLikedIds: loadJsonArray(LOCAL_LIKED_KEY).map((id) => String(id)),
      isSubmitting: false,
      isLoading: false,
      isLoadingMore: false,
      cooldownTimer: null,
      cooldownRemaining: 0,
      inFlightLikes: new Set(),
      inFlightDeletes: new Set(),
      requestGeneration: 0
    };

    const defaultSubmitText = submitBtn
      ? submitBtn.textContent.trim()
      : "封緘並貼上短箋牆 →";
    const defaultLoadMoreText = loadMoreBtn
      ? loadMoreBtn.textContent.trim()
      : "載入更多短箋 · LOAD MORE";
    const defaultRefreshText = refreshBtn
      ? refreshBtn.textContent.trim()
      : "↻ 重新整理";
    const defaultSecurityBadgeText = securityBadgeEl
      ? securityBadgeEl.textContent.trim()
      : DEFAULT_SECURITY_BADGE_TEXT;

    function buildApiHeaders(extraHeaders) {
      return {
        Accept: "application/json",
        "X-Atelier-Client": ATELIER_CLIENT_HEADER,
        "X-Atelier-Device-Token": state.deviceToken,
        ...(extraHeaders || {})
      };
    }

    function applyCooldownUI(seconds) {
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = `冷卻中（請稍候 ${seconds} 秒）`;
      }
      if (securityBadgeEl) {
        securityBadgeEl.classList.add("is-cooldown");
        securityBadgeEl.textContent = `⛨ 已觸發頻率保護冷卻，請於 ${seconds} 秒後再送出`;
      }
    }

    function clearSubmitCooldown({ restoreUI = true } = {}) {
      if (state.cooldownTimer) {
        clearInterval(state.cooldownTimer);
        state.cooldownTimer = null;
      }
      state.cooldownRemaining = 0;

      if (restoreUI) {
        if (submitBtn && !state.isSubmitting) {
          submitBtn.disabled = false;
          submitBtn.textContent = defaultSubmitText;
        }
        if (securityBadgeEl) {
          securityBadgeEl.classList.remove("is-cooldown");
          securityBadgeEl.textContent = defaultSecurityBadgeText;
        }
      }
    }

    function startSubmitCooldown(seconds) {
      clearSubmitCooldown({ restoreUI: false });
      let remaining = Math.min(120, Math.max(1, Math.trunc(Number(seconds) || 15)));
      state.cooldownRemaining = remaining;
      applyCooldownUI(remaining);

      state.cooldownTimer = setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          clearSubmitCooldown({ restoreUI: true });
          return;
        }
        state.cooldownRemaining = remaining;
        applyCooldownUI(remaining);
      }, 1000);
    }

    if (toSelect) {
      toSelect.innerHTML = recipientOptions
        .map(
          (o) =>
            `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`
        )
        .join("");
    }

    if (filterSelect) {
      filterSelect.innerHTML = [
        `<option value="all">全部短箋</option>`,
        ...recipientOptions.map(
          (o) =>
            `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`
        )
      ].join("");
      filterSelect.value = state.filter;
    }

    if (sortSelect) {
      if (sortSelect.options.length === 0) {
        sortSelect.innerHTML = [
          `<option value="newest">最新留言 · Newest</option>`,
          `<option value="popular">最多愛心 · Most Loved</option>`
        ].join("");
      }
      sortSelect.value = state.sort;
    }

    function updateCharCounter() {
      if (!charCountEl) return;
      const len = bodyInput ? String(bodyInput.value || "").length : 0;
      charCountEl.textContent = `${len} / ${MAX_BODY_CHARS}`;
      charCountEl.classList.toggle("is-near-limit", len >= 220 && len < MAX_BODY_CHARS);
      charCountEl.classList.toggle("is-at-limit", len >= MAX_BODY_CHARS);
    }

    function updateSyncStatusUI() {
      const info = formatSyncStatus(state.mode, state.storageType);

      if (syncStatusEl) {
        syncStatusEl.classList.remove("is-live", "is-local");
        syncStatusEl.classList.add(info.badgeClass);
        syncStatusEl.innerHTML = `<span class="letters-sync-pill__dot" aria-hidden="true"></span><span>${escapeHtml(info.label)}</span>`;
      }

      if (storageNoteEl) {
        storageNoteEl.textContent = info.note;
      }
    }

    function setBanner(message, variant = "info") {
      if (!bannerEl) return;
      bannerEl.hidden = false;
      bannerEl.className = `letters-banner is-${variant}`;
      bannerEl.textContent = message;
    }

    function clearBanner() {
      if (!bannerEl) return;
      bannerEl.hidden = true;
      bannerEl.className = "letters-banner";
      bannerEl.textContent = "";
    }

    function renderSkeletons() {
      grid.setAttribute("aria-busy", "true");
      grid.innerHTML = Array.from({ length: 4 })
        .map(
          () => `
          <article class="letter-note letter-note--skeleton" aria-hidden="true">
            <div>
              <div class="letter-note__head">
                <span class="letter-note__skel-line letter-note__skel-line--short"></span>
                <span class="letter-note__skel-line letter-note__skel-line--tiny"></span>
              </div>
              <div class="letter-note__skel-stack">
                <span class="letter-note__skel-line letter-note__skel-line--long"></span>
                <span class="letter-note__skel-line letter-note__skel-line--long"></span>
                <span class="letter-note__skel-line letter-note__skel-line--med"></span>
              </div>
            </div>
            <div class="letter-note__foot">
              <span class="letter-note__skel-line letter-note__skel-line--short"></span>
              <span class="letter-note__skel-line letter-note__skel-line--tiny"></span>
            </div>
          </article>
        `
        )
        .join("");

      if (loadMoreBtn) {
        loadMoreBtn.hidden = true;
      }
    }

    function getDisplayListAndTotal() {
      if (state.mode === "remote") {
        const list = state.letters.slice();
        const total = Number.isFinite(state.total) ? state.total : list.length;
        return { list, total };
      }

      const localCombined = buildLocalDisplayLetters(
        state.localLetters,
        state.localLikedIds,
        defaultLetters
      );
      const sorted = sortAndFilterLocalLetters(
        localCombined,
        state.filter,
        state.sort
      );
      return { list: sorted, total: sorted.length };
    }

    function renderWall() {
      grid.setAttribute("aria-busy", "false");
      const { list, total } = getDisplayListAndTotal();

      if (countEl) {
        countEl.textContent = `共收錄 ${total} 封短箋`;
      }

      if (loadMoreBtn) {
        const showMore = state.mode === "remote" && state.hasMore === true;
        loadMoreBtn.hidden = !showMore;
        loadMoreBtn.disabled = state.isLoadingMore;
        loadMoreBtn.textContent = state.isLoadingMore
          ? "載入更多中…"
          : defaultLoadMoreText;
      }

      if (list.length === 0) {
        grid.innerHTML =
          '<p class="letters-wall__empty">此分類尚無短箋，成為第一位寫下祝福的 DIVE 吧。</p>';
        return;
      }

      grid.innerHTML = list
        .map((note) => {
          const isLiked = Boolean(note.likedByMe);
          const displayHearts = Math.max(0, Number(note.hearts) || 0);
          const canDelete = note.canDelete === true;
          const likePending = state.inFlightLikes.has(note.id);
          const deletePending = state.inFlightDeletes.has(note.id);

          return `
            <article class="letter-note${canDelete ? " letter-note--own" : ""}" data-letter-id="${escapeHtml(note.id)}">
              <div>
                <div class="letter-note__head">
                  <span class="letter-note__recipient">${escapeHtml(note.toLabel)}</span>
                  <span class="letter-note__meta">
                    ${canDelete ? '<span class="letter-note__own-badge">我的短箋</span>' : ""}
                    <span>${escapeHtml(note.date)}</span>
                  </span>
                </div>
                <p class="letter-note__body" style="margin-top:0.7rem;">${escapeHtml(note.body)}</p>
              </div>
              <div class="letter-note__foot">
                <span class="letter-note__author">— ${escapeHtml(note.author)}</span>
                <div class="letter-note__actions">
                  <button
                    type="button"
                    class="heart-btn${isLiked ? " is-liked" : ""}"
                    data-heart-id="${escapeHtml(note.id)}"
                    aria-pressed="${isLiked ? "true" : "false"}"
                    aria-label="點亮愛心"
                    ${likePending ? "disabled" : ""}
                  >
                    <span aria-hidden="true">${isLiked ? "♥" : "♡"}</span>
                    <span>${displayHearts}</span>
                  </button>
                  ${
                    canDelete
                      ? `<button type="button" class="delete-note-btn" data-delete-id="${escapeHtml(note.id)}" aria-label="刪除此則短箋" ${deletePending ? "disabled" : ""}>移除</button>`
                      : ""
                  }
                </div>
              </div>
            </article>
          `;
        })
        .join("");
    }

    function switchToLocalFallback() {
      state.mode = "local";
      state.storageType = "local";
      state.hasMore = false;
      state.localLetters = loadJsonArray(LOCAL_LETTERS_KEY);
      state.localLikedIds = loadJsonArray(LOCAL_LIKED_KEY).map((id) =>
        String(id)
      );
      updateSyncStatusUI();
      renderWall();
    }

    function canAttemptRemoteFetch() {
      if (typeof fetch !== "function") return false;
      if (
        typeof window !== "undefined" &&
        window.location &&
        window.location.protocol === "file:"
      ) {
        return false;
      }
      return true;
    }

    async function fetchLetters({ showSkeleton = true } = {}) {
      const reqId = ++state.requestGeneration;
      state.isLoading = true;

      if (refreshBtn) {
        refreshBtn.disabled = true;
        refreshBtn.classList.add("is-refreshing");
        refreshBtn.textContent = "同步中…";
      }

      if (showSkeleton) {
        renderSkeletons();
      }

      if (!canAttemptRemoteFetch()) {
        state.isLoading = false;
        if (refreshBtn) {
          refreshBtn.disabled = false;
          refreshBtn.classList.remove("is-refreshing");
          refreshBtn.textContent = defaultRefreshText;
        }
        switchToLocalFallback();
        return false;
      }

      try {
        const url = buildLettersApiUrl("/api/letters", {
          to: state.filter,
          sort: state.sort,
          limit: state.limit,
          offset: 0
        });

        const res = await fetch(url, {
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

        if (reqId !== state.requestGeneration) {
          return true;
        }

        state.mode = "remote";
        state.storageType =
          typeof payload.storage === "string" && payload.storage
            ? payload.storage
            : "file";
        state.letters = payload.letters.map(normalizeLetter);
        state.total = Number.isFinite(Number(payload.total))
          ? Math.max(0, Math.trunc(Number(payload.total)))
          : state.letters.length;
        state.hasMore = Boolean(payload.hasMore);
        state.countsByRecipient =
          payload.countsByRecipient && typeof payload.countsByRecipient === "object"
            ? payload.countsByRecipient
            : null;

        clearBanner();
        updateSyncStatusUI();
        renderWall();
        return true;
      } catch {
        if (reqId !== state.requestGeneration) {
          return false;
        }
        switchToLocalFallback();
        return false;
      } finally {
        if (reqId === state.requestGeneration) {
          state.isLoading = false;
          if (refreshBtn) {
            refreshBtn.disabled = false;
            refreshBtn.classList.remove("is-refreshing");
            refreshBtn.textContent = defaultRefreshText;
          }
        }
      }
    }

    async function handleLoadMore() {
      if (state.mode !== "remote" || !state.hasMore || state.isLoadingMore) {
        return;
      }

      state.isLoadingMore = true;
      if (loadMoreBtn) {
        loadMoreBtn.disabled = true;
        loadMoreBtn.textContent = "載入更多中…";
      }

      try {
        const url = buildLettersApiUrl("/api/letters", {
          to: state.filter,
          sort: state.sort,
          limit: state.limit,
          offset: state.letters.length
        });

        const res = await fetch(url, {
          method: "GET",
          mode: "same-origin",
          credentials: "same-origin",
          headers: buildApiHeaders(),
          cache: "no-store"
        });

        let payload = null;
        try {
          payload = await res.json();
        } catch {
          payload = null;
        }

        if (!res.ok || !payload || payload.ok !== true || !Array.isArray(payload.letters)) {
          const msg = resolveApiErrorMessage(
            res,
            payload,
            "無法載入更多短箋，請稍後再試"
          );
          showToast(msg);
          setBanner(msg, "error");
          return;
        }

        const existingIds = new Set(state.letters.map((n) => n.id));
        const incoming = payload.letters
          .map(normalizeLetter)
          .filter((n) => n.id && !existingIds.has(n.id));

        state.letters = [...state.letters, ...incoming];
        if (Number.isFinite(Number(payload.total))) {
          state.total = Math.max(state.letters.length, Math.trunc(Number(payload.total)));
        }
        state.hasMore = Boolean(payload.hasMore);
        clearBanner();
      } catch {
        const msg = "連線不穩，暫時無法載入更多短箋";
        showToast(msg);
        setBanner(msg, "error");
      } finally {
        state.isLoadingMore = false;
        renderWall();
      }
    }

    async function handleLikeClick(id, btn) {
      if (!id || state.inFlightLikes.has(id)) return;

      if (state.mode === "local") {
        if (state.localLikedIds.includes(id)) {
          state.localLikedIds = state.localLikedIds.filter((item) => item !== id);
        } else {
          state.localLikedIds = [...state.localLikedIds, id];
        }
        saveJsonArray(LOCAL_LIKED_KEY, state.localLikedIds);
        renderWall();
        return;
      }

      state.inFlightLikes.add(id);
      if (btn) btn.disabled = true;

      try {
        const res = await fetch(
          `/api/letters/${encodeURIComponent(id)}/like`,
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
          if (note.id !== id) return note;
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
        state.inFlightLikes.delete(id);
        renderWall();
      }
    }

    async function handleDeleteClick(id, btn) {
      if (!id || state.inFlightDeletes.has(id)) return;

      if (state.mode === "local") {
        state.localLetters = state.localLetters.filter((n) => String(n.id) !== id);
        state.localLikedIds = state.localLikedIds.filter((item) => item !== id);
        saveJsonArray(LOCAL_LETTERS_KEY, state.localLetters);
        saveJsonArray(LOCAL_LIKED_KEY, state.localLikedIds);
        renderWall();
        showToast("已移除該則短箋");
        return;
      }

      state.inFlightDeletes.add(id);
      if (btn) btn.disabled = true;

      try {
        const res = await fetch(`/api/letters/${encodeURIComponent(id)}`, {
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
          setBanner(msg, "error");
          return;
        }

        state.letters = state.letters.filter((n) => n.id !== id);
        state.total = Math.max(0, state.total - 1);
        clearBanner();
        showToast("已移除該則短箋");
      } catch {
        showToast("連線失敗，無法移除短箋");
      } finally {
        state.inFlightDeletes.delete(id);
        renderWall();
      }
    }

    async function handleSubmit(e) {
      e.preventDefault();
      if (state.isSubmitting || state.cooldownRemaining > 0) return;

      const to = toSelect && toSelect.value ? toSelect.value : "OT6";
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

      clearBanner();

      if (state.mode === "local") {
        const now = new Date();
        const found = recipientOptions.find((o) => o.value === to);
        const newNote = {
          id: `user-${Date.now()}`,
          to,
          toLabel:
            RECIPIENT_LABEL_MAP[to] ||
            (found ? found.label.split(" (")[0] : "致 IVE 全體"),
          author,
          date: formatDateFromTimestamp(now),
          createdAt: now.toISOString(),
          body,
          hearts: 0,
          userCreated: true,
          canDelete: true,
          isSeed: false
        };

        state.localLetters = [newNote, ...state.localLetters];
        if (!state.localLikedIds.includes(newNote.id)) {
          state.localLikedIds = [...state.localLikedIds, newNote.id];
        }
        saveJsonArray(LOCAL_LETTERS_KEY, state.localLetters);
        saveJsonArray(LOCAL_LIKED_KEY, state.localLikedIds);

        state.filter = "all";
        state.sort = "newest";
        if (filterSelect) filterSelect.value = "all";
        if (sortSelect) sortSelect.value = "newest";

        form.reset();
        updateCharCounter();
        renderWall();
        showToast("已將你的五週年短箋收錄進 ATELIER 手札");
        return;
      }

      state.isSubmitting = true;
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
          body: JSON.stringify({ to, author, body, website })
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
            const errMsg = resolveApiErrorMessage(
              res,
              payload,
              `送出過於頻繁，請於 ${retrySec} 秒後再試`
            );
            startSubmitCooldown(retrySec);
            showToast(errMsg);
            setBanner(errMsg, "error");
            return;
          }

          const errMsg = resolveApiErrorMessage(
            res,
            payload,
            "無法送出短箋，請稍後再試"
          );
          showToast(errMsg);
          setBanner(errMsg, "error");
          return;
        }

        const created = normalizeLetter(payload.letter);

        form.reset();
        updateCharCounter();

        state.filter = "all";
        state.sort = "newest";
        if (filterSelect) filterSelect.value = "all";
        if (sortSelect) sortSelect.value = "newest";

        const reloaded = await fetchLetters({ showSkeleton: false });
        if (!reloaded) {
          state.mode = "remote";
          state.letters = [
            created,
            ...state.letters.filter((item) => item.id !== created.id)
          ];
          state.total += 1;
          updateSyncStatusUI();
          renderWall();
        }

        showToast("已將你的五週年短箋收錄進 ATELIER 共享牆");
      } catch {
        const errMsg = "暫時無法連線至共享手札伺服器，請稍後再試";
        showToast(errMsg);
        setBanner(errMsg, "error");
      } finally {
        state.isSubmitting = false;
        if (submitBtn) {
          if (state.cooldownRemaining > 0) {
            submitBtn.disabled = true;
            submitBtn.textContent = `冷卻中（請稍候 ${state.cooldownRemaining} 秒）`;
          } else {
            submitBtn.disabled = false;
            submitBtn.textContent = defaultSubmitText;
          }
        }
      }
    }

    if (bodyInput) {
      bodyInput.addEventListener("input", updateCharCounter);
    }
    updateCharCounter();

    form.addEventListener("reset", () => {
      setTimeout(updateCharCounter, 0);
    });
    form.addEventListener("submit", handleSubmit);

    if (filterSelect) {
      filterSelect.addEventListener("change", () => {
        state.filter = filterSelect.value || "all";
        clearBanner();
        if (state.mode === "remote") {
          fetchLetters({ showSkeleton: true });
        } else {
          renderWall();
        }
      });
    }

    if (sortSelect) {
      sortSelect.addEventListener("change", () => {
        state.sort = sortSelect.value === "popular" ? "popular" : "newest";
        clearBanner();
        if (state.mode === "remote") {
          fetchLetters({ showSkeleton: true });
        } else {
          renderWall();
        }
      });
    }

    if (refreshBtn) {
      refreshBtn.addEventListener("click", () => {
        clearBanner();
        fetchLetters({ showSkeleton: true });
      });
    }

    if (loadMoreBtn) {
      loadMoreBtn.addEventListener("click", handleLoadMore);
    }

    grid.addEventListener("click", (e) => {
      const target = e.target;
      if (!target || typeof target.closest !== "function") return;

      const heartBtn = target.closest(".heart-btn");
      if (heartBtn && grid.contains(heartBtn)) {
        const id = heartBtn.getAttribute("data-heart-id");
        handleLikeClick(id, heartBtn);
        return;
      }

      const deleteBtn = target.closest(".delete-note-btn");
      if (deleteBtn && grid.contains(deleteBtn)) {
        const id = deleteBtn.getAttribute("data-delete-id");
        handleDeleteClick(id, deleteBtn);
      }
    });

    updateSyncStatusUI();
    fetchLetters({ showSkeleton: true });

    return {
      refresh: () => fetchLetters({ showSkeleton: true }),
      getState: () => ({
        mode: state.mode,
        storageType: state.storageType,
        filter: state.filter,
        sort: state.sort,
        total: state.total,
        hasMore: state.hasMore
      })
    };
  }

  /* --------------------------------------------------------------------------
     Auto-Boot (Browser Only) & UMD Exports
     -------------------------------------------------------------------------- */

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => {
        initLettersWall();
      });
    } else {
      initLettersWall();
    }
  }

  const exportedApi = {
    DEVICE_TOKEN_KEY,
    LOCAL_LETTERS_KEY,
    LOCAL_LIKED_KEY,
    getOrCreateDeviceToken,
    buildLettersApiUrl,
    formatSyncStatus,
    normalizeLetter,
    sortAndFilterLocalLetters,
    sanitizeAndValidateClientInput,
    initLettersWall
  };

  if (typeof window !== "undefined") {
    window.ATELIER_LETTERS = exportedApi;
    window.ATELIER_LETTERS_CLIENT = exportedApi;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exportedApi;
  }
})();
