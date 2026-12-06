"use strict";

const crypto = require("node:crypto");
const { Pool } = require("pg");
const { RECIPIENTS, RECIPIENT_MAP, SEED_LETTERS, LIMITS } = require("./constants");
const { createHttpError } = require("./http");
const { formatDisplayDate } = require("./validation");

const POSTGRES_ENV_KEYS = Object.freeze([
  "DATABASE_URL",
  "POSTGRES_URL",
  "POSTGRES_PRISMA_URL",
  "DATABASE_URL_UNPOOLED",
  "POSTGRES_URL_NON_POOLING"
]);

const SCHEMA_STATEMENTS = Object.freeze([
  `CREATE TABLE IF NOT EXISTS letters (
    id TEXT PRIMARY KEY,
    recipient_to TEXT NOT NULL,
    to_label TEXT NOT NULL,
    author TEXT NOT NULL,
    display_date TEXT NOT NULL,
    body TEXT NOT NULL,
    author_hash TEXT,
    hearts INTEGER NOT NULL DEFAULT 1,
    is_seed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS letter_likes (
    letter_id TEXT NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
    voter_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (letter_id, voter_hash)
  )`,
  `CREATE TABLE IF NOT EXISTS concerts (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    concert_date TEXT NOT NULL,
    venue TEXT NOT NULL,
    city TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'youtube',
    source_src TEXT NOT NULL,
    duration TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    setlist JSONB NOT NULL DEFAULT '[]'::jsonb,
    tags JSONB NOT NULL DEFAULT '[]'::jsonb,
    owner_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    rate_key TEXT NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    count INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (rate_key, window_start)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_letters_created_at
    ON letters (created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_letters_hearts_created
    ON letters (hearts DESC, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_letters_recipient_created
    ON letters (recipient_to, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_letters_author_created
    ON letters (author_hash, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_concerts_created_at
    ON concerts (created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_concerts_owner
    ON concerts (owner_hash, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_rate_limits_window_start
    ON rate_limits (window_start)`
]);

