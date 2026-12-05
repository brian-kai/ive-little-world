import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const require = createRequire(import.meta.url);

const constants = require("../../api/_lib/constants.js");
const validation = require("../../api/_lib/validation.js");
const rateLimit = require("../../api/_lib/rate-limit.js");
const http = require("../../api/_lib/http.js");
const { createFileStore } = require("../../api/_lib/store-file.js");
const {
  createPostgresStore,
  resolveSslConfig,
  sanitizeConnectionString,
  resolvePostgresEnvConnectionString,
  buildPoolConfig,
  SCHEMA_STATEMENTS
} = require("../../api/_lib/store-postgres.js");
const ConnectionParameters = require("pg/lib/connection-parameters");
const storeModule = require("../../api/_lib/store.js");

function loadAtelierData() {
  const code = fs.readFileSync(path.join(repoRoot, "scripts/data.js"), "utf8");
  const context = { window: {} };
  vm.runInNewContext(code, context, { filename: "scripts/data.js" });
  return context.window.ATELIER_DATA;
}

function createMockRes() {
  const headers = {};
  let body = "";
  return {
    statusCode: 200,
    headers,
    setHeader(name, value) {
      headers[String(name).toLowerCase()] = String(value);
    },
    getHeader(name) {
      return headers[String(name).toLowerCase()];
    },
    end(chunk = "") {
      body += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
    },
    getBodyText() {
      return body;
    },
    getJson() {
      return JSON.parse(body);
    }
  };
}

function createMockStreamReq(chunks, headers = {}) {
  const emitter = new EventEmitter();
  emitter.headers = headers;
  emitter.pause = () => {};
  queueMicrotask(() => {
    for (const chunk of chunks) {
      emitter.emit("data", chunk);
    }
    emitter.emit("end");
  });
  return emitter;
}

test("constants match scripts/data.js seeds and locked recipient contract", () => {
  const atelierData = loadAtelierData();

  assert.equal(constants.RECIPIENTS.length, 7);
  assert.deepEqual(constants.RECIPIENT_MAP, {
    OT6: "致 IVE 全體",
    yujin: "致 安俞真",
    gaeul: "致 金秋天",
    rei: "致 直井怜",
    wonyoung: "致 張員瑛",
    liz: "致 Liz",
    leeseo: "致 李賢瑞"
  });

  assert.equal(constants.SEED_LETTERS.length, 4);
  const expectedTimes = {
    "seed-1": "2026-12-01T00:00:00.000Z",
    "seed-2": "2026-12-02T00:00:00.000Z",
    "seed-3": "2026-12-03T00:00:00.000Z",
    "seed-4": "2026-12-03T01:00:00.000Z"
  };

  constants.SEED_LETTERS.forEach((seed, idx) => {
    const frontSeed = atelierData.defaultLetters[idx];
    assert.equal(seed.id, frontSeed.id);
    assert.equal(seed.to, frontSeed.to);
    assert.equal(seed.toLabel, frontSeed.toLabel);
    assert.equal(seed.author, frontSeed.author);
    assert.equal(seed.date, frontSeed.date);
    assert.equal(seed.body, frontSeed.body);
    assert.equal(seed.hearts, frontSeed.hearts);
    assert.equal(seed.createdAt, expectedTimes[seed.id]);
    assert.equal(seed.isSeed, true);
  });

  assert.deepEqual(constants.LIMITS, {
    authorMax: 24,
    bodyMin: 4,
    bodyMax: 260,
    maxBodyBytes: 16384,
    defaultLimit: 50,
    maxLimit: 100,
    duplicateWindowMs: 5 * 60 * 1000
  });
});

