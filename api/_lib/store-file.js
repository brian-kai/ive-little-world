"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const {
  RECIPIENT_MAP,
  SEED_LETTERS,
  LIMITS,
  hasRecipient,
  createEmptyCounts,
  formatLetterView,
  formatConcertView
} = require("./constants");
const { createHttpError } = require("./http");
const { createMemoryRateLimiter } = require("./rate-limit");
const { formatDisplayDate } = require("./validation");

const READONLY_ERR_CODES = new Set(["EROFS", "EACCES", "EPERM"]);
const SEED_TIME_MS = SEED_LETTERS.map((s) => Date.parse(s.createdAt) || 0);
let hexPool = crypto.randomBytes(8192).toString("hex");
let hexOff = 0;

function fastRandomHex(byteCount = 8) {
  const len = byteCount * 2;
  if (hexOff + len > hexPool.length) {
    hexPool = crypto.randomBytes(8192).toString("hex");
    hexOff = 0;
  }
  const out = hexPool.slice(hexOff, hexOff + len);
  hexOff += len;
  return out;
}

function cloneSeedLetters() {
  const out = new Array(SEED_LETTERS.length);
  for (let i = 0; i < SEED_LETTERS.length; i += 1) {
    const s = SEED_LETTERS[i];
    out[i] = {
      id: s.id,
      to: s.to,
      toLabel: s.toLabel,
      author: s.author,
      date: s.date,
      createdAt: s.createdAt,
      body: s.body,
      hearts: s.hearts,
      authorHash: null,
      isSeed: true
    };
  }
  return out;
}

function hasVoter(entry, voterHash) {
  if (!entry || !voterHash) return false;
  return typeof entry === "string" ? entry === voterHash : entry.has(voterHash);
}

