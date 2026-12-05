import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const lettersClient = require("../../scripts/letters-client.js");

const {
  DEVICE_TOKEN_KEY,
  LOCAL_LETTERS_KEY,
  LOCAL_LIKED_KEY,
  getOrCreateDeviceToken,
  buildLettersApiUrl,
  formatSyncStatus,
  normalizeLetter,
  sortAndFilterLocalLetters,
  initLettersWall
} = lettersClient;

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    }
  };
}

test("exports expected storage key constants", () => {
  assert.equal(DEVICE_TOKEN_KEY, "atelier_ive_device_token_v1");
  assert.equal(LOCAL_LETTERS_KEY, "atelier_ive_letters_v1");
  assert.equal(LOCAL_LIKED_KEY, "atelier_ive_liked_v1");
});

test("getOrCreateDeviceToken creates, persists, and reuses valid URL-safe tokens", () => {
  const storage = createMemoryStorage();

  const first = getOrCreateDeviceToken(storage);
  assert.match(first, TOKEN_PATTERN);
  assert.equal(storage.getItem(DEVICE_TOKEN_KEY), first);

  const second = getOrCreateDeviceToken(storage);
  assert.equal(second, first);
});

test("getOrCreateDeviceToken replaces malformed stored tokens", () => {
  const storage = createMemoryStorage({
    [DEVICE_TOKEN_KEY]: "bad token!"
  });

  const regenerated = getOrCreateDeviceToken(storage);
  assert.match(regenerated, TOKEN_PATTERN);
  assert.notEqual(regenerated, "bad token!");
  assert.equal(storage.getItem(DEVICE_TOKEN_KEY), regenerated);
});

test("getOrCreateDeviceToken gracefully handles null, undefined, and throwing storage", () => {
  const fromNull = getOrCreateDeviceToken(null);
  assert.match(fromNull, TOKEN_PATTERN);

  const fromUndefined = getOrCreateDeviceToken(undefined);
  assert.match(fromUndefined, TOKEN_PATTERN);

  const throwingStorage = {
    getItem() {
      throw new Error("SecurityError: storage blocked");
    },
    setItem() {
      throw new Error("QuotaExceededError: storage blocked");
    }
  };

  const fromThrowing = getOrCreateDeviceToken(throwingStorage);
  assert.match(fromThrowing, TOKEN_PATTERN);
});

test("buildLettersApiUrl formats query params cleanly and omits empty values", () => {
  assert.equal(
    buildLettersApiUrl("/api/letters", {
      to: "all",
      sort: "newest",
      limit: 50,
      offset: 0
    }),
    "/api/letters?to=all&sort=newest&limit=50&offset=0"
  );

  assert.equal(
    buildLettersApiUrl("/api/letters", {
      to: "wonyoung",
      sort: "popular",
      limit: 20,
      offset: 40
    }),
    "/api/letters?to=wonyoung&sort=popular&limit=20&offset=40"
  );

  assert.equal(buildLettersApiUrl("/api/letters", {}), "/api/letters");
  assert.equal(
    buildLettersApiUrl("/api/letters", { to: "", sort: null, limit: -5, offset: -1 }),
    "/api/letters"
  );
  assert.equal(
    buildLettersApiUrl("/api/letters?existing=1", { to: "OT6" }),
    "/api/letters?existing=1&to=OT6"
  );
});

test("formatSyncStatus returns accurate labels, classes, and notes for remote and local modes", () => {
  const pgStatus = formatSyncStatus("remote", "postgres");
  assert.equal(pgStatus.label, "LIVE ARCHIVE · 雲端共享");
  assert.equal(pgStatus.badgeClass, "is-live");
  assert.ok(pgStatus.note.includes("共享手札牆"));

  const fileStatus = formatSyncStatus("remote", "file");
  assert.equal(fileStatus.label, "LIVE ARCHIVE · 共享短箋牆");
  assert.equal(fileStatus.badgeClass, "is-live");
  assert.equal(fileStatus.note, pgStatus.note);

  const memStatus = formatSyncStatus("remote", "memory");
  assert.equal(memStatus.label, "LIVE ARCHIVE · 共享短箋牆");
  assert.equal(memStatus.badgeClass, "is-live");

  const localStatus = formatSyncStatus("local", "local");
  assert.equal(localStatus.label, "LOCAL ARCHIVE · 本機暫存");
  assert.equal(localStatus.badgeClass, "is-local");
  assert.ok(localStatus.note.includes("瀏覽器本地空間"));
});

