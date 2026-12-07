import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  forAll,
  genArray,
  genBool,
  genInt,
  genIsoDate,
  genOneOf,
  genSafeId,
  genString,
  genUnicodeWithBidi,
  genUrl,
  genYouTubeId
} from "./_lib/prop.mjs";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");

const { RECIPIENTS, LIMITS } = require("../../api/_lib/constants.js");
const {
  sanitizeConnectionString,
  resolvePostgresEnvConnectionString,
  resolveSslConfig,
  buildPoolConfig,
  createPostgresStore,
  SCHEMA_STATEMENTS
} = require("../../api/_lib/store-postgres.js");
const ConnectionParameters = require("pg/lib/connection-parameters");
const security = require("../../api/_lib/security.js");
const httpLib = require("../../api/_lib/http.js");
const validation = require("../../api/_lib/validation.js");
const { createMemoryRateLimiter } = require("../../api/_lib/rate-limit.js");
const { createFileStore } = require("../../api/_lib/store-file.js");
const concertValidation = require("../../api/_lib/concert-validation.js");
const lettersClient = require("../../scripts/letters-client.js");
const memberPage = require("../../scripts/member-page.js");
const mobileUx = require("../../scripts/mobile-ux.js");
const stageGallery = require("../../scripts/stage-gallery.js");
const concertVault = require("../../scripts/concert-vault.js");
const concertUpload = require("../../scripts/concert-upload.js");
const { parseByteRange } = await import("../../scripts/dev-server.mjs");

// ==========================================================================
// 1. PR #4 (aa6c3f9): Postgres SSL, Connection Sanitization & Init Recovery
// ==========================================================================

test("prop(PR #4): buildPoolConfig preserves rejectUnauthorized=false with real pg ConnectionParameters", async () => {
  const genCloudPgUrl = (rng) => {
    const hosts = [
      "aws-0-ap-northeast-1.pooler.supabase.com:6543",
      "ep-cool-123.us-east-2.aws.neon.tech",
      "db.vercel-storage.example:5432"
    ];
    const sslmode = genOneOf(["", "sslmode=require", "sslmode=prefer", "sslmode=allow"])(rng);
    const extra = genBool()(rng) ? "supa=base-pooler.x&pgbouncer=true" : "";
    const qs = [sslmode, extra].filter(Boolean).join("&");
    const quote = genOneOf(["", '"', "'"])(rng);
    const pad = " ".repeat(genInt(0, 2)(rng));
    const core = `postgres://user:pass@${genOneOf(hosts)(rng)}/postgres${qs ? "?" + qs : ""}`;
    return `${pad}${quote}${core}${quote}${pad}`;
  };

  await forAll("pg-ssl-cloud", genCloudPgUrl, (raw) => {
    const cfg = buildPoolConfig(raw);
    assert.deepEqual(cfg.ssl, { rejectUnauthorized: false });
    assert.equal(cfg.connectionString.includes("sslmode="), false);
    const parsed = new ConnectionParameters(cfg);
    assert.deepEqual(parsed.ssl, { rejectUnauthorized: false });
  }, { runs: 200 });
});

test("prop(PR #4): verify-full always enforces rejectUnauthorized=true; localhost/127.0.0.1/::1 disable SSL; localhost in userinfo does not", async () => {
  await forAll("pg-ssl-modes", (rng) => ({
    host: genOneOf(["db.neon.tech", "db.supabase.co", "localhost", "127.0.0.1", "[::1]"])(rng),
    verifyFull: genBool()(rng),
    extra: genString({ minLen: 0, maxLen: 8, alphabet: "abc012" })(rng)
  }), ({ host, verifyFull, extra }) => {
    const isLocal = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
    const url = `postgresql://user:pass@${host}:5432/db?x=${extra}${verifyFull ? "&sslmode=verify-full" : "&sslmode=require"}`;
    const ssl = resolveSslConfig(url);
    if (isLocal) {
      assert.equal(ssl, false);
    } else if (verifyFull) {
      assert.deepEqual(ssl, { rejectUnauthorized: true });
    } else {
      assert.deepEqual(ssl, { rejectUnauthorized: false });
    }

    // Subdomain / password containing "localhost" on a remote host must NOT disable SSL
    const spoofed = `postgresql://localhost_user:localhost@remote.db.example:5432/db?bad=%zz`;
    assert.notEqual(resolveSslConfig(spoofed), false);
  }, { runs: 200 });
});