function createFileStore(options = {}) {
  const filePath = options.filePath || process.env.ATELIER_DATA_FILE || path.resolve(process.cwd(), ".data", "atelier.json");
  let storageType = options.memoryOnly ? "memory" : "file";
  let state = { letters: cloneSeedLetters(), likes: {}, concerts: [] };
  let loaded = storageType === "memory";
  let loadPromise = null;
  let dirEnsured = false;
  let queue = Promise.resolve();

  let entryById = new Map();
  let countsByRecipient = createEmptyCounts();
  let dupIndex = new Map();
  let sortedCache = null;
  let lastIsoMs = -1;
  let lastIsoStr = "";
  let lastDateStr = "";

  let rateLimiter = null;
  const getNowMs = typeof options.now === "function" ? options.now : () => Date.now();

  const toIsoCached = (ms) => {
    if (ms !== lastIsoMs) {
      lastIsoMs = ms;
      lastIsoStr = new Date(ms).toISOString();
      lastDateStr = formatDisplayDate(ms);
    }
    return lastIsoStr;
  };

  function rebuildIndices(isInitialSeed = false) {
    entryById = new Map();
    countsByRecipient = createEmptyCounts();
    dupIndex = new Map();
    sortedCache = null;

    for (let i = 0; i < state.letters.length; i += 1) {
      const letter = state.letters[i];
      const ms = isInitialSeed && i < SEED_TIME_MS.length ? SEED_TIME_MS[i] : (Date.parse(letter.createdAt) || 0);
      entryById.set(letter.id, { letter, ms, likes: null });
      countsByRecipient.all += 1;
      if (hasRecipient(letter.to)) countsByRecipient[letter.to] += 1;
      if (!letter.isSeed && letter.authorHash) {
        let byBody = dupIndex.get(letter.authorHash);
        if (!byBody) { byBody = new Map(); dupIndex.set(letter.authorHash, byBody); }
        const prev = byBody.get(letter.body);
        if (prev === undefined || ms > prev) byBody.set(letter.body, ms);
      }
    }
    for (const [lid, voters] of Object.entries(state.likes)) {
      const ent = entryById.get(lid);
      if (ent && Array.isArray(voters) && voters.length > 0) {
        ent.likes = voters.length === 1 ? voters[0] : new Set(voters);
      }
    }
  }
  rebuildIndices(true);

  function runOp(fn, needsPersist = false) {
    if (storageType === "memory" && loaded) {
      try {
        return Promise.resolve(fn());
      } catch (err) {
        return Promise.reject(err);
      }
    }
    const next = queue.then(async () => {
      await ensureLoaded();
      const res = fn();
      if (needsPersist) await persist();
      return res;
    }, async () => {
      await ensureLoaded();
      const res = fn();
      if (needsPersist) await persist();
      return res;
    });
    queue = next.catch(() => {});
    return next;
  }

  function normalizeLoadedState(rawState) {
    const rawLetters = Array.isArray(rawState?.letters) ? rawState.letters : [];
    const rawLikes = rawState?.likes && typeof rawState.likes === "object" ? rawState.likes : {};
    const rawConcerts = Array.isArray(rawState?.concerts) ? rawState.concerts : [];
    const now = getNowMs();
    const byId = new Map();

    for (const item of rawLetters) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const id = String(item.id || `ltr_${fastRandomHex(6)}`);
      const safeTo = hasRecipient(item.to) ? item.to : "OT6";
      byId.set(id, {
        id,
        to: safeTo,
        toLabel: item.toLabel || RECIPIENT_MAP[safeTo] || "致 IVE 全體",
        author: item.author || "DIVE",
        date: item.date || formatDisplayDate(now),
        createdAt: item.createdAt || toIsoCached(now),
        body: item.body || "",
        authorHash: item.authorHash || null,
        hearts: Math.max(0, Number(item.hearts) || 0),
        isSeed: Boolean(item.isSeed)
      });
    }

    let seedAdded = false;
    for (const seed of cloneSeedLetters()) {
      if (!byId.has(seed.id)) { byId.set(seed.id, seed); seedAdded = true; }
    }

    const likes = {};
    for (const [lid, voters] of Object.entries(rawLikes)) {
      if (Array.isArray(voters)) likes[lid] = Array.from(new Set(voters.filter((v) => typeof v === "string")));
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
      createdAt: item.createdAt || toIsoCached(now)
    }));

    return { state: { letters: Array.from(byId.values()), likes, concerts }, needsPersist: seedAdded };
  }

  async function persist() {
    if (storageType === "memory") return;
    const likesOut = {};
    for (const [lid, ent] of entryById.entries()) {
      if (ent.likes) likesOut[lid] = typeof ent.likes === "string" ? [ent.likes] : Array.from(ent.likes);
    }
    state.likes = likesOut;

    const dir = path.dirname(filePath);
    const tmpPath = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${fastRandomHex(4)}.tmp`);
    try {
      if (!dirEnsured) {
        await fs.promises.mkdir(dir, { recursive: true });
        dirEnsured = true;
      }
      await fs.promises.writeFile(tmpPath, JSON.stringify(state), "utf8");
      await fs.promises.rename(tmpPath, filePath);
    } catch (err) {
      fs.promises.unlink(tmpPath).catch(() => {});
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
        if (storageType === "memory") { loaded = true; return; }
        try {
          const normalized = normalizeLoadedState(JSON.parse(await fs.promises.readFile(filePath, "utf8")));
          state = normalized.state;
          rebuildIndices();
          if (normalized.needsPersist) await persist();
          loaded = true;
        } catch (err) {
          if (err && err.code === "ENOENT") {
            state = { letters: cloneSeedLetters(), likes: {}, concerts: [] };
            rebuildIndices(true);
            await persist();
            loaded = true;
            return;
          }
          throw err;
        }
      })().catch((err) => { loadPromise = null; throw err; });
    }
    await loadPromise;
  }

  function getSortedView(safeTo, activeSort) {
    if (!sortedCache) sortedCache = new Map();
    const cacheKey = `${safeTo}:${activeSort}`;
    let cached = sortedCache.get(cacheKey);
    if (cached) return cached;

    const entries = [];
    for (const ent of entryById.values()) {
      if (safeTo === "all" || ent.letter.to === safeTo) entries.push(ent);
    }
    entries.sort((ea, eb) => {
      const a = ea.letter;
      const b = eb.letter;
      if (activeSort === "popular") {
        const hd = b.hearts - a.hearts;
        if (hd !== 0) return hd;
        if (eb.ms !== ea.ms) return eb.ms - ea.ms;
        return String(b.id).localeCompare(String(a.id));
      }
      if (eb.ms !== ea.ms) return eb.ms - ea.ms;
      const hd = b.hearts - a.hearts;
      if (hd !== 0) return hd;
      return String(b.id).localeCompare(String(a.id));
    });

    sortedCache.set(cacheKey, entries);
    return entries;
  }

  function createLetterSync(args) {
    const { to, toLabel, author, body, authorHash } = args;
    const nowMs = getNowMs();
    if (authorHash) {
      let byBody = dupIndex.get(authorHash);
      if (!byBody) { byBody = new Map(); dupIndex.set(authorHash, byBody); }
      const lastMs = byBody.get(body);
      if (lastMs !== undefined && lastMs >= nowMs - LIMITS.duplicateWindowMs) {
        throw createHttpError(409, "DUPLICATE_LETTER", "請勿短時間內重複發送相同內容的短箋");
      }
      byBody.set(body, nowMs);
    }

    const id = `ltr_${fastRandomHex(8)}`;
    const createdAt = toIsoCached(nowMs);
    const date = lastDateStr;
    const mappedLabel = RECIPIENT_MAP[to];
    const validRecipient = typeof mappedLabel === "string";
    const resolvedToLabel = toLabel || (validRecipient ? mappedLabel : "致 IVE 全體");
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
    state.letters.push(letter);
    entryById.set(id, { letter, ms: nowMs, likes: authorHash || null });
    countsByRecipient.all += 1;
    if (validRecipient) countsByRecipient[to] += 1;
    if (sortedCache && sortedCache.size > 0) sortedCache.clear();
    const owns = Boolean(authorHash);
    return { id, to, toLabel: resolvedToLabel, author, date, createdAt, body, hearts: 1, likedByMe: owns, canDelete: owns, isSeed: false };
  }

  return {
    get storageType() { return storageType; },
    filePath,
    async health() { await ensureLoaded(); return { storage: storageType }; },
    listLetters({ to = "all", sort = "newest", limit = LIMITS.defaultLimit, offset = 0, viewerHash = null } = {}) {
      return runOp(() => {
        const safeTo = to && to !== "all" && hasRecipient(to) ? to : "all";
        const entries = getSortedView(safeTo, sort === "popular" ? "popular" : "newest");
        const safeOffset = Math.max(0, Number.isFinite(Number(offset)) ? Math.trunc(Number(offset)) : 0);
        const safeLimit = Math.min(LIMITS.maxLimit, Math.max(1, Number.isFinite(Number(limit)) ? Math.trunc(Number(limit)) : LIMITS.defaultLimit));
        const total = entries.length;
        const end = Math.min(total, safeOffset + safeLimit);
        const letters = new Array(Math.max(0, end - safeOffset));
        for (let i = safeOffset, k = 0; i < end; i += 1, k += 1) {
          const ent = entries[i];
          letters[k] = formatLetterView(ent.letter, hasVoter(ent.likes, viewerHash), viewerHash);
        }
        return { total, hasMore: safeOffset + letters.length < total, countsByRecipient: { ...countsByRecipient }, letters };
      });
    },
    createLetter(args) {
      if (storageType === "memory" && loaded) {
        try { return Promise.resolve(createLetterSync(args)); } catch (err) { return Promise.reject(err); }
      }
      return runOp(() => createLetterSync(args), true);
    },
    toggleLike({ id, voterHash }) {
      return runOp(() => {
        if (!voterHash) throw createHttpError(400, "INVALID_TOKEN", "缺少或無效的裝置識別碼，請重新整理頁面");
        const ent = entryById.get(id);
        if (!ent) throw createHttpError(404, "LETTER_NOT_FOUND", "找不到指定的短箋");

        let liked;
        const entry = ent.likes;
        if (!entry) {
          ent.likes = voterHash;
          ent.letter.hearts += 1;
          liked = true;
        } else if (typeof entry === "string") {
          if (entry === voterHash) {
            ent.likes = null;
            ent.letter.hearts = Math.max(0, ent.letter.hearts - 1);
            liked = false;
          } else {
            ent.likes = new Set([entry, voterHash]);
            ent.letter.hearts += 1;
            liked = true;
          }
        } else if (entry.has(voterHash)) {
          entry.delete(voterHash);
          if (entry.size === 0) ent.likes = null;
          ent.letter.hearts = Math.max(0, ent.letter.hearts - 1);
          liked = false;
        } else {
          entry.add(voterHash);
          ent.letter.hearts += 1;
          liked = true;
        }
        if (sortedCache && sortedCache.size > 0) sortedCache.clear();
        return { id: ent.letter.id, liked, hearts: ent.letter.hearts };
      }, true);
    },
    deleteLetter({ id, authorHash }) {
      return runOp(() => {
        const ent = entryById.get(id);
        if (!ent) throw createHttpError(404, "LETTER_NOT_FOUND", "找不到指定的短箋");
        const letter = ent.letter;
        if (letter.isSeed) throw createHttpError(403, "SEED_PROTECTED", "精選紀念短箋無法移除");
        if (!authorHash || letter.authorHash !== authorHash) {
          throw createHttpError(403, "FORBIDDEN", "僅原發表裝置可移除這則短箋");
        }

        const idx = state.letters.indexOf(letter);
        if (idx !== -1) state.letters.splice(idx, 1);
        entryById.delete(id);
        delete state.likes[id];
        countsByRecipient.all = Math.max(0, countsByRecipient.all - 1);
        if (hasRecipient(letter.to)) countsByRecipient[letter.to] = Math.max(0, countsByRecipient[letter.to] - 1);

        if (letter.authorHash) {
          const byBody = dupIndex.get(letter.authorHash);
          if (byBody) {
            let maxMs = -Infinity;
            for (const item of state.letters) {
              if (!item.isSeed && item.authorHash === letter.authorHash && item.body === letter.body) {
                const ms = entryById.get(item.id)?.ms || 0;
                if (ms > maxMs) maxMs = ms;
              }
            }
            if (maxMs === -Infinity) {
              byBody.delete(letter.body);
              if (byBody.size === 0) dupIndex.delete(letter.authorHash);
            } else {
              byBody.set(letter.body, maxMs);
            }
          }
        }
        if (sortedCache && sortedCache.size > 0) sortedCache.clear();
        return { deletedId: id };
      }, true);
    },
    listConcerts({ viewerHash = null } = {}) {
      return runOp(() => {
        const concerts = state.concerts
          .slice()
          .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0) || String(b.id).localeCompare(String(a.id)))
          .map((c) => formatConcertView(c, Boolean(viewerHash && c.ownerHash && c.ownerHash === viewerHash)));
        return { total: concerts.length, concerts };
      });
    },
    createConcert({ title, subtitle, date, venue, city, category, youtubeId, duration, description, setlist, tags, ownerHash }) {
      return runOp(() => {
        const concert = {
          id: `c_${fastRandomHex(8)}`,
          title,
          subtitle: subtitle || "",
          date,
          venue,
          city: city || "",
          category,
          source: { type: "youtube", src: youtubeId },
          duration: duration || "",
          description: description || "",
          setlist: Array.isArray(setlist) ? setlist : [],
          tags: Array.isArray(tags) ? tags : [],
          ownerHash: ownerHash || "",
          createdAt: toIsoCached(getNowMs())
        };
        state.concerts.unshift(concert);
        return formatConcertView(concert, Boolean(ownerHash));
      }, true);
    },
    deleteConcert({ id, ownerHash }) {
      return runOp(() => {
        const index = state.concerts.findIndex((item) => item.id === id);
        if (index === -1) return { ok: false, reason: "NOT_FOUND" };
        if (!ownerHash || state.concerts[index].ownerHash !== ownerHash) return { ok: false, reason: "FORBIDDEN" };
        state.concerts.splice(index, 1);
        return { ok: true, id };
      }, true);
    },
    async checkRateLimit({ key, limit, windowSec }) {
      if (!rateLimiter) rateLimiter = createMemoryRateLimiter();
      return rateLimiter.check({ key, limit, windowSec, nowMs: getNowMs() });
    }
  };
}

module.exports = {
  createFileStore,
  createInMemoryStore: (options = {}) => createFileStore({ ...options, memoryOnly: true })
};