test("validation: device token, HMAC hashing, sanitizeText, and date formatting", () => {
  assert.deepEqual(validation.validateDeviceToken("dive_token_123456"), {
    valid: true,
    token: "dive_token_123456"
  });
  assert.equal(validation.validateDeviceToken("A".repeat(128)).valid, true);
  assert.equal(validation.validateDeviceToken("A".repeat(15)).valid, false);
  assert.equal(validation.validateDeviceToken("A".repeat(129)).valid, false);
  assert.equal(validation.validateDeviceToken("bad token!@#12345").valid, false);
  assert.equal(validation.validateDeviceToken(null).valid, false);
  assert.equal(validation.validateDeviceToken("").valid, false);

  const hashA1 = validation.hashIdentifier("device-1", "secret-a");
  const hashA2 = validation.hashIdentifier("device-1", "secret-a");
  const hashB = validation.hashIdentifier("device-1", "secret-b");
  assert.equal(hashA1.length, 64);
  assert.equal(hashA1, hashA2);
  assert.notEqual(hashA1, hashB);

  const prevSecret = process.env.ATELIER_TOKEN_SECRET;
  try {
    process.env.ATELIER_TOKEN_SECRET = "dynamic-env-secret";
    const envHash = validation.hashIdentifier("device-1");
    assert.equal(envHash, validation.hashIdentifier("device-1", "dynamic-env-secret"));
  } finally {
    if (prevSecret === undefined) delete process.env.ATELIER_TOKEN_SECRET;
    else process.env.ATELIER_TOKEN_SECRET = prevSecret;
  }

  // sanitizeText: CRLF -> LF, collapse 3+ newlines, strip control chars, code-point truncation
  assert.equal(
    validation.sanitizeText("  Hello\r\n\r\n\r\nIVE\x00\x07!  ", { allowNewlines: true }),
    "Hello\n\nIVE!"
  );
  assert.equal(
    validation.sanitizeText("Line1\r\nLine2\x1b", { allowNewlines: false }),
    "Line1Line2"
  );
  // Surrogate pair safe truncation: 4 emoji = 8 UTF-16 code units, 4 code points
  assert.equal(
    validation.sanitizeText("✨🎉💖🌸🌟", { maxLength: 4 }),
    "✨🎉💖🌸"
  );

  // Asia/Taipei (UTC+8) date boundary checks
  assert.equal(validation.formatDisplayDate(new Date("2026-11-30T16:30:00.000Z")), "2026.12.01");
  assert.equal(validation.formatDisplayDate(new Date("2026-12-01T15:59:59.000Z")), "2026.12.01");
  assert.equal(validation.formatDisplayDate(new Date("2026-12-01T16:00:00.000Z")), "2026.12.02");
});

test("validation: validateLetterInput and parseListQuery", () => {
  // Honeypot rejection
  const spam = validation.validateLetterInput({
    to: "OT6",
    author: "Bot",
    body: "Buy stuff here please!",
    website: "https://spam.example.com"
  });
  assert.deepEqual(spam, {
    ok: false,
    status: 400,
    code: "SPAM_DETECTED",
    message: "偵測到異常提交，請重新確認表單內容"
  });

  // Invalid recipient & prototype pollution safety
  assert.equal(
    validation.validateLetterInput({ to: "toString", body: "Hello IVE!" }).code,
    "VALIDATION_ERROR"
  );
  assert.equal(
    validation.validateLetterInput({ to: "unknown", body: "Hello IVE!" }).code,
    "VALIDATION_ERROR"
  );

  // Author default & max length
  const defaultAuthor = validation.validateLetterInput({
    to: "OT6",
    author: "   ",
    body: "五週年快樂，永遠支持 IVE！"
  });
  assert.equal(defaultAuthor.ok, true);
  assert.equal(defaultAuthor.data.author, "匿名 DIVE");
  assert.equal(defaultAuthor.data.toLabel, "致 IVE 全體");

  const longAuthor = validation.validateLetterInput({
    to: "yujin",
    author: "安".repeat(25),
    body: "五週年快樂！"
  });
  assert.equal(longAuthor.ok, false);
  assert.equal(longAuthor.code, "VALIDATION_ERROR");

  // Body min / max
  assert.equal(
    validation.validateLetterInput({ to: "rei", author: "DIVE", body: "123" }).code,
    "VALIDATION_ERROR"
  );
  assert.equal(
    validation.validateLetterInput({ to: "rei", author: "DIVE", body: "💖".repeat(261) }).code,
    "VALIDATION_ERROR"
  );
  assert.equal(
    validation.validateLetterInput({ to: "rei", author: "DIVE", body: "💖".repeat(260) }).ok,
    true
  );

  // parseListQuery
  assert.deepEqual(validation.parseListQuery({}), {
    to: "all",
    sort: "newest",
    limit: 50,
    offset: 0
  });
  assert.deepEqual(
    validation.parseListQuery({ to: "wonyoung", sort: "popular", limit: "25", offset: "10" }),
    { to: "wonyoung", sort: "popular", limit: 25, offset: 10 }
  );
  assert.deepEqual(
    validation.parseListQuery({ to: "bogus", sort: "weird", limit: "999", offset: "-10" }),
    { to: "all", sort: "newest", limit: 100, offset: 0 }
  );
  assert.deepEqual(
    validation.parseListQuery({ limit: "0", offset: "abc" }),
    { to: "all", sort: "newest", limit: 1, offset: 0 }
  );
});

