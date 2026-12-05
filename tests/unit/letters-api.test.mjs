import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const require = createRequire(import.meta.url);

const { resetStore } = require("../../api/_lib/store.js");
const { createAppServer } = require("../../scripts/dev-server.mjs");

const TOKEN_OWNER = "dive_owner_token_0123456789abcdef";
const TOKEN_OTHER = "dive_other_token_fedcba9876543210";
const TOKEN_VALIDATION = "dive_validation_token_112233445566";
const TOKEN_RATE_LIMIT = "dive_ratelimit_token_998877665544";

describe("ATELIER IVE Shared Letters HTTP API", () => {
  let server;
  let baseUrl;
  let tempDir;
  let savedEnv;
  let createdLetterId;

  before(async () => {
    savedEnv = {
      DATABASE_URL: process.env.DATABASE_URL,
      POSTGRES_URL: process.env.POSTGRES_URL,
      ATELIER_DATA_FILE: process.env.ATELIER_DATA_FILE,
      ATELIER_RATE_LIMIT_POST_MAX: process.env.ATELIER_RATE_LIMIT_POST_MAX,
      ATELIER_RATE_LIMIT_POST_WINDOW_SEC: process.env.ATELIER_RATE_LIMIT_POST_WINDOW_SEC
    };

    delete process.env.DATABASE_URL;
    delete process.env.POSTGRES_URL;
    delete process.env.ATELIER_RATE_LIMIT_POST_MAX;
    delete process.env.ATELIER_RATE_LIMIT_POST_WINDOW_SEC;

    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "atelier-ive-api-test-"));
    process.env.ATELIER_DATA_FILE = path.join(tempDir, "letters.json");

    resetStore();

    server = createAppServer();
    await new Promise((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) {
      if (typeof server.closeAllConnections === "function") {
        server.closeAllConnections();
      }
      await new Promise((resolve) => server.close(resolve));
    }

    resetStore();

    for (const [key, val] of Object.entries(savedEnv || {})) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }

    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("GET /api/health returns 200 with standard security headers", async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.match(res.headers.get("content-type") || "", /application\/json/i);

    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.service, "atelier-ive-letters-api");
    assert.equal(data.storage, "file");
    assert.ok(typeof data.timestamp === "string" && data.timestamp.length > 0);
  });

  it("GET /api/letters returns 4 seeds and supports filtering, sorting, and pagination", async () => {
    const allRes = await fetch(`${baseUrl}/api/letters`);
    assert.equal(allRes.status, 200);
    assert.equal(allRes.headers.get("cache-control"), "no-store");

    const allData = await allRes.json();
    assert.equal(allData.ok, true);
    assert.equal(allData.storage, "file");
    assert.equal(allData.total, 4);
    assert.equal(allData.hasMore, false);
    assert.equal(allData.letters.length, 4);
    assert.equal(allData.countsByRecipient.all, 4);
    assert.equal(allData.countsByRecipient.OT6, 1);
    assert.equal(allData.countsByRecipient.wonyoung, 1);
    assert.equal(allData.countsByRecipient.yujin, 1);
    assert.equal(allData.countsByRecipient.liz, 1);

    // Default / newest order: seed-4 (12-03T01:00) -> seed-3 -> seed-2 -> seed-1
    assert.deepEqual(
      allData.letters.map((item) => item.id),
      ["seed-4", "seed-3", "seed-2", "seed-1"]
    );
    for (const letter of allData.letters) {
      assert.equal("authorHash" in letter, false);
      assert.equal(letter.canDelete, false);
      assert.equal(letter.likedByMe, false);
      assert.equal(letter.isSeed, true);
    }

    // Popular sort: 24 -> 19 -> 16 -> 14
    const popRes = await fetch(`${baseUrl}/api/letters?sort=popular`);
    assert.equal(popRes.status, 200);
    const popData = await popRes.json();
    assert.deepEqual(
      popData.letters.map((item) => item.id),
      ["seed-1", "seed-2", "seed-3", "seed-4"]
    );

    // Filter by recipient
    const filterRes = await fetch(`${baseUrl}/api/letters?to=wonyoung`);
    assert.equal(filterRes.status, 200);
    const filterData = await filterRes.json();
    assert.equal(filterData.total, 1);
    assert.equal(filterData.letters.length, 1);
    assert.equal(filterData.letters[0].id, "seed-2");
    assert.equal(filterData.countsByRecipient.all, 4);

    // Pagination: limit=2 & offset=0, then offset=2
    const page1Res = await fetch(`${baseUrl}/api/letters?sort=popular&limit=2&offset=0`);
    assert.equal(page1Res.status, 200);
    const page1 = await page1Res.json();
    assert.equal(page1.total, 4);
    assert.equal(page1.hasMore, true);
    assert.deepEqual(
      page1.letters.map((item) => item.id),
      ["seed-1", "seed-2"]
    );

    const page2Res = await fetch(`${baseUrl}/api/letters?sort=popular&limit=2&offset=2`);
    assert.equal(page2Res.status, 200);
    const page2 = await page2Res.json();
    assert.equal(page2.total, 4);
    assert.equal(page2.hasMore, false);
    assert.deepEqual(
      page2.letters.map((item) => item.id),
      ["seed-3", "seed-4"]
    );
  });

  it("POST /api/letters validates tokens, inputs, honeypot, duplicates, and creates letters", async () => {
    // 400 missing token
    const missingTokenRes = await fetch(`${baseUrl}/api/letters`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: "OT6",
        author: "Tester",
        body: "五週年快樂，永遠支持 IVE！",
        website: ""
      })
    });
    assert.equal(missingTokenRes.status, 400);
    const missingTokenData = await missingTokenRes.json();
    assert.equal(missingTokenData.ok, false);
    assert.equal(missingTokenData.error.code, "INVALID_TOKEN");

    // 400 invalid token format
    const invalidTokenRes = await fetch(`${baseUrl}/api/letters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Atelier-Device-Token": "too-short!"
      },
      body: JSON.stringify({
        to: "OT6",
        author: "Tester",
        body: "五週年快樂，永遠支持 IVE！",
        website: ""
      })
    });
    assert.equal(invalidTokenRes.status, 400);
    const invalidTokenData = await invalidTokenRes.json();
    assert.equal(invalidTokenData.ok, false);
    assert.equal(invalidTokenData.error.code, "INVALID_TOKEN");

    // 400 malformed JSON
    const badJsonRes = await fetch(`${baseUrl}/api/letters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Atelier-Device-Token": TOKEN_VALIDATION
      },
      body: "{bad-json"
    });
    assert.equal(badJsonRes.status, 400);
    const badJsonData = await badJsonRes.json();
    assert.equal(badJsonData.ok, false);
    assert.equal(badJsonData.error.code, "INVALID_JSON");

    // 400 invalid body (too short)
    const shortBodyRes = await fetch(`${baseUrl}/api/letters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Atelier-Device-Token": TOKEN_VALIDATION
      },
      body: JSON.stringify({
        to: "OT6",
        author: "Tester",
        body: "hi",
        website: ""
      })
    });
    assert.equal(shortBodyRes.status, 400);
    const shortBodyData = await shortBodyRes.json();
    assert.equal(shortBodyData.ok, false);
    assert.equal(shortBodyData.error.code, "VALIDATION_ERROR");

    // 400 invalid recipient
    const badRecipientRes = await fetch(`${baseUrl}/api/letters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Atelier-Device-Token": TOKEN_VALIDATION
      },
      body: JSON.stringify({
        to: "unknown-member",
        author: "Tester",
        body: "給不存在的成員測試訊息內容",
        website: ""
      })
    });
    assert.equal(badRecipientRes.status, 400);
    const badRecipientData = await badRecipientRes.json();
    assert.equal(badRecipientData.ok, false);
    assert.equal(badRecipientData.error.code, "VALIDATION_ERROR");

    // 400 honeypot triggered -> SPAM_DETECTED
    const spamRes = await fetch(`${baseUrl}/api/letters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Atelier-Device-Token": TOKEN_VALIDATION
      },
      body: JSON.stringify({
        to: "OT6",
        author: "Bot",
        body: "這是一則觸發蜜罐欄位的測試短箋",
        website: "https://spam.example"
      })
    });
    assert.equal(spamRes.status, 400);
    const spamData = await spamRes.json();
    assert.equal(spamData.ok, false);
    assert.equal(spamData.error.code, "SPAM_DETECTED");

    // 201 create valid letter
    const letterBody = "從出道曲到五週年巡演，每次聽見你們的歌聲都充滿力量！";
    const createRes = await fetch(`${baseUrl}/api/letters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Atelier-Device-Token": TOKEN_OWNER
      },
      body: JSON.stringify({
        to: "rei",
        author: "Ribbon DIVE",
        body: letterBody,
        website: ""
      })
    });
    assert.equal(createRes.status, 201);
    const createData = await createRes.json();
    assert.equal(createData.ok, true);
    assert.ok(createData.letter);
    assert.equal(createData.letter.to, "rei");
    assert.equal(createData.letter.toLabel, "致 直井怜");
    assert.equal(createData.letter.author, "Ribbon DIVE");
    assert.equal(createData.letter.body, letterBody);
    assert.equal(createData.letter.hearts, 1);
    assert.equal(createData.letter.likedByMe, true);
    assert.equal(createData.letter.canDelete, true);
    assert.equal(createData.letter.isSeed, false);
    assert.equal("authorHash" in createData.letter, false);

    createdLetterId = createData.letter.id;

    // 409 duplicate letter within window
    const dupRes = await fetch(`${baseUrl}/api/letters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Atelier-Device-Token": TOKEN_OWNER
      },
      body: JSON.stringify({
        to: "rei",
        author: "Ribbon DIVE",
        body: letterBody,
        website: ""
      })
    });
    assert.equal(dupRes.status, 409);
    const dupData = await dupRes.json();
    assert.equal(dupData.ok, false);
    assert.equal(dupData.error.code, "DUPLICATE_LETTER");
  });

  it("POST /api/letters/:id/like toggles hearts per distinct token and returns 404 for unknown id", async () => {
    assert.ok(createdLetterId, "createdLetterId must exist from previous test");

    // Other token likes -> hearts becomes 2
    const likeOther = await fetch(`${baseUrl}/api/letters/${encodeURIComponent(createdLetterId)}/like`, {
      method: "POST",
      headers: { "X-Atelier-Device-Token": TOKEN_OTHER }
    });
    assert.equal(likeOther.status, 200);
    const likeOtherData = await likeOther.json();
    assert.deepEqual(likeOtherData, {
      ok: true,
      id: createdLetterId,
      liked: true,
      hearts: 2
    });

    // Verify viewer flags via GET /api/letters for both tokens
    const ownerViewRes = await fetch(`${baseUrl}/api/letters?to=rei`, {
      headers: { "X-Atelier-Device-Token": TOKEN_OWNER }
    });
    const ownerView = await ownerViewRes.json();
    assert.equal(ownerView.letters[0].hearts, 2);
    assert.equal(ownerView.letters[0].likedByMe, true);
    assert.equal(ownerView.letters[0].canDelete, true);

    const otherViewRes = await fetch(`${baseUrl}/api/letters?to=rei`, {
      headers: { "X-Atelier-Device-Token": TOKEN_OTHER }
    });
    const otherView = await otherViewRes.json();
    assert.equal(otherView.letters[0].hearts, 2);
    assert.equal(otherView.letters[0].likedByMe, true);
    assert.equal(otherView.letters[0].canDelete, false);

    // Other token unlikes -> hearts becomes 1
    const unlikeOther = await fetch(`${baseUrl}/api/letters/${encodeURIComponent(createdLetterId)}/like`, {
      method: "POST",
      headers: { "X-Atelier-Device-Token": TOKEN_OTHER }
    });
    assert.equal(unlikeOther.status, 200);
    const unlikeOtherData = await unlikeOther.json();
    assert.deepEqual(unlikeOtherData, {
      ok: true,
      id: createdLetterId,
      liked: false,
      hearts: 1
    });

    // Owner unlikes -> hearts becomes 0
    const unlikeOwner = await fetch(`${baseUrl}/api/letters/${encodeURIComponent(createdLetterId)}/like`, {
      method: "POST",
      headers: { "X-Atelier-Device-Token": TOKEN_OWNER }
    });
    assert.equal(unlikeOwner.status, 200);
    const unlikeOwnerData = await unlikeOwner.json();
    assert.deepEqual(unlikeOwnerData, {
      ok: true,
      id: createdLetterId,
      liked: false,
      hearts: 0
    });

    // 404 unknown id
    const unknownRes = await fetch(`${baseUrl}/api/letters/ltr_does_not_exist/like`, {
      method: "POST",
      headers: { "X-Atelier-Device-Token": TOKEN_OTHER }
    });
    assert.equal(unknownRes.status, 404);
    const unknownData = await unknownRes.json();
    assert.equal(unknownData.ok, false);
    assert.equal(unknownData.error.code, "LETTER_NOT_FOUND");
  });

  it("DELETE /api/letters/:id enforces ownership and seed protection, then returns 404 after deletion", async () => {
    assert.ok(createdLetterId, "createdLetterId must exist from previous test");

    // 403 wrong token
    const forbiddenRes = await fetch(`${baseUrl}/api/letters/${encodeURIComponent(createdLetterId)}`, {
      method: "DELETE",
      headers: { "X-Atelier-Device-Token": TOKEN_OTHER }
    });
    assert.equal(forbiddenRes.status, 403);
    const forbiddenData = await forbiddenRes.json();
    assert.equal(forbiddenData.ok, false);
    assert.equal(forbiddenData.error.code, "FORBIDDEN");

    // 403 seed protection
    const seedRes = await fetch(`${baseUrl}/api/letters/seed-1`, {
      method: "DELETE",
      headers: { "X-Atelier-Device-Token": TOKEN_OWNER }
    });
    assert.equal(seedRes.status, 403);
    const seedData = await seedRes.json();
    assert.equal(seedData.ok, false);
    assert.equal(seedData.error.code, "SEED_PROTECTED");

    // 200 owner deletes letter
    const deleteRes = await fetch(`${baseUrl}/api/letters/${encodeURIComponent(createdLetterId)}`, {
      method: "DELETE",
      headers: { "X-Atelier-Device-Token": TOKEN_OWNER }
    });
    assert.equal(deleteRes.status, 200);
    const deleteData = await deleteRes.json();
    assert.deepEqual(deleteData, {
      ok: true,
      deletedId: createdLetterId
    });

    // 404 after deletion
    const afterDeleteRes = await fetch(`${baseUrl}/api/letters/${encodeURIComponent(createdLetterId)}`, {
      method: "DELETE",
      headers: { "X-Atelier-Device-Token": TOKEN_OWNER }
    });
    assert.equal(afterDeleteRes.status, 404);
    const afterDeleteData = await afterDeleteRes.json();
    assert.equal(afterDeleteData.ok, false);
    assert.equal(afterDeleteData.error.code, "LETTER_NOT_FOUND");
  });

  it("enforces 429 rate limiting when ATELIER_RATE_LIMIT_POST_MAX=2", async () => {
    const prevMax = process.env.ATELIER_RATE_LIMIT_POST_MAX;
    process.env.ATELIER_RATE_LIMIT_POST_MAX = "2";

    try {
      const postOne = await fetch(`${baseUrl}/api/letters`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Atelier-Device-Token": TOKEN_RATE_LIMIT
        },
        body: JSON.stringify({
          to: "gaeul",
          author: "Rate Tester",
          body: "第一則頻率限制測試短箋，獻給秋天姐姐。",
          website: ""
        })
      });
      assert.equal(postOne.status, 201);

      const postTwo = await fetch(`${baseUrl}/api/letters`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Atelier-Device-Token": TOKEN_RATE_LIMIT
        },
        body: JSON.stringify({
          to: "leeseo",
          author: "Rate Tester",
          body: "第二則頻率限制測試短箋，獻給忙內李賢瑞。",
          website: ""
        })
      });
      assert.equal(postTwo.status, 201);

      const postThree = await fetch(`${baseUrl}/api/letters`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Atelier-Device-Token": TOKEN_RATE_LIMIT
        },
        body: JSON.stringify({
          to: "OT6",
          author: "Rate Tester",
          body: "第三則頻率限制測試短箋，應該被 429 擋下。",
          website: ""
        })
      });
      assert.equal(postThree.status, 429);
      const retryAfter = Number(postThree.headers.get("retry-after"));
      assert.ok(Number.isFinite(retryAfter) && retryAfter >= 1);

      const rateData = await postThree.json();
      assert.equal(rateData.ok, false);
      assert.equal(rateData.error.code, "RATE_LIMITED");
    } finally {
      if (prevMax === undefined) {
        delete process.env.ATELIER_RATE_LIMIT_POST_MAX;
      } else {
        process.env.ATELIER_RATE_LIMIT_POST_MAX = prevMax;
      }
    }
  });

  it("returns 405 with Allow header on unsupported methods and 204 on OPTIONS", async () => {
    const putLetters = await fetch(`${baseUrl}/api/letters`, { method: "PUT" });
    assert.equal(putLetters.status, 405);
    assert.ok((putLetters.headers.get("allow") || "").includes("GET"));
    assert.ok((putLetters.headers.get("allow") || "").includes("POST"));
    const putData = await putLetters.json();
    assert.equal(putData.ok, false);
    assert.equal(putData.error.code, "METHOD_NOT_ALLOWED");

    const getSeedById = await fetch(`${baseUrl}/api/letters/seed-1`, { method: "GET" });
    assert.equal(getSeedById.status, 405);
    assert.ok((getSeedById.headers.get("allow") || "").includes("DELETE"));
    const getSeedData = await getSeedById.json();
    assert.equal(getSeedData.ok, false);
    assert.equal(getSeedData.error.code, "METHOD_NOT_ALLOWED");

    const optionsRes = await fetch(`${baseUrl}/api/letters`, { method: "OPTIONS" });
    assert.equal(optionsRes.status, 204);
    assert.ok((optionsRes.headers.get("allow") || "").includes("POST"));
  });

  it("blocks static access to private backend files, dotfiles, and .mjs scripts while serving public assets", async () => {
    const blockedPaths = [
      "/api/_lib/store.js",
      "/.env.example",
      "/scripts/dev-server.mjs",
      "/package.json",
      "/tests/unit/letters-api.test.mjs",
      "/scripts/%2e%2e/.env.example"
    ];

    for (const p of blockedPaths) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 404, `Expected 404 for blocked path ${p}, got ${res.status}`);
    }

    const unknownApiRes = await fetch(`${baseUrl}/api/non-existent`);
    assert.equal(unknownApiRes.status, 404);
    const unknownApiData = await unknownApiRes.json();
    assert.equal(unknownApiData.ok, false);
    assert.equal(unknownApiData.error.code, "NOT_FOUND");

    const homeRes = await fetch(`${baseUrl}/`);
    assert.equal(homeRes.status, 200);
    assert.match(homeRes.headers.get("content-type") || "", /text\/html/i);
    assert.equal(homeRes.headers.get("cache-control"), "no-store");

    const cssRes = await fetch(`${baseUrl}/styles/main.css`);
    assert.equal(cssRes.status, 200);
    assert.match(cssRes.headers.get("content-type") || "", /text\/css/i);

    const jsRes = await fetch(`${baseUrl}/scripts/data.js`);
    assert.equal(jsRes.status, 200);
    assert.match(jsRes.headers.get("content-type") || "", /application\/javascript/i);
  });
});
