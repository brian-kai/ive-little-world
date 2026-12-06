"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { RECIPIENT_MAP, SEED_LETTERS, LIMITS } = require("./constants");
const { createHttpError } = require("./http");
const { createMemoryRateLimiter } = require("./rate-limit");
const { formatDisplayDate } = require("./validation");

const READONLY_ERR_CODES = new Set(["EROFS", "EACCES", "EPERM"]);

function cloneSeedLetters() {
  return SEED_LETTERS.map((seed) => ({
    id: seed.id,
    to: seed.to,
    toLabel: seed.toLabel,
    author: seed.author,
    date: seed.date,
    createdAt: seed.createdAt,
    body: seed.body,
    hearts: seed.hearts,
    authorHash: null,
    isSeed: true
  }));
}

function createEmptyCounts() {
  const counts = { all: 0 };
  for (const recipientId of Object.keys(RECIPIENT_MAP)) {
    counts[recipientId] = 0;
  }
  return counts;
}

function createInMemoryStore() {
  let state = {
    letters: cloneSeedLetters(),
    likes: {},
    concerts: []
  };
  const rateLimiter = createMemoryRateLimiter();
  const getNowMs = () => Date.now();

  function normalizeLoadedState(rawState) {
    const rawLetters = Array.isArray(rawState.letters) ? rawState.letters : [];
    const rawLikes = rawState.likes && typeof rawState.likes === "object" ? rawState.likes : {};
    const rawConcerts = Array.isArray(rawState.concerts) ? rawState.concerts : [];

    const lettersById = new Map();
    for (const item of rawLetters) {
      if (!item || typeof item !== "string" && typeof item !== "object") continue;
      const id = String(item.id || `ltr_${crypto.randomBytes(6).toString("hex")}`);
      lettersById.set(id, {
        id,
        to: item.to || "all",
        toLabel: item.toLabel || RECIPIENT_MAP[item.to] || "致 IVE 全體",
        author: item.author || "DIVE",
        date: item.date || formatDisplayDate(new Date()),
        createdAt: item.createdAt || new Date().toISOString(),
        body: item.body || "",
        authorHash: item.authorHash || null,
        hearts: Math.max(0, Number(item.hearts) || 0),
        isSeed: Boolean(item.isSeed)
      });
    }

    let seedAdded = false;
    for (const seed of cloneSeedLetters()) {
      if (!lettersById.has(seed.id)) {
        lettersById.set(seed.id, seed);
        seedAdded = true;
      }
    }

    const likes = {};
    for (const [letterId, voters] of Object.entries(rawLikes)) {
      if (Array.isArray(voters)) {
        likes[letterId] = Array.from(new Set(voters.filter((v) => typeof v === "string")));
      }
    }

    const concerts = rawConcerts.map((item) => ({
      id: item.id,
      title: item.title,
      subtitle: item.subtitle || "",
      date: item.date,
      venue: item.venue,
      city: item.city || "",
      category: item.category,
      source: item.source || { type: "youtube", src: item.youtubeId || "" },
      duration: item.duration || "",
      description: item.description || "",
      setlist: Array.isArray(item.setlist) ? item.setlist : [],
      tags: Array.isArray(item.tags) ? item.tags : [],
      ownerHash: item.ownerHash || "",
      createdAt: item.createdAt || new Date().toISOString()
    }));

    return {
      state: {
        letters: Array.from(lettersById.values()),
        likes,
        concerts
      },
      needsPersist: seedAdded
    };
  }

  return {
    get storageType() {
      return "memory";
    },
    async health() {
      return { storage: "memory" };
    },
    async listLetters({
      to = "all",
      sort = "newest",
      limit = LIMITS.defaultLimit,
      offset = 0,
      viewerHash = null
    } = {}) {
      const countsByRecipient = createEmptyCounts();
      countsByRecipient.all = state.letters.length;
      for (const letter of state.letters) {
        if (Object.prototype.hasOwnProperty.call(countsByRecipient, letter.to)) {
          countsByRecipient[letter.to] += 1;
        }
      }

      const safeTo =
        to && to !== "all" && Object.prototype.hasOwnProperty.call(RECIPIENT_MAP, to)
          ? to
          : "all";
      const filtered =
        safeTo === "all"
          ? state.letters.slice()
          : state.letters.filter((item) => item.to === safeTo);

      filtered.sort((a, b) => {
        const timeA = Date.parse(a.createdAt) || 0;
        const timeB = Date.parse(b.createdAt) || 0;
        if (sort === "popular") {
          const heartDiff = (Number(b.hearts) || 0) - (Number(a.hearts) || 0);
          if (heartDiff !== 0) return heartDiff;
          if (timeB !== timeA) return timeB - timeA;
          return String(b.id).localeCompare(String(a.id));
        }
        if (timeB !== timeA) return timeB - timeA;
        const heartDiff = (Number(b.hearts) || 0) - (Number(a.hearts) || 0);
        if (heartDiff !== 0) return heartDiff;
        return String(b.id).localeCompare(String(a.id));
      });

      const safeOffset = Math.max(
        0,
        Number.isFinite(Number(offset)) ? Math.trunc(Number(offset)) : 0
      );
      const safeLimit = Math.min(
        LIMITS.maxLimit,
        Math.max(
          1,
          Number.isFinite(Number(limit)) ? Math.trunc(Number(limit)) : LIMITS.defaultLimit
        )
      );

      const paginated = filtered.slice(safeOffset, safeOffset + safeLimit);
      const total = filtered.length;

      const letters = paginated.map((letter) => {
        const voters = state.likes[letter.id] || [];
        const likedByMe = Boolean(viewerHash && voters.includes(viewerHash));
        const canDelete = Boolean(
          !letter.isSeed &&
            viewerHash &&
            letter.authorHash &&
            letter.authorHash === viewerHash
        );
        return {
          id: letter.id,
          to: letter.to,
          toLabel: letter.toLabel,
          author: letter.author,
          date: letter.date,
          createdAt: letter.createdAt,
          body: letter.body,
          hearts: letter.hearts,
          likedByMe,
          canDelete,
          isSeed: letter.isSeed
        };
      });

      return {
        total,
        hasMore: safeOffset + letters.length < total,
        countsByRecipient,
        letters
      };
    },
    async createLetter({ to, toLabel, author, body, authorHash }) {
      const nowMs = getNowMs();
      const cutoff = nowMs - LIMITS.duplicateWindowMs;
      if (authorHash) {
        const recentDup = state.letters.find(
          (item) =>
            !item.isSeed &&
            item.authorHash === authorHash &&
            item.body === body &&
            (Date.parse(item.createdAt) || 0) >= cutoff
        );
        if (recentDup) {
          throw createHttpError(
            409,
            "DUPLICATE_LETTER",
            "請勿短時間內重複發送相同內容的短箋"
          );
        }
      }

      const id = `ltr_${crypto.randomBytes(8).toString("hex")}`;
      const nowDate = new Date(nowMs);
      const createdAt = nowDate.toISOString();
      const date = formatDisplayDate(nowDate);
      const resolvedToLabel = toLabel || RECIPIENT_MAP[to] || "致 IVE 全體";

      const letter = {
        id,
        to,
        toLabel: resolvedToLabel,
        author,
        date,
        createdAt,
        body,
        hearts: 1,
        authorHash: authorHash || null,
        isSeed: false
      };

      state.letters.unshift(letter);
      if (authorHash) {
        state.likes[id] = [authorHash];
      }

      return {
        id,
        to,
        toLabel: resolvedToLabel,
        author,
        date,
        createdAt,
        body,
        hearts: 1,
        likedByMe: Boolean(authorHash),
        canDelete: Boolean(authorHash),
        isSeed: false
      };
    },
    async toggleLike({ id, voterHash }) {
      if (!voterHash) {
        throw createHttpError(
          400,
          "INVALID_TOKEN",
          "缺少或無效的裝置識別碼，請重新整理頁面"
        );
      }
      const letter = state.letters.find((item) => item.id === id);
      if (!letter) {
        throw createHttpError(404, "LETTER_NOT_FOUND", "找不到指定的短箋");
      }

      const voters = state.likes[id] || [];
      const idx = voters.indexOf(voterHash);
      let liked;
      if (idx !== -1) {
        voters.splice(idx, 1);
        letter.hearts = Math.max(0, letter.hearts - 1);
        liked = false;
      } else {
        voters.push(voterHash);
        letter.hearts += 1;
        liked = true;
      }
      state.likes[id] = voters;

      return {
        id,
        liked,
        hearts: letter.hearts
      };
    },
    async deleteLetter({ id, authorHash }) {
      const index = state.letters.findIndex((item) => item.id === id);
      if (index === -1) {
        throw createHttpError(404, "LETTER_NOT_FOUND", "找不到指定的短箋");
      }
      const letter = state.letters[index];
      if (letter.isSeed) {
        throw createHttpError(403, "SEED_PROTECTED", "精選紀念短箋無法移除");
      }
      if (!authorHash || letter.authorHash !== authorHash) {
        throw createHttpError(403, "FORBIDDEN", "僅原發表裝置可移除這則短箋");
      }
      state.letters.splice(index, 1);
      delete state.likes[id];
      return { deletedId: id };
    },
    async listConcerts({ viewerHash = null } = {}) {
      const sorted = state.concerts.slice().sort((a, b) => {
        const timeA = Date.parse(a.createdAt) || 0;
        const timeB = Date.parse(b.createdAt) || 0;
        if (timeB !== timeA) return timeB - timeA;
        return String(b.id).localeCompare(String(a.id));
      });
      const concerts = sorted.map((item) => {
        const canDelete = Boolean(
          viewerHash && item.ownerHash && item.ownerHash === viewerHash
        );
        const youtubeId = item.source?.src || "";
        return {
          id: item.id,
          title: item.title,
          subtitle: item.subtitle || "",
          date: item.date,
          venue: item.venue,
          city: item.city || "",
          category: item.category,
          source: {
            type: "youtube",
            src: youtubeId,
            poster: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
          },
          duration: item.duration || "",
          description: item.description || "",
          setlist: item.setlist || [],
          tags: item.tags || [],
          origin: "cloud",
          canDelete,
          createdAt: item.createdAt
        };
      });
      return {
        total: concerts.length,
        concerts
      };
    },
    async createConcert({ title, subtitle, date, venue, city, category, youtubeId, duration, description, setlist, tags, ownerHash }) {
      const id = `c_${crypto.randomBytes(8).toString("hex")}`;
      const createdAt = new Date().toISOString();
      const concert = {
        id,
        title,
        subtitle: subtitle || "",
        date,
        venue,
        city: city || "",
        category,
        source: {
          type: "youtube",
          src: youtubeId
        },
        duration: duration || "",
        description: description || "",
        setlist: Array.isArray(setlist) ? setlist : [],
        tags: Array.isArray(tags) ? tags : [],
        ownerHash: ownerHash || "",
        createdAt
      };
      state.concerts.unshift(concert);
      return {
        id,
        title,
        subtitle: subtitle || "",
        date,
        venue,
        city: city || "",
        category,
        source: {
          type: "youtube",
          src: youtubeId,
          poster: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
        },
        duration: duration || "",
        description: description || "",
        setlist: concert.setlist,
        tags: concert.tags,
        origin: "cloud",
        canDelete: Boolean(ownerHash),
        createdAt
      };
    },
    async deleteConcert({ id, ownerHash }) {
      const index = state.concerts.findIndex((item) => item.id === id);
      if (index === -1) {
        return { ok: false, reason: "NOT_FOUND" };
      }
      const concert = state.concerts[index];
      if (!ownerHash || concert.ownerHash !== ownerHash) {
        return { ok: false, reason: "FORBIDDEN" };
      }
      state.concerts.splice(index, 1);
      return { ok: true, id };
    },
    async checkRateLimit({ key, limit, windowSec }) {
      return rateLimiter.check({
        key,
        limit,
        windowSec,
        nowMs: getNowMs()
      });
    }
  };
}