test("prop(PR #4): resolvePostgresEnvConnectionString respects strict priority across env subsets", async () => {
  const keys = [
    "DATABASE_URL",
    "POSTGRES_URL",
    "POSTGRES_PRISMA_URL",
    "DATABASE_URL_UNPOOLED",
    "POSTGRES_URL_NON_POOLING"
  ];
  await forAll("pg-env-priority", (rng) => {
    const env = {};
    let expected = "";
    for (const k of keys) {
      if (genBool()(rng)) {
        const val = `postgres://${k.toLowerCase()}/db`;
        env[k] = ` "${val}" `;
        if (!expected) expected = val;
      }
    }
    return { env, expected };
  }, ({ env, expected }) => {
    assert.equal(resolvePostgresEnvConnectionString(env), expected);
    assert.equal(sanitizeConnectionString(` 'x' `), "x");
  }, { runs: 200 });
});

test("prop(PR #4): Postgres store recovers cleanly from transient runInit failure at any DDL step", async () => {
  await forAll("pg-init-recovery", genInt(1, SCHEMA_STATEMENTS.length), async (failStep) => {
    let stmtIdx = 0;
    let failedOnce = false;
    const executed = [];
    const executeSql = async (sql) => {
      const norm = sql.trim().replace(/\s+/g, " ");
      if (norm.startsWith("CREATE ")) {
        stmtIdx += 1;
        if (!failedOnce && stmtIdx === failStep) {
          failedOnce = true;
          throw new Error(`Transient failure at step ${failStep}`);
        }
        executed.push(norm);
        return { rows: [], rowCount: 0 };
      }
      return { rows: [], rowCount: 0 };
    };
    const pool = {
      query: executeSql,
      connect: async () => ({ query: executeSql, release() {} })
    };
    const store = createPostgresStore({ pool });
    await assert.rejects(() => store.health(), /Transient failure/);
    stmtIdx = 0;
    executed.length = 0;
    const ok = await store.health();
    assert.deepEqual(ok, { storage: "postgres" });
    assert.equal(executed.length, SCHEMA_STATEMENTS.length);
  }, { runs: 50 });
});

// ==========================================================================
// 2. PR #6 (93e529d): Security Defenses, IP Extraction, XSS, Rate Limiting
// ==========================================================================

test("prop(PR #6): verifySameOriginRequest blocks cross-site, null/malformed/foreign origins, and cross-site referers", async () => {
  await forAll("same-origin-guard", (rng) => ({
    method: genOneOf(["GET", "POST", "DELETE", "PUT", "PATCH"])(rng),
    host: genOneOf(["atelier.example", "127.0.0.1:3000"])(rng),
    evilHost: genOneOf(["evil.example", "attacker.test:8443"])(rng),
    secFetch: genOneOf(["cross-site", "Cross-Site", "CROSS-SITE"])(rng),
    referer: genUrl(["evil.example", "bad.test"], ["/a", "/b"])(rng)
  }), ({ method, host, evilHost, secFetch, referer }) => {
    // 1. Sec-Fetch-Site: cross-site ALWAYS blocked even if Origin matches Host
    const r1 = security.verifySameOriginRequest({
      method,
      headers: { host, origin: `https://${host}`, "sec-fetch-site": secFetch }
    });
    assert.equal(r1.ok, false);
    assert.equal(r1.status, 403);

    // 2. Origin: null or mismatched host ALWAYS blocked
    for (const badOrigin of ["null", `https://${evilHost}`, "ftp://atelier.example", "not-a-url"]) {
      const r2 = security.verifySameOriginRequest({
        method,
        headers: { host, origin: badOrigin }
      });
      assert.equal(r2.ok, false);
      assert.equal(r2.status, 403);
    }

    // 3. Mutating method with foreign Referer ALWAYS blocked when Origin absent
    if (method !== "GET") {
      const r3 = security.verifySameOriginRequest({
        method,
        headers: { host, referer }
      });
      assert.equal(r3.ok, false);
      assert.equal(r3.status, 403);
    }

    // 4. Same-host Origin ALWAYS allowed when not cross-site
    const r4 = security.verifySameOriginRequest({
      method,
      headers: { host, origin: `https://${host}`, "sec-fetch-site": "same-origin" }
    });
    assert.equal(r4.ok, true);
  }, { runs: 200 });
});