test("rate-limit: dynamic config and memory limiter enforcement, window reset, and pruning", () => {
  const prevPostMax = process.env.ATELIER_RATE_LIMIT_POST_MAX;
  const prevPostWin = process.env.ATELIER_RATE_LIMIT_POST_WINDOW_SEC;
  try {
    delete process.env.ATELIER_RATE_LIMIT_POST_MAX;
    delete process.env.ATELIER_RATE_LIMIT_POST_WINDOW_SEC;
    assert.deepEqual(rateLimit.getRateLimitConfig("post"), { limit: 6, windowSec: 600 });
    assert.deepEqual(rateLimit.getRateLimitConfig("like"), { limit: 60, windowSec: 60 });
    assert.deepEqual(rateLimit.getRateLimitConfig("delete"), { limit: 20, windowSec: 60 });

    process.env.ATELIER_RATE_LIMIT_POST_MAX = "2";
    process.env.ATELIER_RATE_LIMIT_POST_WINDOW_SEC = "45";
    assert.deepEqual(rateLimit.getRateLimitConfig("post"), { limit: 2, windowSec: 45 });
  } finally {
    if (prevPostMax === undefined) delete process.env.ATELIER_RATE_LIMIT_POST_MAX;
    else process.env.ATELIER_RATE_LIMIT_POST_MAX = prevPostMax;
    if (prevPostWin === undefined) delete process.env.ATELIER_RATE_LIMIT_POST_WINDOW_SEC;
    else process.env.ATELIER_RATE_LIMIT_POST_WINDOW_SEC = prevPostWin;
  }

  const limiter = rateLimit.createMemoryRateLimiter({ maxBuckets: 3 });
  const r1 = limiter.check({ key: "k1", limit: 2, windowSec: 60, nowMs: 1000 });
  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);

  const r2 = limiter.check({ key: "k1", limit: 2, windowSec: 60, nowMs: 2000 });
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);

  const r3 = limiter.check({ key: "k1", limit: 2, windowSec: 60, nowMs: 3000 });
  assert.equal(r3.allowed, false);
  assert.equal(r3.remaining, 0);
  assert.ok(r3.retryAfterSec >= 58);

  // Other key unaffected
  const other = limiter.check({ key: "k2", limit: 2, windowSec: 60, nowMs: 3000 });
  assert.equal(other.allowed, true);

  // Window expires -> resets
  const afterReset = limiter.check({ key: "k1", limit: 2, windowSec: 60, nowMs: 62000 });
  assert.equal(afterReset.allowed, true);
  assert.equal(afterReset.remaining, 1);

  // Stale buckets pruned when growing past maxBuckets
  limiter.check({ key: "k3", limit: 2, windowSec: 10, nowMs: 62000 });
  limiter.check({ key: "k4", limit: 2, windowSec: 10, nowMs: 200000 });
  assert.ok(limiter._size() <= 3);
});