function sanitizeConnectionString(raw) {
  if (typeof raw !== "string") return "";
  let cleaned = raw.trim();
  if (
    cleaned.length >= 2 &&
    ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'")))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

function resolvePostgresEnvConnectionString(env = process.env) {
  if (!env || typeof env !== "object") return "";
  for (const key of POSTGRES_ENV_KEYS) {
    const val = sanitizeConnectionString(env[key]);
    if (val) return val;
  }
  return "";
}

function createEmptyCounts() {
  const counts = { all: 0 };
  for (const recipient of RECIPIENTS) {
    counts[recipient.id] = 0;
  }
  return counts;
}

function resolveSslConfig(connectionString) {
  if (process.env.PGSSLMODE === "disable") {
    return false;
  }
  const cleaned = sanitizeConnectionString(connectionString);
  try {
    const parsed = new URL(cleaned);
    const host = (parsed.hostname || "").toLowerCase();
    const sslMode = (parsed.searchParams.get("sslmode") || "").toLowerCase();
    if (
      sslMode === "disable" ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1"
    ) {
      return false;
    }
    if (sslMode === "verify-full") {
      return { rejectUnauthorized: true };
    }
  } catch {
    if (
      cleaned &&
      (cleaned.includes("localhost") || cleaned.includes("127.0.0.1"))
    ) {
      return false;
    }
  }
  return { rejectUnauthorized: false };
}

function buildPoolConfig(connectionString) {
  const cleaned = sanitizeConnectionString(connectionString);
  const ssl = resolveSslConfig(cleaned);
  let normalizedUrl = cleaned;

  if (ssl && typeof ssl === "object" && ssl.rejectUnauthorized === false) {
    try {
      const parsed = new URL(cleaned);
      if (parsed.searchParams.has("sslmode")) {
        parsed.searchParams.delete("sslmode");
        normalizedUrl = parsed.toString();
      }
    } catch {
      normalizedUrl = cleaned;
    }
  }

  return {
    connectionString: normalizedUrl,
    max: 5,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 8000,
    ssl
  };
}

function getOrCreatePool(connectionString) {
  if (!globalThis.__atelierPgPools) {
    globalThis.__atelierPgPools = new Map();
  }
  const poolConfig = buildPoolConfig(connectionString);
  const cacheKey = `${poolConfig.connectionString}|${JSON.stringify(poolConfig.ssl)}`;
  let pool = globalThis.__atelierPgPools.get(cacheKey);
  if (!pool) {
    pool = new Pool(poolConfig);
    pool.on("error", (err) => {
      console.error("[atelier-pg] unexpected pool error:", err.message);
    });
    globalThis.__atelierPgPools.set(cacheKey, pool);
  }
  return pool;
}

function createPostgresStore(options = {}) {
  const connectionString =
    sanitizeConnectionString(options.connectionString || "") ||
    resolvePostgresEnvConnectionString(process.env);

  if (!options.pool && !connectionString) {
    throw new Error("Missing DATABASE_URL or POSTGRES_URL for Postgres store");
  }

  const pool = options.pool || getOrCreatePool(connectionString);
  const getNowMs = typeof options.now === "function" ? options.now : () => Date.now();

  let initPromise = null;

  async function runInit() {
    for (const stmt of SCHEMA_STATEMENTS) {
      await pool.query(stmt);
    }

    for (const seed of SEED_LETTERS) {
      await pool.query(
        `INSERT INTO letters (
           id, recipient_to, to_label, author, display_date, body, author_hash, hearts, is_seed, created_at
         ) VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, TRUE, $8::timestamptz)
         ON CONFLICT (id) DO NOTHING`,
        [
          seed.id,
          seed.to,
          seed.toLabel,
          seed.author,
          seed.date,
          seed.body,
          seed.hearts,
          seed.createdAt
        ]
      );
    }
  }

  async function ensureInitialized() {
    if (!initPromise) {
      initPromise = runInit().catch((err) => {
        initPromise = null;
        throw err;
      });
    }
    return initPromise;
  }

  async function withTransaction(fn) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async function health() {
    await ensureInitialized();
    await pool.query("SELECT 1");
    return { storage: "postgres" };
  }

  async function listLetters({
    to = "all",
    sort = "newest",
    limit = LIMITS.defaultLimit,
    offset = 0,
    viewerHash = null
  } = {}) {
    await ensureInitialized();

    const countsResult = await pool.query(
      `SELECT recipient_to, COUNT(*)::int AS cnt
       FROM letters
       GROUP BY recipient_to`
    );

    const countsByRecipient = createEmptyCounts();
    for (const row of countsResult.rows) {
      const cnt = Number(row.cnt) || 0;
      countsByRecipient.all += cnt;
      if (Object.prototype.hasOwnProperty.call(countsByRecipient, row.recipient_to)) {
        countsByRecipient[row.recipient_to] = cnt;
      }
    }

    const safeTo =
      to && to !== "all" && Object.prototype.hasOwnProperty.call(RECIPIENT_MAP, to)
        ? to
        : "all";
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

    const total =
      safeTo === "all" ? countsByRecipient.all : countsByRecipient[safeTo] || 0;

    const orderBy =
      sort === "popular"
        ? "l.hearts DESC, l.created_at DESC, l.id DESC"
        : "l.created_at DESC, l.hearts DESC, l.id DESC";

    const listResult = await pool.query(
      `SELECT
         l.id,
         l.recipient_to AS "to",
         l.to_label AS "toLabel",
         l.author,
         l.display_date AS "date",
         l.created_at AS "createdAt",
         l.body,
         l.hearts,
         l.author_hash AS "authorHash",
         l.is_seed AS "isSeed",
         CASE
           WHEN $1::text IS NOT NULL AND ll.voter_hash IS NOT NULL THEN TRUE
           ELSE FALSE
         END AS "likedByMe"
       FROM letters l
       LEFT JOIN letter_likes ll
         ON ll.letter_id = l.id AND ll.voter_hash = $1::text
       WHERE ($2::text = 'all' OR l.recipient_to = $2::text)
       ORDER BY ${orderBy}
       LIMIT $3::int OFFSET $4::int`,
      [viewerHash || null, safeTo, safeLimit, safeOffset]
    );

    const letters = listResult.rows.map((row) => {
      const createdIso =
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : new Date(row.createdAt).toISOString();
      return {
        id: row.id,
        to: row.to,
        toLabel: row.toLabel,
        author: row.author,
        date: row.date,
        createdAt: createdIso,
        body: row.body,
        hearts: Math.max(0, Number(row.hearts) || 0),
        likedByMe: Boolean(row.likedByMe),
        canDelete: Boolean(
          !row.isSeed &&
            viewerHash &&
            row.authorHash &&
            row.authorHash === viewerHash
        ),
        isSeed: Boolean(row.isSeed)
      };
    });

    const hasMore = safeOffset + letters.length < total;

    return {
      total,
      hasMore,
      countsByRecipient,
      letters
    };
  }

  async function createLetter({ to, toLabel, author, body, authorHash }) {
    await ensureInitialized();

    return withTransaction(async (client) => {
      const nowMs = getNowMs();
      const cutoffIso = new Date(nowMs - LIMITS.duplicateWindowMs).toISOString();

      if (authorHash) {
        const dupRes = await client.query(
          `SELECT id
           FROM letters
           WHERE is_seed = FALSE
             AND author_hash = $1
             AND body = $2
             AND created_at >= $3::timestamptz
           LIMIT 1`,
          [authorHash, body, cutoffIso]
        );
        if (dupRes.rows.length > 0) {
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

      await client.query(
        `INSERT INTO letters (
           id, recipient_to, to_label, author, display_date, body, author_hash, hearts, is_seed, created_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 1, FALSE, $8::timestamptz)`,
        [id, to, resolvedToLabel, author, date, body, authorHash || null, createdAt]
      );

      if (authorHash) {
        await client.query(
          `INSERT INTO letter_likes (letter_id, voter_hash)
           VALUES ($1, $2)
           ON CONFLICT (letter_id, voter_hash) DO NOTHING`,
          [id, authorHash]
        );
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
    });
  }

  async function toggleLike({ id, voterHash }) {
    await ensureInitialized();

    if (!voterHash) {
      throw createHttpError(
        400,
        "INVALID_TOKEN",
        "缺少或無效的裝置識別碼，請重新整理頁面"
      );
    }

    return withTransaction(async (client) => {
      const letterRes = await client.query(
        `SELECT id, hearts FROM letters WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (letterRes.rows.length === 0) {
        throw createHttpError(404, "LETTER_NOT_FOUND", "找不到指定的短箋");
      }

      const delRes = await client.query(
        `DELETE FROM letter_likes
         WHERE letter_id = $1 AND voter_hash = $2
         RETURNING letter_id`,
        [id, voterHash]
      );

      let liked;
      let updateRes;

      if (delRes.rows.length > 0) {
        liked = false;
        updateRes = await client.query(
          `UPDATE letters
           SET hearts = GREATEST(0, hearts - 1)
           WHERE id = $1
           RETURNING hearts`,
          [id]
        );
      } else {
        liked = true;
        await client.query(
          `INSERT INTO letter_likes (letter_id, voter_hash)
           VALUES ($1, $2)
           ON CONFLICT (letter_id, voter_hash) DO NOTHING`,
          [id, voterHash]
        );
        updateRes = await client.query(
          `UPDATE letters
           SET hearts = hearts + 1
           WHERE id = $1
           RETURNING hearts`,
          [id]
        );
      }

      return {
        id,
        liked,
        hearts: Math.max(0, Number(updateRes.rows[0].hearts) || 0)
      };
    });
  }

  async function deleteLetter({ id, authorHash }) {
    await ensureInitialized();

    return withTransaction(async (client) => {
      const res = await client.query(
        `SELECT id, author_hash, is_seed
         FROM letters
         WHERE id = $1
         FOR UPDATE`,
        [id]
      );

      if (res.rows.length === 0) {
        throw createHttpError(404, "LETTER_NOT_FOUND", "找不到指定的短箋");
      }

      const row = res.rows[0];
      if (row.is_seed) {
        throw createHttpError(403, "SEED_PROTECTED", "精選紀念短箋無法移除");
      }

      if (!authorHash || row.author_hash !== authorHash) {
        throw createHttpError(403, "FORBIDDEN", "僅原發表裝置可移除這則短箋");
      }

      await client.query(`DELETE FROM letters WHERE id = $1`, [id]);

      return { deletedId: id };
    });
  }

  async function checkRateLimit({ key, limit, windowSec }) {
    await ensureInitialized();

    const nowMs = getNowMs();
    const safeLimit = Math.max(1, Number(limit) || 1);
    const safeWindowSec = Math.max(1, Number(windowSec) || 60);
    const windowMs = safeWindowSec * 1000;
    const windowStartMs = Math.floor(nowMs / windowMs) * windowMs;
    const resetAt = windowStartMs + windowMs;
    const windowStartIso = new Date(windowStartMs).toISOString();

    const res = await pool.query(
      `INSERT INTO rate_limits (rate_key, window_start, count)
       VALUES ($1, $2::timestamptz, 1)
       ON CONFLICT (rate_key, window_start)
       DO UPDATE SET count = rate_limits.count + 1
       RETURNING count`,
      [String(key || "default"), windowStartIso]
    );

    const count = Number(res.rows[0]?.count) || 1;
    if (count > safeLimit) {
      return {
        allowed: false,
        remaining: 0,
        resetAt,
        retryAfterSec: Math.max(1, Math.ceil((resetAt - nowMs) / 1000))
      };
    }

    if (Math.random() < 0.02) {
      pool
        .query(`DELETE FROM rate_limits WHERE window_start < NOW() - INTERVAL '1 day'`)
        .catch(() => {});
    }

    return {
      allowed: true,
      remaining: Math.max(0, safeLimit - count),
      resetAt,
      retryAfterSec: 0
    };
  }

  async function listConcerts({ viewerHash = null } = {}) {
    await ensureInitialized();
    const res = await pool.query(
      `SELECT id, title, subtitle, concert_date, venue, city, category, source_type, source_src, duration, description, setlist, tags, owner_hash, created_at
       FROM concerts
       ORDER BY created_at DESC, id DESC`
    );

    const concerts = res.rows.map((row) => {
      const canDelete = Boolean(
        viewerHash && row.owner_hash && row.owner_hash === viewerHash
      );
      const youtubeId = row.source_src || "";
      return {
        id: row.id,
        title: row.title,
        subtitle: row.subtitle || "",
        date: row.concert_date,
        venue: row.venue,
        city: row.city || "",
        category: row.category,
        source: {
          type: row.source_type || "youtube",
          src: youtubeId,
          poster: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
        },
        duration: row.duration || "",
        description: row.description || "",
        setlist: row.setlist || [],
        tags: row.tags || [],
        origin: "cloud",
        canDelete,
        createdAt: row.created_at
      };
    });

    return {
      total: concerts.length,
      concerts
    };
  }

  async function createConcert({ title, subtitle, date, venue, city, category, youtubeId, duration, description, setlist, tags, ownerHash }) {
    await ensureInitialized();
    const id = `c_${crypto.randomBytes(8).toString("hex")}`;
    const createdAt = new Date().toISOString();

    await pool.query(
      `INSERT INTO concerts (id, title, subtitle, concert_date, venue, city, category, source_type, source_src, duration, description, setlist, tags, owner_hash, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb, $14, $15::timestamptz)`,
      [
        id,
        title,
        subtitle || "",
        date,
        venue,
        city || "",
        category,
        "youtube",
        youtubeId,
        duration || "",
        description || "",
        JSON.stringify(setlist || []),
        JSON.stringify(tags || []),
        ownerHash || null,
        createdAt
      ]
    );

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
      setlist: setlist || [],
      tags: tags || [],
      origin: "cloud",
      canDelete: Boolean(ownerHash),
      createdAt
    };
  }

  async function deleteConcert({ id, ownerHash }) {
    await ensureInitialized();
    const checkRes = await pool.query(
      `SELECT owner_hash FROM concerts WHERE id = $1`,
      [id]
    );
    if (checkRes.rowCount === 0) {
      return { ok: false, reason: "NOT_FOUND" };
    }
    const row = checkRes.rows[0];
    if (!ownerHash || row.owner_hash !== ownerHash) {
      return { ok: false, reason: "FORBIDDEN" };
    }

    await pool.query(`DELETE FROM concerts WHERE id = $1`, [id]);
    return { ok: true, id };
  }

  return {
    storageType: "postgres",
    ensureInitialized,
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
  createPostgresStore,
  resolveSslConfig,
  sanitizeConnectionString,
  resolvePostgresEnvConnectionString,
  buildPoolConfig,
  SCHEMA_STATEMENTS
};
