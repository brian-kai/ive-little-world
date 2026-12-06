import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const require = createRequire(import.meta.url);

const concertValidation = require("../../api/_lib/concert-validation.js");
const { resetStore } = require("../../api/_lib/store.js");
const { createAppServer } = require("../../scripts/dev-server.mjs");

const TOKEN_OWNER = "concert_owner_token_0123456789abcdef";
const TOKEN_OTHER = "concert_other_token_fedcba9876543210";

describe("ATELIER IVE Concert Vault API & Validation", () => {
  let server;
  let baseUrl;
  let tempDir;
  let savedEnv;
  let createdConcertId;

  before(async () => {
    savedEnv = {
      DATABASE_URL: process.env.DATABASE_URL,
      POSTGRES_URL: process.env.POSTGRES_URL,
      ATELIER_DATA_FILE: process.env.ATELIER_DATA_FILE
    };

    delete process.env.DATABASE_URL;
    delete process.env.POSTGRES_URL;

    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "atelier-ive-concert-test-"));
    process.env.ATELIER_DATA_FILE = path.join(tempDir, "concerts.json");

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

  it("parseYouTubeId parses valid YouTube URLs and IDs and rejects invalid ones", () => {
    const validId = "dQw4w9WgXcQ";
    assert.equal(concertValidation.parseYouTubeId(validId), validId);
    assert.equal(concertValidation.parseYouTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), validId);
    assert.equal(concertValidation.parseYouTubeId("https://youtu.be/dQw4w9WgXcQ"), validId);
    assert.equal(concertValidation.parseYouTubeId("https://www.youtube.com/embed/dQw4w9WgXcQ"), validId);
    assert.equal(concertValidation.parseYouTubeId("https://www.youtube.com/shorts/dQw4w9WgXcQ"), validId);
    assert.equal(concertValidation.parseYouTubeId("https://music.youtube.com/watch?v=dQw4w9WgXcQ"), validId);

    for (const invalid of [
      "",
      null,
      undefined,
      123,
      "short",
      "https://evil.example/watch?v=dQw4w9WgXcQ",
      "https://www.youtube.com/watch?v=invalid",
      "javascript:alert(1)"
    ]) {
      assert.equal(concertValidation.parseYouTubeId(invalid), null);
    }
  });

  it("validateConcertInput validates required fields, dates, categories, setlists, tags, and blocks XSS", () => {
    // Valid input
    const res = concertValidation.validateConcertInput({
      title: "  IVE The 1st World Tour 'SHOW WHAT I HAVE' in Seoul  ",
      subtitle: "Day 1 Full Live Concert",
      date: "2023-10-07",
      venue: "Jamsil Indoor Stadium",
      city: "Seoul",
      category: "full-show",
      youtubeUrl: "https://youtu.be/dQw4w9WgXcQ",
      duration: "2:15:30",
      description: "Amazing opening night performance.",
      setlist: ["I AM", "Baddie", "Kitsch"],
      tags: ["IVE", "WorldTour", "Seoul"]
    });
    assert.equal(res.valid, true);
    assert.equal(res.data.title, "IVE The 1st World Tour 'SHOW WHAT I HAVE' in Seoul");
    assert.equal(res.data.category, "full-show");
    assert.equal(res.data.youtubeId, "dQw4w9WgXcQ");
    assert.deepEqual(res.data.setlist, ["I AM", "Baddie", "Kitsch"]);

    // Invalid category
    const badCat = concertValidation.validateConcertInput({
      title: "Concert",
      date: "2023-10-07",
      venue: "Arena",
      category: "unknown-category",
      youtubeUrl: "dQw4w9WgXcQ"
    });
    assert.equal(badCat.valid, false);

    // Invalid date
    const badDate = concertValidation.validateConcertInput({
      title: "Concert",
      date: "2023-02-30",
      venue: "Arena",
      category: "full-show",
      youtubeUrl: "dQw4w9WgXcQ"
    });
    assert.equal(badDate.valid, false);

    // XSS injection
    const xss = concertValidation.validateConcertInput({
      title: "<script>alert(1)</script> Concert",
      date: "2023-10-07",
      venue: "Arena",
      category: "full-show",
      youtubeUrl: "dQw4w9WgXcQ"
    });
    assert.equal(xss.valid, false);
  });

  it("GET / returns static page with CSP media-src blob header and GET /api/concerts returns empty list", async () => {
    const pageRes = await fetch(`${baseUrl}/`);
    assert.equal(pageRes.status, 200);
    const csp = pageRes.headers.get("content-security-policy") || "";
    assert.ok(csp.includes("media-src 'self' blob:"), `Expected CSP media-src 'self' blob:, got ${csp}`);

    const res = await fetch(`${baseUrl}/api/concerts`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.total, 0);
    assert.deepEqual(data.concerts, []);
  });

  it("POST /api/concerts validates input and creates a cloud concert", async () => {
    // 400 missing token
    const noTokenRes = await fetch(`${baseUrl}/api/concerts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "IVE Fan Meeting",
        date: "2024-03-09",
        venue: "SK Handball Stadium",
        category: "festival",
        youtubeUrl: "dQw4w9WgXcQ"
      })
    });
    assert.equal(noTokenRes.status, 400);

    // 201 successful creation
    const createRes = await fetch(`${baseUrl}/api/concerts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Atelier-Device-Token": TOKEN_OWNER,
        "X-Atelier-Client": "atelier-ive-web"
      },
      body: JSON.stringify({
        title: "IVE The 1st Fan Concert 'MAGAZINE IVE'",
        subtitle: "Seoul Fan Con Day 1",
        date: "2024-02-11",
        venue: "SK Olympic Handball Gymnasium",
        city: "Seoul",
        category: "full-show",
        youtubeUrl: "https://youtu.be/dQw4w9WgXcQ",
        duration: "1:45:00",
        description: "Unforgettable memories with DIVE.",
        setlist: ["Baddie", "Either Way", "Off The Record"],
        tags: ["FanCon", "MAGAZINE"]
      })
    });
    assert.equal(createRes.status, 201);
    const createData = await createRes.json();
    assert.equal(createData.ok, true);
    assert.ok(createData.concert);
    assert.equal(createData.concert.title, "IVE The 1st Fan Concert 'MAGAZINE IVE'");
    assert.equal(createData.concert.source.type, "youtube");
    assert.equal(createData.concert.source.src, "dQw4w9WgXcQ");
    assert.equal(createData.concert.canDelete, true);

    createdConcertId = createData.concert.id;
    assert.ok(concertValidation.isValidConcertId(createdConcertId));

    // Verify GET /api/concerts with different tokens for canDelete check
    const listOwnerRes = await fetch(`${baseUrl}/api/concerts`, {
      headers: { "X-Atelier-Device-Token": TOKEN_OWNER }
    });
    const listOwnerData = await listOwnerRes.json();
    assert.equal(listOwnerData.total, 1);
    assert.equal(listOwnerData.concerts[0].canDelete, true);

    const listOtherRes = await fetch(`${baseUrl}/api/concerts`, {
      headers: { "X-Atelier-Device-Token": TOKEN_OTHER }
    });
    const listOtherData = await listOtherRes.json();
    assert.equal(listOtherData.total, 1);
    assert.equal(listOtherData.concerts[0].canDelete, false);
  });

  it("DELETE /api/concerts/:id enforces ownership and deletes successfully", async () => {
    assert.ok(createdConcertId);

    // 403 forbidden with other token
    const forbiddenRes = await fetch(`${baseUrl}/api/concerts/${encodeURIComponent(createdConcertId)}`, {
      method: "DELETE",
      headers: {
        "X-Atelier-Device-Token": TOKEN_OTHER,
        "X-Atelier-Client": "atelier-ive-web"
      }
    });
    assert.equal(forbiddenRes.status, 403);
    const forbiddenData = await forbiddenRes.json();
    assert.equal(forbiddenData.ok, false);
    assert.equal(forbiddenData.error.code, "FORBIDDEN");

    // 200 success with owner token
    const deleteRes = await fetch(`${baseUrl}/api/concerts/${encodeURIComponent(createdConcertId)}`, {
      method: "DELETE",
      headers: {
        "X-Atelier-Device-Token": TOKEN_OWNER,
        "X-Atelier-Client": "atelier-ive-web"
      }
    });
    assert.equal(deleteRes.status, 200);
    const deleteData = await deleteRes.json();
    assert.equal(deleteData.ok, true);
    assert.equal(deleteData.deleted, true);
    assert.equal(deleteData.id, createdConcertId);

    // 404 after deletion
    const notFoundRes = await fetch(`${baseUrl}/api/concerts/${encodeURIComponent(createdConcertId)}`, {
      method: "DELETE",
      headers: {
        "X-Atelier-Device-Token": TOKEN_OWNER,
        "X-Atelier-Client": "atelier-ive-web"
      }
    });
    assert.equal(notFoundRes.status, 404);
  });
});