test("http utilities: headers, JSON/error helpers, body parsing, query/id/ip/options", async () => {
  const res = createMockRes();
  http.sendError(res, 400, "VALIDATION_ERROR", "錯誤訊息", { "X-Extra": "1" });
  assert.equal(res.statusCode, 400);
  assert.equal(res.getHeader("cache-control"), "no-store");
  assert.equal(res.getHeader("x-content-type-options"), "nosniff");
  assert.equal(res.getHeader("content-type"), "application/json; charset=utf-8");
  assert.equal(res.getHeader("x-extra"), "1");
  assert.deepEqual(res.getJson(), {
    ok: false,
    error: { code: "VALIDATION_ERROR", message: "錯誤訊息" }
  });

  // Pre-parsed body modes
  assert.deepEqual(await http.readJsonBody({ body: { hello: "ive" } }), { hello: "ive" });
  assert.deepEqual(await http.readJsonBody({ body: '{"a":1}' }), { a: 1 });
  assert.deepEqual(await http.readJsonBody({ body: Buffer.from('{"b":2}') }), { b: 2 });

  // Stream body mode
  const streamReq = createMockStreamReq([Buffer.from('{"to":"OT6",'), Buffer.from('"body":"hi"}')]);
  assert.deepEqual(await http.readJsonBody(streamReq), { to: "OT6", body: "hi" });

  // Invalid JSON -> 400
  await assert.rejects(
    () => http.readJsonBody(createMockStreamReq([Buffer.from("{bad json")])),
    (err) => err.statusCode === 400 && err.code === "INVALID_JSON"
  );

  // Oversized body -> 413
  await assert.rejects(
    () => http.readJsonBody(createMockStreamReq([Buffer.from("x".repeat(500))]), 100),
    (err) => err.statusCode === 413 && err.code === "PAYLOAD_TOO_LARGE"
  );
  await assert.rejects(
    () => http.readJsonBody({ body: { big: "x".repeat(500) } }, 100),
    (err) => err.statusCode === 413 && err.code === "PAYLOAD_TOO_LARGE"
  );

  // Query, ID, token, IP, OPTIONS
  assert.deepEqual(
    http.getQueryParams({ url: "/api/letters?to=liz&sort=popular", query: { limit: "10" } }),
    { to: "liz", sort: "popular", limit: "10" }
  );
  assert.equal(http.getLetterIdFromRequest({ query: { id: "ltr_1" }, url: "/api/letters/ltr_1" }), "ltr_1");
  assert.equal(http.getLetterIdFromRequest({ url: "/api/letters/seed-1/like" }), "seed-1");
  assert.equal(http.getLetterIdFromRequest({ url: "/api/letters/ltr%20test/" }), "ltr test");
  assert.equal(http.getLetterIdFromRequest({ url: "/api/letters" }), null);

  assert.equal(
    http.getDeviceToken({ headers: { "X-Atelier-Device-Token": "tok_1234567890123456" } }),
    "tok_1234567890123456"
  );
  assert.equal(
    http.getClientIp({ headers: { "x-forwarded-for": "203.0.113.5, 10.0.0.1" } }),
    "203.0.113.5"
  );
  assert.equal(http.getClientIp({ socket: { remoteAddress: "127.0.0.1" } }), "127.0.0.1");

  const optRes = createMockRes();
  assert.equal(http.handleOptions({ method: "OPTIONS" }, optRes, ["GET", "POST", "OPTIONS"]), true);
  assert.equal(optRes.statusCode, 204);
  assert.equal(optRes.getHeader("allow"), "GET, POST, OPTIONS");
  assert.equal(http.handleOptions({ method: "GET" }, createMockRes(), ["GET"]), false);
});