function createFileStore(options = {}) {
  const filePath =
    options.filePath ||
    process.env.ATELIER_DATA_FILE ||
    path.resolve(process.cwd(), ".data", "atelier.json");

  let storageType = options.memoryOnly ? "memory" : "file";
  let state = {
    letters: cloneSeedLetters(),
    likes: {},
    concerts: []
  };
  let loaded = false;
  let loadPromise = null;
  let queue = Promise.resolve();

  const rateLimiter = createMemoryRateLimiter();
  const getNowMs = typeof options.now === "function" ? options.now : () => Date.now();

  function runSerialized(fn) {
    const next = queue.then(fn, fn);
    queue = next.catch(() => {});
    return next;
  }

  function normalizeLoadedState(rawState) {
    const rawLetters = Array.isArray(rawState.letters) ? rawState.letters : [];
    const rawLikes = rawState.likes && typeof rawState.likes === "object" ? rawState.likes : {};
    const rawConcerts = Array.isArray(rawState.concerts) ? rawState.concerts : [];

    const lettersById = new Map();
    for (const item of rawLetters) {
      if (!item || typeof item !== "string" && typeof item !== "object") continue;
      const id = String(item.id || `ltr_${crypto.randomBytes(6).toString("hex")}`);
      lettersById.set(id, {
        id,
        to: item.to || "all",
        toLabel: item.toLabel || RECIPIENT_MAP[item.to] || "致 IVE 全體",
        author: item.author || "DIVE",
        date: item.date || formatDisplayDate(new Date()),
        createdAt: item.createdAt || new Date().toISOString(),
        body: item.body || "",
        authorHash: item.authorHash || null,
        hearts: Math.max(0, Number(item.hearts) || 0),
        isSeed: Boolean(item.isSeed)
      });
    }

    let seedAdded = false;
    for (const seed of cloneSeedLetters()) {
      if (!lettersById.has(seed.id)) {
        lettersById.set(seed.id, seed);
        seedAdded = true;
      }
    }

    const likes = {};
    for (const [letterId, voters] of Object.entries(rawLikes)) {
      if (Array.isArray(voters)) {
        likes[letterId] = Array.from(new Set(voters.filter((v) => typeof v === "string")));
      }
    }

    const concerts = rawConcerts.map((item) => ({
      id: item.id,
      title: item.title,
      subtitle: item.subtitle || "",
      date: item.date,
      venue: item.venue,
      city: item.city || "",
      category: item.category,
      source: item.source || { type: "youtube", src: item.youtubeId || "" },
      duration: item.duration || "",
      description: item.description || "",
      setlist: Array.isArray(item.setlist) ? item.setlist : [],
      tags: Array.isArray(item.tags) ? item.tags : [],
      ownerHash: item.ownerHash || "",
      createdAt: item.createdAt || new Date().toISOString()
    }));

    return {
      state: {
        letters: Array.from(lettersById.values()),
        likes,
        concerts
      },
      needsPersist: seedAdded
    };
  }

  async function persist() {
    if (storageType === "memory") return;

    const dir = path.dirname(filePath);
    const tmpPath = path.join(
      dir,
      `.${path.basename(filePath)}.${process.pid}.${Date.now()}.${crypto
        .randomBytes(4)
        .toString("hex")}.tmp`
    );

    try {
      await fs.promises.mkdir(dir, { recursive: true });
      const payload = JSON.stringify(state, null, 2);
      await fs.promises.writeFile(tmpPath, payload, "utf8");
      await fs.promises.rename(tmpPath, filePath);
    } catch (err) {
      try {
        await fs.promises.unlink(tmpPath);
      } catch {
        // ignore cleanup errors
      }
      if (err && READONLY_ERR_CODES.has(err.code)) {
        storageType = "memory";
        return;
      }
      throw err;
    }
  }

  async function ensureLoaded() {
    if (loaded) return;
    if (!loadPromise) {
      loadPromise = (async () => {
        if (storageType === "memory") {
          loaded = true;
          return;
        }

        try {
          const raw = await fs.promises.readFile(filePath, "utf8");
          const parsed = JSON.parse(raw);
          const normalized = normalizeLoadedState(parsed);
          state = normalized.state;
          if (normalized.needsPersist) {
            await persist();
          }
          loaded = true;
        } catch (err) {
          if (err && err.code === "ENOENT") {
            state = {
              letters: cloneSeedLetters(),
              likes: {},
              concerts: []
            };
            await persist();
            loaded = true;
            return;
          }
          throw err;
        }
      })().catch((err) => {
        loadPromise = null;
        throw err;
      });
    }
    await loadPromise;
  }

  async function health() {
    await ensureLoaded();
    return { storage: storageType };
  }

  async function listLetters({
    to = "all",
    sort = "newest",
    limit = LIMITS.defaultLimit,
    offset = 0,
    viewerHash = null
  } = {}) {
    return runSerialized(async () => {
      await ensureLoaded();

      const countsByRecipient = createEmptyCounts();
      countsByRecipient.all = state.letters.length;
      for (const letter of state.letters) {
        if (Object.prototype.hasOwnProperty.call(countsByRecipient, letter.to)) {
          countsByRecipient[letter.to] += 1;
        }
      }

      const safeTo =
        to && to !== "all" && Object.prototype.hasOwnProperty.call(RECIPIENT_MAP, to)
          ? to
          : "all";
      const filtered =
        safeTo === "all"
          ? state.letters.slice()
          : state.letters.filter((item) => item.to === safeTo);

      filtered.sort((a, b) => {
        const timeA = Date.parse(a.createdAt) || 0;
        const timeB = Date.parse(b.createdAt) || 0;
        if (sort === "popular") {
          const heartDiff = (Number(b.hearts) || 0) - (Number(a.hearts) || 0);
          if (heartDiff !== 0) return heartDiff;
          if (timeB !== timeA) return timeB - timeA;
          return String(b.id).localeCompare(String(a.id));
        }
        if (timeB !== timeA) return timeB - timeA;
        const heartDiff = (Number(b.hearts) || 0) - (Number(a.hearts) || 0);
        if (heartDiff !== 0) return heartDiff;
        return String(b.id).localeCompare(String(a.id));
      });

      const safeOffset = Math.max(
        0,
        Number.isFinite(Number(offset)) ? Math.trunc(Number(offset)) : 0
      );
      const safeLimit = Math.min(
        LIMITS.maxLimit,
        Math.max(
          1,
          Number.isFinite(Number(limit)) ? Math.trunc(Number(limit)) : LIMITS.defaultLimit
        )
      );

      const paginated = filtered.slice(safeOffset, safeOffset + safeLimit);
      const total = filtered.length;

      const letters = paginated.map((letter) => {
        const voters = state.likes[letter.id] || [];
        const likedByMe = Boolean(viewerHash && voters.includes(viewerHash));
        const canDelete = Boolean(
          !letter.isSeed &&
            viewerHash &&
            letter.authorHash &&
            letter.authorHash === viewerHash
        );
        return {
          id: letter.id,
          to: letter.to,
          toLabel: letter.toLabel,
          author: letter.author,
          date: letter.date,
          createdAt: letter.createdAt,
          body: letter.body,
          hearts: letter.hearts,
          likedByMe,
          canDelete,
          isSeed: letter.isSeed
        };
      });

      return {
        total,
        hasMore: safeOffset + letters.length < total,
        countsByRecipient,
        letters
      };
    });
  }

  async function createLetter({ to, toLabel, author, body, authorHash }) {
    return runSerialized(async () => {
      await ensureLoaded();

      const nowMs = getNowMs();
      const cutoff = nowMs - LIMITS.duplicateWindowMs;
      if (authorHash) {
        const recentDup = state.letters.find(
          (item) =>
            !item.isSeed &&
            item.authorHash === authorHash &&
            item.body === body &&
            (Date.parse(item.createdAt) || 0) >= cutoff
        );
        if (recentDup) {
          throw createHttpError(
            409,
            "DUPLICATE_LETTER",
            "請勿短時間內重複發送相同內容的短箋"
          );
        }
      }

      const id = `ltr_${crypto.randomBytes(8).toString("hex")}`;
      const nowDate = new Date(nowMs);
      const createdAt = nowDate.toISOString();
      const date = formatDisplayDate(nowDate);
      const resolvedToLabel = toLabel || RECIPIENT_MAP[to] || "致 IVE 全體";

      const letter = {
        id,
        to,
        toLabel: resolvedToLabel,
        author,
        date,
        createdAt,
        body,
        hearts: 1,
        authorHash: authorHash || null,
        isSeed: false
      };

      state.letters.unshift(letter);
      if (authorHash) {
        state.likes[id] = [authorHash];
      }
      await persist();

      return {
        id,
        to,
        toLabel: resolvedToLabel,
        author,
        date,
        createdAt,
        body,
        hearts: 1,
        likedByMe: Boolean(authorHash),
        canDelete: Boolean(authorHash),
        isSeed: false
      };
    });
  }

  async function toggleLike({ id, voterHash }) {
    return runSerialized(async () => {
      await ensureLoaded();

      if (!voterHash) {
        throw createHttpError(
          400,
          "INVALID_TOKEN",
          "缺少或無效的裝置識別碼，請重新整理頁面"
        );
      }

      const letter = state.letters.find((item) => item.id === id);
      if (!letter) {
        throw createHttpError(404, "LETTER_NOT_FOUND", "找不到指定的短箋");
      }

      const voters = state.likes[id] || [];
      const existingIndex = voters.indexOf(voterHash);
      let liked;

      if (existingIndex !== -1) {
        voters.splice(existingIndex, 1);
        letter.hearts = Math.max(0, (Number(letter.hearts) || 0) - 1);
        liked = false;
      } else {
        voters.push(voterHash);
        letter.hearts = Math.max(0, (Number(letter.hearts) || 0) + 1);
        liked = true;
      }

      state.likes[id] = voters;
      await persist();

      return {
        id: letter.id,
        liked,
        hearts: letter.hearts
      };
    });
  }

  async function deleteLetter({ id, authorHash }) {
    return runSerialized(async () => {
      await ensureLoaded();

      const index = state.letters.findIndex((item) => item.id === id);
      if (index === -1) {
        throw createHttpError(404, "LETTER_NOT_FOUND", "找不到指定的短箋");
      }

      const letter = state.letters[index];
      if (letter.isSeed) {
        throw createHttpError(403, "SEED_PROTECTED", "精選紀念短箋無法移除");
      }

      if (!authorHash || letter.authorHash !== authorHash) {
        throw createHttpError(403, "FORBIDDEN", "僅原發表裝置可移除這則短箋");
      }

      state.letters.splice(index, 1);
      delete state.likes[id];
      await persist();

      return { deletedId: id };
    });
  }

  async function listConcerts({ viewerHash = null } = {}) {
    return runSerialized(async () => {
      await ensureLoaded();
      const sorted = state.concerts.slice().sort((a, b) => {
        const timeA = Date.parse(a.createdAt) || 0;
        const timeB = Date.parse(b.createdAt) || 0;
        if (timeB !== timeA) return timeB - timeA;
        return String(b.id).localeCompare(String(a.id));
      });
      const concerts = sorted.map((item) => {
        const canDelete = Boolean(
          viewerHash && item.ownerHash && item.ownerHash === viewerHash
        );
        const youtubeId = item.source?.src || "";
        return {
          id: item.id,
          title: item.title,
          subtitle: item.subtitle || "",
          date: item.date,
          venue: item.venue,
          city: item.city || "",
          category: item.category,
          source: {
            type: "youtube",
            src: youtubeId,
            poster: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
          },
          duration: item.duration || "",
          description: item.description || "",
          setlist: item.setlist || [],
          tags: item.tags || [],
          origin: "cloud",
          canDelete,
          createdAt: item.createdAt
        };
      });
      return {
        total: concerts.length,
        concerts
      };
    });
  }

  async function createConcert({ title, subtitle, date, venue, city, category, youtubeId, duration, description, setlist, tags, ownerHash }) {
    return runSerialized(async () => {
      await ensureLoaded();
      const id = `c_${crypto.randomBytes(8).toString("hex")}`;
      const createdAt = new Date().toISOString();
      const concert = {
        id,
        title,
        subtitle: subtitle || "",
        date,
        venue,
        city: city || "",
        category,
        source: {
          type: "youtube",
          src: youtubeId
        },
        duration: duration || "",
        description: description || "",
        setlist: Array.isArray(setlist) ? setlist : [],
        tags: Array.isArray(tags) ? tags : [],
        ownerHash: ownerHash || "",
        createdAt
      };
      state.concerts.unshift(concert);
      await persist();

      return {
        id,
        title,
        subtitle: subtitle || "",
        date,
        venue,
        city: city || "",
        category,
        source: {
          type: "youtube",
          src: youtubeId,
          poster: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
        },
        duration: duration || "",
        description: description || "",
        setlist: concert.setlist,
        tags: concert.tags,
        origin: "cloud",
        canDelete: Boolean(ownerHash),
        createdAt
      };
    });
  }

  async function deleteConcert({ id, ownerHash }) {
    return runSerialized(async () => {
      await ensureLoaded();
      const index = state.concerts.findIndex((item) => item.id === id);
      if (index === -1) {
        return { ok: false, reason: "NOT_FOUND" };
      }
      const concert = state.concerts[index];
      if (!ownerHash || concert.ownerHash !== ownerHash) {
        return { ok: false, reason: "FORBIDDEN" };
      }
      state.concerts.splice(index, 1);
      await persist();
      return { ok: true, id };
    });
  }

  async function checkRateLimit({ key, limit, windowSec }) {
    return rateLimiter.check({
      key,
      limit,
      windowSec,
      nowMs: getNowMs()
    });
  }

  return {
    get storageType() {
      return storageType;
    },
    filePath,
    health,
    listLetters,
    createLetter,
    toggleLike,
    deleteLetter,
    listConcerts,
    createConcert,
    deleteConcert,
    checkRateLimit
  };
}

module.exports = {
  createFileStore
};