test("normalizeLetter sanitizes fields, bounds hearts, and derives safe defaults", () => {
  const normalized = normalizeLetter({
    id: "ltr_01",
    to: "yujin",
    toLabel: "致 安俞真",
    author: "Kai",
    date: "2026.12.04",
    createdAt: "2026-12-04T09:00:00.000Z",
    body: "Force 超震撼！",
    hearts: 12.9,
    likedByMe: 1,
    canDelete: 1,
    isSeed: 0
  });

  assert.deepEqual(normalized, {
    id: "ltr_01",
    to: "yujin",
    toLabel: "致 安俞真",
    author: "Kai",
    date: "2026.12.04",
    createdAt: "2026-12-04T09:00:00.000Z",
    body: "Force 超震撼！",
    hearts: 12,
    likedByMe: true,
    canDelete: true,
    isSeed: false
  });

  const fallback = normalizeLetter({
    id: "user-123",
    to: "liz",
    hearts: -8,
    userCreated: true
  });

  assert.equal(fallback.id, "user-123");
  assert.equal(fallback.to, "liz");
  assert.equal(fallback.toLabel, "致 Liz");
  assert.equal(fallback.author, "匿名 DIVE");
  assert.equal(fallback.hearts, 0);
  assert.equal(fallback.likedByMe, false);
  assert.equal(fallback.canDelete, true);
  assert.equal(fallback.isSeed, false);

  const explicitProtected = normalizeLetter({
    id: "seed-1",
    userCreated: true,
    canDelete: false,
    isSeed: true,
    hearts: "not-a-number"
  });
  assert.equal(explicitProtected.hearts, 0);
  assert.equal(explicitProtected.canDelete, false);
  assert.equal(explicitProtected.isSeed, true);

  const empty = normalizeLetter(null);
  assert.equal(empty.to, "OT6");
  assert.equal(empty.toLabel, "致 IVE 全體");
  assert.equal(empty.author, "匿名 DIVE");
  assert.equal(empty.hearts, 0);
});

test("sortAndFilterLocalLetters filters by recipient and sorts by newest or popular without mutating input", () => {
  const sample = [
    {
      id: "seed-1",
      to: "OT6",
      date: "2026.12.01",
      createdAt: "2026-12-01T00:00:00.000Z",
      hearts: 24,
      isSeed: true,
      canDelete: false
    },
    {
      id: "seed-2",
      to: "wonyoung",
      date: "2026.12.02",
      createdAt: "2026-12-02T00:00:00.000Z",
      hearts: 19,
      isSeed: true,
      canDelete: false
    },
    {
      id: "seed-3",
      to: "yujin",
      date: "2026.12.03",
      createdAt: "2026-12-03T00:00:00.000Z",
      hearts: 19,
      isSeed: true,
      canDelete: false
    },
    {
      id: "user-2",
      to: "OT6",
      date: "2026.12.03",
      hearts: 1,
      userCreated: true,
      canDelete: true
    },
    {
      id: "user-1",
      to: "yujin",
      date: "2026.12.03",
      hearts: 30,
      userCreated: true,
      canDelete: true
    }
  ];

  const snapshot = sample.map((item) => ({ ...item }));

  const newestAll = sortAndFilterLocalLetters(sample, "all", "newest");
  assert.deepEqual(
    newestAll.map((n) => n.id),
    ["user-2", "user-1", "seed-3", "seed-2", "seed-1"]
  );

  const popularAll = sortAndFilterLocalLetters(sample, "all", "popular");
  assert.deepEqual(
    popularAll.map((n) => n.id),
    ["user-1", "seed-1", "seed-3", "seed-2", "user-2"]
  );

  const filteredYujinPopular = sortAndFilterLocalLetters(sample, "yujin", "popular");
  assert.deepEqual(
    filteredYujinPopular.map((n) => n.id),
    ["user-1", "seed-3"]
  );

  const filteredOt6Newest = sortAndFilterLocalLetters(sample, "OT6", "newest");
  assert.deepEqual(
    filteredOt6Newest.map((n) => n.id),
    ["user-2", "seed-1"]
  );

  // Input array must remain untouched
  assert.deepEqual(sample, snapshot);

  // Handles invalid inputs safely
  assert.deepEqual(sortAndFilterLocalLetters(null, "all", "newest"), []);
});

test("initLettersWall safely returns null in non-browser environment", () => {
  assert.equal(initLettersWall(), null);
});
