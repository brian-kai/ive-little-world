"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { RECIPIENTS, RECIPIENT_MAP, SEED_LETTERS, LIMITS } = require("./constants");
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
    authorHash: null,
    hearts: seed.hearts,
    isSeed: true
  }));
}

function createEmptyCounts() {
  const counts = { all: 0 };
  for (const recipient of RECIPIENTS) {
    counts[recipient.id] = 0;
  }
  return counts;
}

function toPublicLetter(letter, likesMap, viewerHash) {
  const voters = likesMap[letter.id];
  const likedByMe = Boolean(
    viewerHash && Array.isArray(voters) && voters.includes(viewerHash)
  );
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
    hearts: Math.max(0, Number(letter.hearts) || 0),
    likedByMe,
    canDelete,
    isSeed: Boolean(letter.isSeed)
  };
}

function createFileStore(options = {}) {
  const filePath =
    options.filePath ||
    process.env.ATELIER_DATA_FILE ||
    (process.env.VERCEL
      ? "/tmp/atelier-ive-letters.json"
      : path.join(process.cwd(), ".data", "letters.json"));
  const getNowMs = typeof options.now === "function" ? options.now : () => Date.now();

  let storageType = options.memoryOnly ? "memory" : "file";
  let loaded = false;
  let loadPromise = null;
  let writeChain = Promise.resolve();
  let state = {
    letters: cloneSeedLetters(),
    likes: {}
  };

  const rateLimiter = createMemoryRateLimiter();

  function runSerialized(fn) {
    const next = writeChain.then(fn, fn);
    writeChain = next.catch(() => {});
    return next;
  }

  function normalizeLoadedState(parsed) {
    const rawLetters = Array.isArray(parsed && parsed.letters) ? parsed.letters : [];
    const rawLikes =
      parsed && parsed.likes && typeof parsed.likes === "object" && !Array.isArray(parsed.likes)
        ? parsed.likes
        : {};

    const lettersById = new Map();
    for (const item of rawLetters) {
      if (!item || typeof item !== "object" || typeof item.id !== "string") continue;
      lettersById.set(item.id, {
        id: item.id,
        to: item.to,
        toLabel: item.toLabel || RECIPIENT_MAP[item.to] || "致 IVE 全體",
        author: item.author,
        date: item.date,
        createdAt: item.createdAt,
        body: item.body,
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

    return {
      state: {
        letters: Array.from(lettersById.values()),
        likes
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
          state = {
            letters: cloneSeedLetters(),
            likes: {}
          };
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
              likes: {}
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

    const total = filtered.length;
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

    const sliced = filtered.slice(safeOffset, safeOffset + safeLimit);
    const letters = sliced.map((letter) =>
      toPublicLetter(letter, state.likes, viewerHash)
    );
    const hasMore = safeOffset + letters.length < total;

    return {
      total,
      hasMore,
      countsByRecipient,
      letters
    };
  }

  async function createLetter({ to, toLabel, author, body, authorHash }) {
    return runSerialized(async () => {
      await ensureLoaded();

      const nowMs = getNowMs();
      const cutoffMs = nowMs - LIMITS.duplicateWindowMs;
      const duplicate = state.letters.find(
        (item) =>
          !item.isSeed &&
          authorHash &&
          item.authorHash === authorHash &&
          item.body === body &&
          (Date.parse(item.createdAt) || 0) >= cutoffMs
      );
      if (duplicate) {
        throw createHttpError(
          409,
          "DUPLICATE_LETTER",
          "請勿短時間內重複發送相同內容的短箋"
        );
      }

      const id = `ltr_${crypto.randomBytes(8).toString("hex")}`;
      const nowDate = new Date(nowMs);
      const createdAt = nowDate.toISOString();
      const date = formatDisplayDate(nowDate);
      const resolvedToLabel = toLabel || RECIPIENT_MAP[to] || "致 IVE 全體";

      const newLetter = {
        id,
        to,
        toLabel: resolvedToLabel,
        author,
        date,
        createdAt,
        body,
        authorHash: authorHash || null,
        hearts: 1,
        isSeed: false
      };

      state.letters.unshift(newLetter);
      state.likes[id] = authorHash ? [authorHash] : [];

      await persist();

      return toPublicLetter(newLetter, state.likes, authorHash);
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

      const voters = Array.isArray(state.likes[id]) ? state.likes[id].slice() : [];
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
    checkRateLimit
  };
}

module.exports = {
  createFileStore
};