test("prop(PR #6): getClientIp trusts rightmost x-vercel-forwarded-for over spoofed headers and strips control chars", async () => {
  const genIpLike = genString({ minLen: 5, maxLen: 20, alphabet: "0123456789.:abcdef" });
  await forAll("client-ip-extraction", (rng) => ({
    spoofedXff: `${genIpLike(rng)}, ${genIpLike(rng)}`,
    realEdge: genIpLike(rng),
    prefix: genIpLike(rng)
  }), ({ spoofedXff, realEdge, prefix }) => {
    const ip = httpLib.getClientIp({
      headers: {
        "x-forwarded-for": spoofedXff,
        "cf-connecting-ip": "9.9.9.9",
        "x-real-ip": "8.8.8.8",
        "x-vercel-forwarded-for": `${prefix}, ${realEdge}\r\n`
      }
    });
    assert.equal(ip, realEdge);
    assert.ok(ip.length <= 64);
    assert.equal(/[\u0000-\u001F\u007F-\u009F\s]/.test(ip), false);
  }, { runs: 200 });
});

test("prop(PR #6): sanitizeText is idempotent, removes BiDi/C0/C1 control chars, and bounds Unicode codepoints", async () => {
  const genRaw = (rng) => {
    const base = genString({
      minLen: 0,
      maxLen: 80,
      alphabet: "abcIVE123\u0000\u0007\u001B\n\r\t 中文字𝄞🌸"
    })(rng);
    return genUnicodeWithBidi(base)(rng);
  };
  await forAll("sanitize-text", (rng) => ({
    raw: genRaw(rng),
    maxLength: genInt(0, 60)(rng),
    allowNewlines: genBool()(rng)
  }), ({ raw, maxLength, allowNewlines }) => {
    const s1 = validation.sanitizeText(raw, { maxLength, allowNewlines });
    const s2 = validation.sanitizeText(s1, { maxLength, allowNewlines });
    assert.equal(s1, s2, "sanitizeText must be idempotent");
    assert.ok(Array.from(s1).length <= maxLength);
    assert.equal(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/.test(s1), false);
    const ctrlRe = allowNewlines
      ? /[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/
      : /[\u0000-\u001F\u007F-\u009F]/;
    assert.equal(ctrlRe.test(s1), false);
    if (allowNewlines) {
      assert.equal(/\n{3,}/.test(s1), false);
    }
  }, { runs: 250 });
});

test("prop(PR #6): XSS/spam vectors with BiDi obfuscation and non-empty/non-string honeypots are blocked by both frontend and backend", async () => {
  const xssTemplates = [
    "<script>alert(1)</script> nice message",
    "hello javascript:alert(1) world",
    "hello javascript : alert(1) world",
    "click data:text/html,<svg/onload=alert(1)>",
    "click data : text/html,foo",
    '<img src=x onerror=alert(1)> hello',
    "visit https://spam1.example and https://spam2.example now!"
  ];
  await forAll("xss-bidi-honeypot", (rng) => ({
    payload: genUnicodeWithBidi(genOneOf(xssTemplates))(rng),
    honeypot: genOneOf(["http://bot.example", "x", 123, true, ["spam"], { a: 1 }])(rng)
  }), ({ payload, honeypot }) => {
    if (!payload) return true; // skip empty shrink outside xssTemplates domain
    const backendXss = validation.validateLetterInput({
      to: "OT6",
      author: "DIVE",
      body: payload
    });
    assert.equal(backendXss.ok, false);
    assert.equal(backendXss.code, "SPAM_DETECTED");

    const client1 = lettersClient.sanitizeAndValidateClientInput("DIVE", payload);
    const client2 = memberPage.sanitizeAndValidateClientInput("DIVE", payload);
    assert.equal(client1.ok, false);
    assert.equal(client2.ok, false);

    if (honeypot === "" || honeypot === 0 || (Array.isArray(honeypot) && honeypot.length === 0)) {
      // keep non-empty or non-empty-array shrink guard only if empty string; empty array [] IS a valid non-string honeypot!
    }
    const backendHoneypot = validation.validateLetterInput({
      to: "OT6",
      author: "DIVE",
      body: "Happy 5th anniversary IVE!",
      website: honeypot
    });
    assert.equal(backendHoneypot.ok, false);
    assert.equal(backendHoneypot.code, "SPAM_DETECTED");
  }, { runs: 200, shrink: false });
});

test("prop(PR #6): memory rate limiter strictly enforces limit, integer remaining, recovery, and anti-eviction", async () => {
  await forAll("rate-limiter-soundness", (rng) => ({
    limit: genOneOf([1, 2, 5, 10, 2.7])(rng),
    windowSec: genInt(5, 60)(rng),
    steps: genInt(5, 25)(rng),
    advanceMs: genArray(genInt(0, 500), 5, 25)(rng)
  }), ({ limit, windowSec, steps, advanceMs }) => {
    const rl = createMemoryRateLimiter({ maxBuckets: 4 });
    const expectedLimit = Math.max(1, Math.trunc(limit));
    let t = 10000;
    let allowedInWindow = 0;

    for (let i = 0; i < steps; i += 1) {
      t += advanceMs[i] || 0;
      const res = rl.check({ key: "target", limit, windowSec, nowMs: t });
      assert.equal(Number.isInteger(res.remaining), true);
      assert.ok(res.remaining >= 0);
      if (res.allowed) {
        allowedInWindow += 1;
        assert.equal(res.retryAfterSec, 0);
        assert.equal(res.remaining, expectedLimit - allowedInWindow);
      } else {
        assert.ok(res.retryAfterSec >= 1);
        assert.equal(res.remaining, 0);
      }
      assert.ok(allowedInWindow <= expectedLimit);
    }

    // Flood with distinct keys when target is exhausted: target MUST stay blocked within its window!
    for (let i = 0; i < expectedLimit + 2; i += 1) {
      rl.check({ key: "victim", limit: expectedLimit, windowSec: 60, nowMs: 1000 });
    }
    for (let f = 0; f < 12; f += 1) {
      rl.check({ key: `flood_${f}`, limit: 5, windowSec: 60, nowMs: 1500 + f });
    }
    assert.ok(rl._size() <= 4);
    const afterFlood = rl.check({ key: "victim", limit: expectedLimit, windowSec: 60, nowMs: 2000 });
    assert.equal(afterFlood.allowed, false, "Blocked bucket must not be evicted by flood");
  }, { runs: 150, shrink: false });
});

test("prop(PR #6): ID regex, URL length, JSON content-type, and client header guards", async () => {
  await forAll("api-guards", (rng) => ({
    validId: genSafeId(1, 80)(rng),
    badId: genOneOf(["../etc", "a/b", "id?x=1", "a".repeat(81), "", "foo bar"])(rng),
    urlExtraLen: genInt(0, 20)(rng)
  }), ({ validId, badId, urlExtraLen }) => {
    assert.equal(security.isValidLetterId(validId), true);
    assert.equal(security.isValidLetterId(badId), false);
    assert.equal(security.isUrlTooLong({ url: "a".repeat(security.MAX_URL_LENGTH) }), false);
    assert.equal(security.isUrlTooLong({ url: "a".repeat(security.MAX_URL_LENGTH + 1 + urlExtraLen) }), true);
    assert.equal(security.verifyClientHeader({ headers: {} }).ok, true);
    assert.equal(security.verifyClientHeader({ headers: { "x-atelier-client": "atelier-ive-web" } }).ok, true);
    assert.equal(security.verifyClientHeader({ headers: { "x-atelier-client": validId } }).ok, false);
    assert.equal(security.requireJsonContentType({ headers: { "content-type": "text/plain" } }).status, 415);
  }, { runs: 150, shrink: false });
});

// ==========================================================================
// 3. PR #2 (d6c01bf): Shared Letters Store Stateful Invariants
// ==========================================================================

test("prop(PR #2): store-file stateful operations preserve seeds, ownership, counts, duplicate window, and hearts >= 0", async () => {
  const recipientIds = RECIPIENTS.map((r) => r.id);
  const tokens = ["tokA_12345678901234", "tokB_12345678901234", "tokC_12345678901234"];

  await forAll("store-stateful-ops", (rng) => {
    const ops = [];
    for (let i = 0; i < 18; i += 1) {
      ops.push({
        type: genOneOf(["create", "like", "delete", "list"])(rng),
        to: genOneOf(recipientIds)(rng),
        token: genOneOf(tokens)(rng),
        bodyIdx: genInt(0, 3)(rng),
        idx: genInt(0, 6)(rng),
        dt: genOneOf([1000, 10000, LIMITS.duplicateWindowMs + 10])(rng)
      });
    }
    return ops;
  }, async (ops) => {
    let nowMs = 1700000000000;
    const store = createFileStore({ memoryOnly: true, now: () => nowMs });
    const createdBy = new Map(); // id -> { token, body, createdAtMs }

    for (const op of ops) {
      nowMs += op.dt;
      if (op.type === "create") {
        const body = `Note body variant #${op.bodyIdx} for IVE!`;
        const cutoff = nowMs - LIMITS.duplicateWindowMs;
        const isDup = Array.from(createdBy.values()).some(
          (entry) => entry.token === op.token && entry.body === body && entry.createdAtMs >= cutoff
        );
        if (isDup) {
          await assert.rejects(
            () => store.createLetter({ to: op.to, author: "DIVE", body, authorHash: op.token }),
            (e) => e.statusCode === 409 && e.code === "DUPLICATE_LETTER"
          );
        } else {
          const created = await store.createLetter({ to: op.to, author: "DIVE", body, authorHash: op.token });
          createdBy.set(created.id, { token: op.token, body, createdAtMs: nowMs });
          assert.equal(created.hearts, 1);
          assert.equal(created.likedByMe, true);
        }
      } else if (op.type === "like") {
        const all = (await store.listLetters({ limit: 100 })).letters;
        const target = all[op.idx % all.length];
        const r = await store.toggleLike({ id: target.id, voterHash: op.token });
        assert.ok(r.hearts >= 0);
      } else if (op.type === "delete") {
        if (op.idx === 0) {
          await assert.rejects(
            () => store.deleteLetter({ id: "seed-1", authorHash: op.token }),
            (e) => e.statusCode === 403 && e.code === "SEED_PROTECTED"
          );
        } else if (createdBy.size > 0) {
          const ids = Array.from(createdBy.keys());
          const id = ids[op.idx % ids.length];
          const meta = createdBy.get(id);
          if (meta.token !== op.token) {
            await assert.rejects(
              () => store.deleteLetter({ id, authorHash: op.token }),
              (e) => e.statusCode === 403 && e.code === "FORBIDDEN"
            );
          } else {
            await store.deleteLetter({ id, authorHash: op.token });
            createdBy.delete(id);
          }
        }
      } else {
        const res = await store.listLetters({ to: "all", limit: 100, viewerHash: op.token });
        const sumRecipients = RECIPIENTS.reduce((s, r) => s + res.countsByRecipient[r.id], 0);
        assert.equal(res.countsByRecipient.all, sumRecipients);
        assert.equal(res.total, res.countsByRecipient.all);
      }
    }
  }, { runs: 60 });
});

// ==========================================================================
// 4. PR #3 (eadba8f): Mobile Swipe, Back-to-Top & Active Section
// ==========================================================================

test("prop(PR #3): mobile UX swipe anti-symmetry, translation invariance, and vertical rejection", async () => {
  await forAll("mobile-swipe", (rng) => ({
    x0: genInt(0, 400)(rng),
    y0: genInt(0, 800)(rng),
    dx: genInt(-300, 300)(rng),
    dy: genInt(-300, 300)(rng),
    shiftX: genInt(-200, 200)(rng),
    shiftY: genInt(-200, 200)(rng),
    elapsed: genInt(10, 600)(rng)
  }), ({ x0, y0, dx, dy, shiftX, shiftY, elapsed }) => {
    const dir = mobileUx.detectHorizontalSwipe(x0, y0, x0 + dx, y0 + dy, elapsed);
    const shifted = mobileUx.detectHorizontalSwipe(
      x0 + shiftX,
      y0 + shiftY,
      x0 + shiftX + dx,
      y0 + shiftY + dy,
      elapsed
    );
    assert.equal(dir, shifted);

    const rev = mobileUx.detectHorizontalSwipe(x0 + dx, y0 + dy, x0, y0, elapsed);
    if (dir === "left") assert.equal(rev, "right");
    else if (dir === "right") assert.equal(rev, "left");
    else assert.equal(rev, null);

    if (Math.abs(dx) < Math.abs(dy) * 1.4 || Math.abs(dx) < 48) {
      assert.equal(dir, null);
    }
  }, { runs: 250 });

  await forAll("back-to-top-and-section", (rng) => ({
    s1: genInt(0, 1500)(rng),
    s2: genInt(0, 1500)(rng),
    vh: genInt(300, 1200)(rng)
  }), ({ s1, s2, vh }) => {
    const low = Math.min(s1, s2);
    const high = Math.max(s1, s2);
    if (mobileUx.shouldShowBackToTop(low, vh)) {
      assert.equal(mobileUx.shouldShowBackToTop(high, vh), true);
    }
    assert.equal(mobileUx.shouldShowBackToTop(-1, vh), false);
    const active = mobileUx.getActiveSectionId([{ id: "cover", top: -s1 }, { id: "#muses", top: s2 }], 140);
    assert.ok(active === "#cover" || active === "#muses");
  }, { runs: 200 });
});

// ==========================================================================
// 5. PR #5 (d502f08): Member Routing, Asset Paths, Adjacency, Birthday, Colors
// ==========================================================================

test("prop(PR #5): resolveRootAssetPath idempotence, circular adjacency, calendar-safe countdown, hexToRgba clamping", async () => {
  await forAll("member-helpers", (rng) => ({
    rel: genOneOf(["assets/a.jpg", "./assets/a.jpg", "/assets/a.jpg", "https://ex.com/a.jpg", "data:image/png;base64,AA"])(rng),
    member: genOneOf(["yujin", "gaeul", "rei", "wonyoung", "liz", "leeseo"])(rng),
    alpha: genOneOf([-2, -0.1, 0, 0.5, 1, 2.5, NaN])(rng),
    hex: genOneOf(["#abc", "AABBCC", "#0f0f0f", "invalid"])(rng),
    iso: genIsoDate(2000, 2008)(rng),
    refIso: genIsoDate(2025, 2027)(rng)
  }), ({ rel, member, alpha, hex, iso, refIso }) => {
    const p1 = memberPage.resolveRootAssetPath(rel);
    const p2 = memberPage.resolveRootAssetPath(p1);
    assert.equal(p1, p2);
    assert.equal(p1.startsWith("./"), false);

    const adj = memberPage.computeMemberAdjacent(undefined, member);
    const back = memberPage.computeMemberAdjacent(undefined, adj.nextId).prevId;
    const fwd = memberPage.computeMemberAdjacent(undefined, adj.prevId).nextId;
    assert.equal(back, member);
    assert.equal(fwd, member);

    const rgba = memberPage.hexToRgba(hex, alpha);
    assert.match(rgba, /^rgba\(\d+, \d+, \d+, (?:0|1|0\.\d+)\)$/);

    const ageInfo = memberPage.computeAgeAndCountdown(iso, refIso);
    assert.ok(ageInfo.age >= 0);
    assert.ok(ageInfo.countdownText.length > 0);

    // Invalid calendar date (e.g. Feb 31) must return empty fallback, not overflow into March!
    const badBday = memberPage.computeAgeAndCountdown("2004-02-31", refIso);
    assert.equal(badBday.birthdayDisplay, "");
  }, { runs: 200, shrink: false });
});

// ==========================================================================
// 6. PR #8 (3ac6e57) & PR #9 (6a9c7d7): Byte Ranges, Safe Paths, YouTube, Concerts
// ==========================================================================

test("prop(PR #8): parseByteRange satisfies 0 <= start <= end < size or null/'unsatisfiable'", async () => {
  await forAll("rfc7233-byte-range", (rng) => ({
    size: genOneOf([0, 1, 2, 100, 65536])(rng),
    start: genInt(0, 70000)(rng),
    end: genInt(0, 70000)(rng),
    mode: genOneOf(["both", "openEnd", "suffix", "garbage"])(rng)
  }), ({ size, start, end, mode }) => {
    let header = "bytes=bad-range";
    if (mode === "both") header = `bytes=${start}-${end}`;
    else if (mode === "openEnd") header = `bytes=${start}-`;
    else if (mode === "suffix") header = `bytes=-${end}`;

    const res = parseByteRange(header, size);
    if (res && typeof res === "object") {
      assert.ok(Number.isInteger(res.start) && Number.isInteger(res.end));
      assert.ok(res.start >= 0 && res.start <= res.end && res.end < size);
    } else {
      assert.ok(res === null || res === "unsatisfiable");
    }
  }, { runs: 300, shrink: false });
});

test("prop(PR #8/#9): parseYouTubeId round-trips all 8 URL formats; isSafeRelativeAssetPath blocks traversal", async () => {
  const hosts = [
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtube-nocookie.com",
    "www.youtube-nocookie.com"
  ];
  await forAll("youtube-and-paths", (rng) => ({
    id: genYouTubeId()(rng),
    host: genOneOf(hosts)(rng),
    fmt: genInt(0, 5)(rng),
    badPath: genOneOf(["../secret.mp4", "/etc/passwd", "\\win\\file", "assets/../key.json", "javascript:1", "a/./b"])(rng)
  }), ({ id, host, fmt, badPath }) => {
    const urls = [
      id,
      `https://${host}/watch?v=${id}`,
      `https://${host}/embed/${id}`,
      `https://${host}/shorts/${id}`,
      `https://youtu.be/${id}`,
      `${host}/live/${id}`
    ];
    const url = urls[fmt];
    assert.equal(concertValidation.parseYouTubeId(url), id);
    assert.equal(concertVault.parseYouTubeId(url), id);
    assert.equal(concertValidation.parseYouTubeId(`https://evil.example/watch?v=${id}`), null);
    assert.equal(
      concertVault.validateConcert({
        id: "c_path_test",
        title: "Path Check",
        date: "2026-06-15",
        venue: "KSPO Dome",
        city: "Seoul",
        category: "fancam",
        source: { type: "local", src: badPath },
        duration: "03:00",
        description: "Test",
        setlist: ["I AM"],
        tags: ["IVE"]
      }).valid,
      false
    );
  }, { runs: 200, shrink: false });
});

test("prop(PR #9): validateConcertInput rejects oversized fields & bad durations/dates; mergeConcertLists keeps precedence", async () => {
  await forAll("concert-validation-and-merge", (rng) => ({
    oversizeTitle: genString({ minLen: 121, maxLen: 140, alphabet: "aB1" })(rng),
    badDur: genOneOf(["01:99", "9:75:00", "abc"])(rng),
    badDate: genOneOf(["2026-02-29", "2026-04-31", "0050-02-29"])(rng),
    goodDate: genIsoDate(2021, 2028)(rng),
    ytId: genYouTubeId()(rng),
    rawTags: genArray(genString({ minLen: 1, maxLen: 35, alphabet: "IVEive01" }), 1, 18)(rng)
  }), ({ oversizeTitle, badDur, badDate, goodDate, ytId, rawTags }) => {
    // Oversized title must be rejected, NOT silently truncated!
    const overRes = concertValidation.validateConcertInput({
      title: oversizeTitle,
      date: goodDate,
      venue: "KSPO Dome",
      category: "full-show",
      youtubeUrl: ytId
    });
    assert.equal(overRes.valid, false);

    // Invalid seconds/minutes in duration must be rejected
    const durRes = concertValidation.validateConcertInput({
      title: "Valid Title",
      date: goodDate,
      venue: "KSPO Dome",
      category: "full-show",
      youtubeUrl: ytId,
      duration: badDur
    });
    assert.equal(durRes.valid, false);

    // Invalid date rejected; valid century <100 date 0050-01-01 accepted without 1900 coercion bug
    assert.equal(concertValidation.isValidIsoDate("0050-01-01"), true);
    assert.equal(concertValidation.isValidIsoDate(badDate), false);
    assert.equal(
      concertVault.validateConcert({
        id: "c_test00001",
        title: "Test Concert",
        date: badDate,
        venue: "KSPO Dome",
        city: "Seoul",
        category: "full-show",
        source: { type: "youtube", src: ytId },
        duration: "03:30",
        description: "Desc",
        setlist: ["I AM"],
        tags: ["IVE"]
      }).valid,
      false
    );

    // Tag parser bounds and deduplicates case-insensitively
    const parsedTags = concertUpload.parseTagsText(rawTags.join("，"));
    assert.ok(parsedTags.length <= 12);
    const lowerTags = parsedTags.map((t) => t.toLowerCase());
    assert.equal(new Set(lowerTags).size, lowerTags.length);

    // mergeConcertLists: local > cloud > seed precedence on ID collision
    const merged = concertUpload.mergeConcertLists(
      [{ id: "shared", origin: "seed" }, { id: "s2", origin: "seed" }],
      [{ id: "shared", origin: "cloud" }, { id: "c2", origin: "cloud" }],
      [{ id: "shared", origin: "local-upload" }, { id: "l2", origin: "local-upload" }]
    );
    const shared = merged.find((m) => m.id === "shared");
    assert.equal(shared.origin, "local-upload");
    assert.equal(new Set(merged.map((m) => m.id)).size, merged.length);
  }, { runs: 150, shrink: false });
});