test("store-file: persistence across reloads, duplicate guard, likes, delete auth, sorting, pagination", async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "atelier-ive-test-"));
  t.after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    storeModule.resetStore();
  });

  const dataFile = path.join(tmpDir, "letters.json");
  let fakeNow = Date.parse("2026-12-04T10:00:00.000Z");
  const store = createFileStore({ filePath: dataFile, now: () => fakeNow });

  const h = await store.health();
  assert.equal(h.storage, "file");
  assert.equal(store.storageType, "file");
  assert.ok(fs.existsSync(dataFile));

  const hashA = validation.hashIdentifier("device-alpha-123456", "test-secret");
  const hashB = validation.hashIdentifier("device-beta-654321", "test-secret");

  // Initial list: 4 seeds
  const initial = await store.listLetters({ viewerHash: hashA });
  assert.equal(initial.total, 4);
  assert.equal(initial.hasMore, false);
  assert.deepEqual(initial.countsByRecipient, {
    all: 4,
    OT6: 1,
    yujin: 1,
    gaeul: 0,
    rei: 0,
    wonyoung: 1,
    liz: 1,
    leeseo: 0
  });
  assert.ok(!("authorHash" in initial.letters[0]));

  // Create letter
  fakeNow += 1000;
  const created = await store.createLetter({
    to: "leeseo",
    toLabel: "致 李賢瑞",
    author: "台北 DIVE",
    body: "賢瑞五週年快樂，Super ICY 太閃耀！",
    authorHash: hashA
  });
  assert.match(created.id, /^ltr_[0-9a-f]{16}$/);
  assert.equal(created.hearts, 1);
  assert.equal(created.likedByMe, true);
  assert.equal(created.canDelete, true);
  assert.equal(created.isSeed, false);
  assert.ok(!("authorHash" in created));

  // Duplicate guard 409 within 5 minutes
  fakeNow += 1000;
  await assert.rejects(
    () =>
      store.createLetter({
        to: "leeseo",
        toLabel: "致 李賢瑞",
        author: "台北 DIVE",
        body: "賢瑞五週年快樂，Super ICY 太閃耀！",
        authorHash: hashA
      }),
    (err) => err.statusCode === 409 && err.code === "DUPLICATE_LETTER"
  );

  // Different author can post same body; same author can post after duplicateWindowMs
  fakeNow += 1000;
  const otherAuthorSameBody = await store.createLetter({
    to: "leeseo",
    toLabel: "致 李賢瑞",
    author: "另一位 DIVE",
    body: "賢瑞五週年快樂，Super ICY 太閃耀！",
    authorHash: hashB
  });
  assert.ok(otherAuthorSameBody.id !== created.id);

  fakeNow += constants.LIMITS.duplicateWindowMs + 1000;
  const laterSameAuthor = await store.createLetter({
    to: "gaeul",
    toLabel: "致 金秋天",
    author: "台北 DIVE",
    body: "賢瑞五週年快樂，Super ICY 太閃耀！",
    authorHash: hashA
  });
  assert.equal(laterSameAuthor.to, "gaeul");

  // Multi-user toggleLike on seed-1 (starts at 24)
  const like1 = await store.toggleLike({ id: "seed-1", voterHash: hashA });
  assert.deepEqual(like1, { id: "seed-1", liked: true, hearts: 25 });
  const like2 = await store.toggleLike({ id: "seed-1", voterHash: hashB });
  assert.deepEqual(like2, { id: "seed-1", liked: true, hearts: 26 });
  const unlike1 = await store.toggleLike({ id: "seed-1", voterHash: hashA });
  assert.deepEqual(unlike1, { id: "seed-1", liked: false, hearts: 25 });

  await assert.rejects(
    () => store.toggleLike({ id: "missing-id", voterHash: hashA }),
    (err) => err.statusCode === 404 && err.code === "LETTER_NOT_FOUND"
  );

  // Persistence across store reload
  const reloadedStore = createFileStore({ filePath: dataFile });
  const popularList = await reloadedStore.listLetters({
    sort: "popular",
    limit: 2,
    offset: 0,
    viewerHash: hashB
  });
  assert.equal(popularList.total, 7);
  assert.equal(popularList.hasMore, true);
  assert.equal(popularList.letters.length, 2);
  assert.equal(popularList.letters[0].id, "seed-1");
  assert.equal(popularList.letters[0].hearts, 25);
  assert.equal(popularList.letters[0].likedByMe, true);
  assert.equal(popularList.letters[1].id, "seed-2");

  // Filter by recipient keeps full countsByRecipient
  const filteredLeeseo = await reloadedStore.listLetters({
    to: "leeseo",
    sort: "newest",
    viewerHash: hashA
  });
  assert.equal(filteredLeeseo.total, 2);
  assert.equal(filteredLeeseo.countsByRecipient.all, 7);
  assert.equal(filteredLeeseo.countsByRecipient.leeseo, 2);
  assert.equal(filteredLeeseo.letters[0].id, otherAuthorSameBody.id);
  assert.equal(filteredLeeseo.letters[0].canDelete, false);
  assert.equal(filteredLeeseo.letters[1].id, created.id);
  assert.equal(filteredLeeseo.letters[1].canDelete, true);

  // Delete authorization: seed -> 403, non-owner -> 403, owner -> 200, again -> 404
  await assert.rejects(
    () => reloadedStore.deleteLetter({ id: "seed-1", authorHash: hashA }),
    (err) => err.statusCode === 403 && err.code === "SEED_PROTECTED"
  );
  await assert.rejects(
    () => reloadedStore.deleteLetter({ id: created.id, authorHash: hashB }),
    (err) => err.statusCode === 403 && err.code === "FORBIDDEN"
  );
  const deleted = await reloadedStore.deleteLetter({ id: created.id, authorHash: hashA });
  assert.deepEqual(deleted, { deletedId: created.id });
  await assert.rejects(
    () => reloadedStore.deleteLetter({ id: created.id, authorHash: hashA }),
    (err) => err.statusCode === 404 && err.code === "LETTER_NOT_FOUND"
  );

  // Verify no stray tmp files
  const filesInTmp = fs.readdirSync(tmpDir);
  assert.deepEqual(filesInTmp, ["letters.json"]);

  // Memory-only store
  const memStore = createFileStore({ memoryOnly: true });
  assert.equal((await memStore.health()).storage, "memory");

  // Read-only fallback simulation (file path inside regular file causes ENOTDIR/EACCES, test EACCES via chmod)
  const roDir = path.join(tmpDir, "readonly-dir");
  fs.mkdirSync(roDir);
  fs.chmodSync(roDir, 0o555);
  try {
    const roStore = createFileStore({ filePath: path.join(roDir, "letters.json") });
    const roHealth = await roStore.health();
    // If running as non-root antigravity, chmod 0555 triggers EACCES fallback to memory
    if (process.getuid && process.getuid() !== 0) {
      assert.equal(roHealth.storage, "memory");
    }
  } finally {
    fs.chmodSync(roDir, 0o755);
  }
});

test("store.js selector, setStoreForTesting, and resetStore", async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "atelier-ive-selector-"));
  const prevDb = process.env.DATABASE_URL;
  const prevPg = process.env.POSTGRES_URL;
  const prevFile = process.env.ATELIER_DATA_FILE;

  t.after(() => {
    storeModule.resetStore();
    if (prevDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDb;
    if (prevPg === undefined) delete process.env.POSTGRES_URL;
    else process.env.POSTGRES_URL = prevPg;
    if (prevFile === undefined) delete process.env.ATELIER_DATA_FILE;
    else process.env.ATELIER_DATA_FILE = prevFile;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;
  process.env.ATELIER_DATA_FILE = path.join(tmpDir, "letters.json");
  storeModule.resetStore();

  const fileStore = storeModule.getStore();
  assert.equal((await fileStore.health()).storage, "file");

  const customStore = { storageType: "custom", health: async () => ({ storage: "custom" }) };
  storeModule.setStoreForTesting(customStore);
  assert.equal(storeModule.getStore(), customStore);

  storeModule.resetStore();
  const nextStore = storeModule.getStore();
  assert.notEqual(nextStore, customStore);
  assert.equal((await nextStore.health()).storage, "file");
});

test("store-postgres: SSL config resolution, connection sanitization, inline DDL, and idempotent init/queries with mock pool", async () => {
  assert.equal(
    sanitizeConnectionString('  "postgresql://user:pass@db.example.com:5432/db?sslmode=require"  '),
    "postgresql://user:pass@db.example.com:5432/db?sslmode=require"
  );
  assert.equal(
    sanitizeConnectionString(" 'postgresql://localhost/db' "),
    "postgresql://localhost/db"
  );

  assert.equal(
    resolvePostgresEnvConnectionString({
      POSTGRES_PRISMA_URL: "postgres://prisma/db",
      POSTGRES_URL_NON_POOLING: "postgres://nonpool/db"
    }),
    "postgres://prisma/db"
  );
  assert.equal(
    resolvePostgresEnvConnectionString({
      DATABASE_URL_UNPOOLED: "  postgres://unpooled/db  "
    }),
    "postgres://unpooled/db"
  );
  assert.equal(
    resolvePostgresEnvConnectionString({
      POSTGRES_URL_NON_POOLING: "postgres://nonpool/db"
    }),
    "postgres://nonpool/db"
  );

  assert.equal(resolveSslConfig("postgresql://user:pass@localhost:5432/db"), false);
  assert.equal(resolveSslConfig("postgresql://user:pass@127.0.0.1:5432/db"), false);
  assert.deepEqual(resolveSslConfig("postgresql://user:pass@db.neon.tech:5432/db"), {
    rejectUnauthorized: false
  });
  assert.deepEqual(
    resolveSslConfig("postgresql://user:pass@db.neon.tech:5432/db?sslmode=verify-full"),
    { rejectUnauthorized: true }
  );

  // Verify real pg ConnectionParameters retains rejectUnauthorized: false for Supabase/Neon URLs with ?sslmode=require
  const supabaseCfg = buildPoolConfig(
    "postgres://postgres.abc:pass@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres?sslmode=require&supa=base-pooler.x"
  );
  assert.deepEqual(supabaseCfg.ssl, { rejectUnauthorized: false });
  assert.equal(supabaseCfg.connectionString.includes("sslmode="), false);
  assert.equal(supabaseCfg.connectionString.includes("supa=base-pooler.x"), true);
  assert.deepEqual(new ConnectionParameters(supabaseCfg).ssl, {
    rejectUnauthorized: false
  });

  const neonCfg = buildPoolConfig(
    "postgresql://user:pass@ep-cool-123.us-east-2.aws.neon.tech/neondb?sslmode=require"
  );
  assert.deepEqual(new ConnectionParameters(neonCfg).ssl, {
    rejectUnauthorized: false
  });

  const verifyFullCfg = buildPoolConfig(
    "postgresql://user:pass@ep-cool-123.us-east-2.aws.neon.tech/neondb?sslmode=verify-full"
  );
  assert.deepEqual(verifyFullCfg.ssl, { rejectUnauthorized: true });
  assert.equal(verifyFullCfg.connectionString.includes("sslmode=verify-full"), true);

  // Verify SCHEMA_STATEMENTS covers every table and index in schema.sql
  const schemaSqlText = fs.readFileSync(path.join(repoRoot, "api/_lib/schema.sql"), "utf8");
  const expectedNames = Array.from(
    schemaSqlText.matchAll(/CREATE\s+(?:TABLE|INDEX)\s+IF\s+NOT\s+EXISTS\s+(\w+)/gi),
    (m) => m[1]
  );
  assert.equal(SCHEMA_STATEMENTS.length, expectedNames.length);
  for (const name of expectedNames) {
    assert.ok(
      SCHEMA_STATEMENTS.some((stmt) => stmt.includes(name)),
      `Expected SCHEMA_STATEMENTS to define ${name}`
    );
  }

  const prevSslMode = process.env.PGSSLMODE;
  try {
    process.env.PGSSLMODE = "disable";
    assert.equal(resolveSslConfig("postgresql://user:pass@db.neon.tech:5432/db"), false);
  } finally {
    if (prevSslMode === undefined) delete process.env.PGSSLMODE;
    else process.env.PGSSLMODE = prevSslMode;
  }

  // Stateful mock pool verifying individual DDL execution and transient init failure recovery
  let failNextInit = true;
  const rows = [];
  const likes = new Set();
  const rateCounts = new Map();
  const ddlStatementsExecuted = [];

  async function executeSql(sql, params = []) {
    const normalized = sql.trim().replace(/\s+/g, " ");
    if (normalized.startsWith("CREATE TABLE") || normalized.startsWith("CREATE INDEX")) {
      if (failNextInit) {
        failNextInit = false;
        throw new Error("Transient connection reset");
      }
      ddlStatementsExecuted.push(normalized);
      return { rows: [], rowCount: 0 };
    }
    if (normalized.startsWith("INSERT INTO letters") && normalized.includes("ON CONFLICT")) {
      const [id, to, toLabel, author, date, body, hearts, createdAt] = params;
      if (!rows.some((r) => r.id === id)) {
        rows.push({
          id,
          recipient_to: to,
          to_label: toLabel,
          author,
          display_date: date,
          body,
          author_hash: null,
          hearts,
          is_seed: true,
          created_at: new Date(createdAt)
        });
      }
      return { rows: [], rowCount: 1 };
    }
    if (normalized === "SELECT 1") {
      return { rows: [{ "?column?": 1 }], rowCount: 1 };
    }
    if (normalized.startsWith("SELECT recipient_to, COUNT")) {
      const counts = new Map();
      for (const r of rows) counts.set(r.recipient_to, (counts.get(r.recipient_to) || 0) + 1);
      return {
        rows: Array.from(counts.entries()).map(([recipient_to, cnt]) => ({ recipient_to, cnt })),
        rowCount: counts.size
      };
    }
    if (normalized.includes("FROM letters l LEFT JOIN letter_likes ll")) {
      const [viewerHash, toFilter, limit, offset] = params;
      const filtered = rows
        .filter((r) => toFilter === "all" || r.recipient_to === toFilter)
        .sort((a, b) => b.created_at - a.created_at)
        .slice(offset, offset + limit)
        .map((r) => ({
          id: r.id,
          to: r.recipient_to,
          toLabel: r.to_label,
          author: r.author,
          date: r.display_date,
          createdAt: r.created_at,
          body: r.body,
          hearts: r.hearts,
          authorHash: r.author_hash,
          isSeed: r.is_seed,
          likedByMe: Boolean(viewerHash && likes.has(`${r.id}:${viewerHash}`))
        }));
      return { rows: filtered, rowCount: filtered.length };
    }
    if (normalized.startsWith("SELECT id FROM letters WHERE is_seed = FALSE")) {
      const [authorHash, body, cutoff] = params;
      const cutoffMs = Date.parse(cutoff);
      const hit = rows.find(
        (r) => !r.is_seed && r.author_hash === authorHash && r.body === body && r.created_at.getTime() >= cutoffMs
      );
      return { rows: hit ? [{ id: hit.id }] : [], rowCount: hit ? 1 : 0 };
    }
    if (normalized.startsWith("INSERT INTO letters (")) {
      const [id, to, toLabel, author, date, body, authorHash, createdAt] = params;
      rows.push({
        id,
        recipient_to: to,
        to_label: toLabel,
        author,
        display_date: date,
        body,
        author_hash: authorHash,
        hearts: 1,
        is_seed: false,
        created_at: new Date(createdAt)
      });
      return { rows: [], rowCount: 1 };
    }
    if (normalized.startsWith("INSERT INTO letter_likes")) {
      likes.add(`${params[0]}:${params[1]}`);
      return { rows: [], rowCount: 1 };
    }
    if (normalized.startsWith("SELECT id, hearts FROM letters WHERE id = $1")) {
      const hit = rows.find((r) => r.id === params[0]);
      return { rows: hit ? [{ id: hit.id, hearts: hit.hearts }] : [], rowCount: hit ? 1 : 0 };
    }
    if (normalized.startsWith("DELETE FROM letter_likes")) {
      const key = `${params[0]}:${params[1]}`;
      if (likes.has(key)) {
        likes.delete(key);
        return { rows: [{ letter_id: params[0] }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }
    if (normalized.startsWith("UPDATE letters SET hearts = GREATEST(0, hearts - 1)")) {
      const hit = rows.find((r) => r.id === params[0]);
      hit.hearts = Math.max(0, hit.hearts - 1);
      return { rows: [{ hearts: hit.hearts }], rowCount: 1 };
    }
    if (normalized.startsWith("UPDATE letters SET hearts = hearts + 1")) {
      const hit = rows.find((r) => r.id === params[0]);
      hit.hearts += 1;
      return { rows: [{ hearts: hit.hearts }], rowCount: 1 };
    }
    if (normalized.startsWith("SELECT id, author_hash, is_seed FROM letters WHERE id = $1")) {
      const hit = rows.find((r) => r.id === params[0]);
      return {
        rows: hit ? [{ id: hit.id, author_hash: hit.author_hash, is_seed: hit.is_seed }] : [],
        rowCount: hit ? 1 : 0
      };
    }
    if (normalized.startsWith("DELETE FROM letters WHERE id = $1")) {
      const idx = rows.findIndex((r) => r.id === params[0]);
      if (idx !== -1) rows.splice(idx, 1);
      return { rows: [], rowCount: idx !== -1 ? 1 : 0 };
    }
    if (normalized.startsWith("INSERT INTO rate_limits")) {
      const key = `${params[0]}:${params[1]}`;
      const next = (rateCounts.get(key) || 0) + 1;
      rateCounts.set(key, next);
      return { rows: [{ count: next }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  const mockPool = {
    query: executeSql,
    async connect() {
      return {
        query: executeSql,
        release() {}
      };
    }
  };

  const pgStore = createPostgresStore({ pool: mockPool });
  assert.equal(pgStore.storageType, "postgres");

  // First init fails transiently, second attempt recovers cleanly!
  await assert.rejects(() => pgStore.health(), /Transient connection reset/);
  assert.deepEqual(await pgStore.health(), { storage: "postgres" });
  assert.equal(ddlStatementsExecuted.length, SCHEMA_STATEMENTS.length);

  const list = await pgStore.listLetters();
  assert.equal(list.total, 4);

  const created = await pgStore.createLetter({
    to: "OT6",
    toLabel: "致 IVE 全體",
    author: "Postgres DIVE",
    body: "雲端 Postgres 測試短箋！",
    authorHash: "pg-user-hash"
  });
  assert.equal(created.hearts, 1);
  assert.equal(created.canDelete, true);

  await assert.rejects(
    () =>
      pgStore.createLetter({
        to: "OT6",
        toLabel: "致 IVE 全體",
        author: "Postgres DIVE",
        body: "雲端 Postgres 測試短箋！",
        authorHash: "pg-user-hash"
      }),
    (err) => err.statusCode === 409 && err.code === "DUPLICATE_LETTER"
  );

  const toggledOff = await pgStore.toggleLike({ id: created.id, voterHash: "pg-user-hash" });
  assert.deepEqual(toggledOff, { id: created.id, liked: false, hearts: 0 });
  const toggledOn = await pgStore.toggleLike({ id: created.id, voterHash: "pg-user-hash" });
  assert.deepEqual(toggledOn, { id: created.id, liked: true, hearts: 1 });

  await assert.rejects(
    () => pgStore.deleteLetter({ id: "seed-1", authorHash: "pg-user-hash" }),
    (err) => err.statusCode === 403 && err.code === "SEED_PROTECTED"
  );
  await assert.rejects(
    () => pgStore.deleteLetter({ id: created.id, authorHash: "other-user" }),
    (err) => err.statusCode === 403 && err.code === "FORBIDDEN"
  );
  assert.deepEqual(await pgStore.deleteLetter({ id: created.id, authorHash: "pg-user-hash" }), {
    deletedId: created.id
  });

  const rl1 = await pgStore.checkRateLimit({ key: "pg:post", limit: 1, windowSec: 60 });
  const rl2 = await pgStore.checkRateLimit({ key: "pg:post", limit: 1, windowSec: 60 });
  assert.equal(rl1.allowed, true);
  assert.equal(rl2.allowed, false);
  assert.ok(rl2.retryAfterSec >= 1);
});
