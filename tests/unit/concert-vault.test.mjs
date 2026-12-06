import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const require = createRequire(import.meta.url);

const concertData = require("../../scripts/concert-data.js");
const concertVault = require("../../scripts/concert-vault.js");
const concertUpload = require("../../scripts/concert-upload.js");

const {
  filterConcerts,
  searchConcerts,
  sortConcerts,
  parseYouTubeId,
  buildEmbedUrl,
  validateConcert,
  getVisibleConcerts,
  getConcertThumbnail
} = concertVault;

const {
  formatDurationSeconds,
  parseSetlistText,
  parseTagsText,
  validateLocalVideoFile,
  validatePosterFile,
  mergeConcertLists
} = concertUpload;

function loadScriptInBrowserVm(relPath, initialContext = {}) {
  const code = fs.readFileSync(path.join(repoRoot, relPath), "utf8");
  const context = {
    URL,
    ...initialContext
  };
  context.window = context;
  context.globalThis = context;
  vm.runInNewContext(code, context, { filename: relPath });
  return context;
}

test("CONCERT_DATA loads in both Node CJS and browser VM global contexts with expected shape", () => {
  assert.ok(concertData && typeof concertData === "object");
  assert.ok(concertData.intro && typeof concertData.intro === "object");
  assert.equal(typeof concertData.intro.eyebrow, "string");
  assert.ok(concertData.intro.eyebrow.trim().length > 0);
  assert.equal(typeof concertData.intro.title, "string");
  assert.ok(concertData.intro.title.trim().length > 0);
  assert.equal(typeof concertData.intro.lede, "string");
  assert.ok(concertData.intro.lede.trim().length > 0);

  assert.ok(Array.isArray(concertData.categories));
  assert.deepEqual(
    concertData.categories.map((c) => c.id),
    ["full-show", "fancam", "festival", "vlog"]
  );
  for (const cat of concertData.categories) {
    assert.equal(typeof cat.label, "string");
    assert.ok(cat.label.trim().length > 0);
  }

  assert.ok(Array.isArray(concertData.concerts));
  assert.ok(
    concertData.concerts.length >= 4 && concertData.concerts.length <= 6,
    `Expected 4-6 sample concert entries, got ${concertData.concerts.length}`
  );

  const vmCtx = loadScriptInBrowserVm("scripts/concert-data.js");
  assert.ok(vmCtx.CONCERT_DATA && Array.isArray(vmCtx.CONCERT_DATA.concerts));
  assert.equal(vmCtx.CONCERT_DATA.concerts.length, concertData.concerts.length);
});

test("concert-vault.js exposes pure functions globally when module is undefined", () => {
  const vmCtx = loadScriptInBrowserVm("scripts/concert-vault.js");
  for (const fnName of [
    "filterConcerts",
    "searchConcerts",
    "sortConcerts",
    "parseYouTubeId",
    "buildEmbedUrl",
    "validateConcert",
    "getVisibleConcerts"
  ]) {
    assert.equal(typeof vmCtx[fnName], "function", `Expected global ${fnName} in browser VM`);
    assert.equal(
      typeof vmCtx.ATELIER_CONCERT_VAULT[fnName],
      "function",
      `Expected ATELIER_CONCERT_VAULT.${fnName}`
    );
  }
});

test("CONCERT_DATA integrity: unique ids, valid categories/dates, validateConcert passes, local assets exist & youtube urls parse", () => {
  const validCategoryIds = new Set(concertData.categories.map((c) => c.id));
  const seenIds = new Set();
  const videosDir = path.resolve(repoRoot, "assets/videos");

  let localCount = 0;
  let youtubeCount = 0;

  for (const concert of concertData.concerts) {
    const check = validateConcert(concert);
    assert.deepEqual(check, { valid: true, errors: [] }, `Validation failed for ${concert.id}`);

    assert.ok(!seenIds.has(concert.id), `Duplicate concert id: ${concert.id}`);
    seenIds.add(concert.id);

    assert.ok(
      validCategoryIds.has(concert.category),
      `Category "${concert.category}" on "${concert.id}" not in CONCERT_DATA.categories`
    );

    assert.ok(
      Array.isArray(concert.tags) && concert.tags.includes("sample"),
      `Expected sample tag on placeholder entry "${concert.id}"`
    );

    if (concert.source.type === "local") {
      localCount += 1;
      assert.ok(
        concert.source.src.startsWith("assets/videos/"),
        `Local video ${concert.id} must reside under assets/videos/`
      );
      const videoPath = path.resolve(repoRoot, concert.source.src);
      assert.ok(
        videoPath.startsWith(`${videosDir}${path.sep}`),
        `Local video path escapes assets/videos/: ${videoPath}`
      );
      assert.ok(fs.existsSync(videoPath), `Missing local video file on disk: ${videoPath}`);

      const videoStat = fs.statSync(videoPath);
      assert.ok(videoStat.isFile() && videoStat.size > 1024 && videoStat.size < 400 * 1024,
        `Expected sample video size between 1KB and 400KB, got ${videoStat.size} bytes`
      );
      const header = fs.readFileSync(videoPath).subarray(0, 16).toString("latin1");
      assert.ok(header.includes("ftyp"), `Expected ISO BMFF / MP4 ftyp header in ${videoPath}`);

      assert.ok(concert.source.poster, `Local entry ${concert.id} should include a poster`);
      const posterPath = path.resolve(repoRoot, concert.source.poster);
      assert.ok(
        posterPath.startsWith(`${videosDir}${path.sep}`),
        `Poster path escapes assets/videos/: ${posterPath}`
      );
      assert.ok(fs.existsSync(posterPath), `Missing poster file on disk: ${posterPath}`);
      const posterBuf = fs.readFileSync(posterPath);
      assert.ok(
        posterBuf.length >= 3 && posterBuf[0] === 0xff && posterBuf[1] === 0xd8 && posterBuf[2] === 0xff,
        `Expected JPEG magic bytes in ${posterPath}`
      );
    } else if (concert.source.type === "youtube") {
      youtubeCount += 1;
      const ytId = parseYouTubeId(concert.source.src);
      assert.ok(ytId, `Failed to parse YouTube ID for ${concert.id}: ${concert.source.src}`);
      assert.equal(buildEmbedUrl(ytId), `https://www.youtube-nocookie.com/embed/${ytId}?rel=0`);
    }
  }

  assert.ok(localCount >= 2, `Expected at least 2 local sample entries, got ${localCount}`);
  assert.ok(youtubeCount >= 1, `Expected at least 1 youtube sample entry, got ${youtubeCount}`);
});

test("filterConcerts filters by 'all' and each category, and handles edge cases", () => {
  const list = concertData.concerts;

  assert.equal(filterConcerts(list, "all").length, list.length);
  assert.equal(filterConcerts(list).length, list.length);
  assert.equal(filterConcerts(list, "").length, list.length);

  const fancams = filterConcerts(list, "fancam");
  assert.ok(fancams.length >= 1);
  assert.ok(fancams.every((c) => c.category === "fancam"));

  const festivals = filterConcerts(list, "festival");
  assert.ok(festivals.length >= 1);
  assert.ok(festivals.every((c) => c.category === "festival"));

  assert.deepEqual(filterConcerts(list, "non-existent"), []);
  assert.deepEqual(filterConcerts(null, "all"), []);
  assert.deepEqual(filterConcerts([null, undefined, list[0]], "all"), [list[0]]);
});

test("searchConcerts searches title, venue, city, tags, and setlist case-insensitively with trimming", () => {
  const sampleList = [
    {
      id: "a",
      title: "Taipei Dome Night",
      venue: "Taipei Dome",
      city: "Taipei",
      tags: ["encore", "4k"],
      setlist: ["ELEVEN", "LOVE DIVE"]
    },
    {
      id: "b",
      title: "Tokyo Festival",
      venue: "Makuhari Messe",
      city: "Chiba",
      tags: ["summer", "live"],
      setlist: ["HEYA", "Baddie"]
    }
  ];

  assert.equal(searchConcerts(sampleList, "").length, 2);
  assert.equal(searchConcerts(sampleList, "   ").length, 2);
  assert.equal(searchConcerts(sampleList, null).length, 2);

  assert.deepEqual(searchConcerts(sampleList, "  tokyo  ").map((c) => c.id), ["b"]);
  assert.deepEqual(searchConcerts(sampleList, "MAKUHARI").map((c) => c.id), ["b"]);
  assert.deepEqual(searchConcerts(sampleList, "chiba").map((c) => c.id), ["b"]);
  assert.deepEqual(searchConcerts(sampleList, "ENCORE").map((c) => c.id), ["a"]);
  assert.deepEqual(searchConcerts(sampleList, "love dive").map((c) => c.id), ["a"]);
  assert.deepEqual(searchConcerts(sampleList, "baddie").map((c) => c.id), ["b"]);
  assert.deepEqual(searchConcerts(sampleList, "London"), []);
});

test("sortConcerts sorts by newest, oldest, and title without mutating the input array", () => {
  const input = [
    { id: "mid", title: "Charlie Stage", date: "2025-05-10" },
    { id: "old", title: "Alpha Stage", date: "2024-01-02" },
    { id: "new", title: "Bravo Stage", date: "2026-11-20" }
  ];
  const snapshot = input.map((item) => item.id);

  const newest = sortConcerts(input, "newest");
  assert.deepEqual(newest.map((c) => c.id), ["new", "mid", "old"]);
  assert.deepEqual(input.map((c) => c.id), snapshot);

  const oldest = sortConcerts(input, "oldest");
  assert.deepEqual(oldest.map((c) => c.id), ["old", "mid", "new"]);

  const byTitle = sortConcerts(input, "title");
  assert.deepEqual(byTitle.map((c) => c.id), ["old", "new", "mid"]);

  const defaultSort = sortConcerts(input);
  assert.deepEqual(defaultSort.map((c) => c.id), ["new", "mid", "old"]);
});

test("parseYouTubeId and buildEmbedUrl support all valid URL formats and reject invalid/unsafe inputs", () => {
  const validCases = [
    ["Y8JFxS1HlDo", "Y8JFxS1HlDo"],
    ["  F0B7HDiY-10  ", "F0B7HDiY-10"],
    ["https://www.youtube.com/watch?v=Y8JFxS1HlDo", "Y8JFxS1HlDo"],
    ["https://m.youtube.com/watch?time_continue=5&v=F0B7HDiY-10&feature=share", "F0B7HDiY-10"],
    ["https://youtu.be/F0B7HDiY-10?si=xyz123", "F0B7HDiY-10"],
    ["https://www.youtube.com/embed/Y8JFxS1HlDo", "Y8JFxS1HlDo"],
    ["https://www.youtube-nocookie.com/embed/Y8JFxS1HlDo?rel=0", "Y8JFxS1HlDo"],
    ["https://www.youtube.com/shorts/F0B7HDiY-10", "F0B7HDiY-10"],
    ["youtube.com/watch?v=Y8JFxS1HlDo", "Y8JFxS1HlDo"]
  ];

  for (const [input, expected] of validCases) {
    assert.equal(parseYouTubeId(input), expected, `Expected parseYouTubeId(${input}) === ${expected}`);
    assert.equal(
      buildEmbedUrl(input),
      `https://www.youtube-nocookie.com/embed/${expected}?rel=0`
    );
  }

  const invalidCases = [
    "",
    "   ",
    null,
    undefined,
    12345,
    "too-short",
    "123456789012",
    "bad*char!12",
    "https://evil.com/watch?v=Y8JFxS1HlDo",
    "https://youtube.com.evil.com/watch?v=Y8JFxS1HlDo",
    "javascript:alert(1)",
    "https://www.youtube.com/watch?v=invalid",
    "https://youtu.be/"
  ];

  for (const bad of invalidCases) {
    assert.equal(parseYouTubeId(bad), null, `Expected parseYouTubeId(${String(bad)}) === null`);
    assert.equal(buildEmbedUrl(bad), null, `Expected buildEmbedUrl(${String(bad)}) === null`);
  }
});

test("validateConcert accepts valid local/youtube/blob objects and rejects invalid fields", () => {
  const validLocal = {
    id: "valid-local",
    title: "Valid Local Clip",
    date: "2026-06-15",
    venue: "KSPO Dome",
    city: "Seoul",
    category: "full-show",
    source: { type: "local", src: "assets/videos/demo.mp4" },
    duration: "04:12",
    description: "Good performance",
    setlist: ["I AM"],
    tags: ["seoul"]
  };
  assert.deepEqual(validateConcert(validLocal), { valid: true, errors: [] });

  const validBlob = {
    ...validLocal,
    id: "valid-blob",
    source: { type: "blob", blobUrl: "blob:http://localhost/xyz" }
  };
  assert.deepEqual(validateConcert(validBlob), { valid: true, errors: [] });

  assert.equal(validateConcert(null).valid, false);
  assert.equal(validateConcert([]).valid, false);
  assert.equal(validateConcert({ ...validLocal, id: "" }).valid, false);
  assert.equal(validateConcert({ ...validLocal, date: "2026-02-30" }).valid, false);
  assert.equal(validateConcert({ ...validLocal, category: "unknown" }).valid, false);
});

test("getVisibleConcerts combines filter, search, and sort cleanly", () => {
  const items = [
    {
      id: "1",
      title: "Zebra Encore",
      venue: "Arena",
      city: "Seoul",
      category: "fancam",
      date: "2025-01-01",
      tags: ["ive"],
      setlist: ["Kitsch"]
    },
    {
      id: "2",
      title: "Alpha Encore",
      venue: "Dome",
      city: "Taipei",
      category: "fancam",
      date: "2026-03-10",
      tags: ["ive"],
      setlist: ["I AM"]
    },
    {
      id: "3",
      title: "Beta Festival",
      venue: "Park",
      city: "Taipei",
      category: "festival",
      date: "2026-05-10",
      tags: ["ive"],
      setlist: ["I AM"]
    }
  ];

  const fancamNewest = getVisibleConcerts(items, {
    category: "fancam",
    query: "taipei",
    sort: "newest"
  });
  assert.deepEqual(fancamNewest.map((c) => c.id), ["2"]);

  const allByTitle = getVisibleConcerts(items, {
    category: "all",
    query: "I AM",
    sort: "title"
  });
  assert.deepEqual(allByTitle.map((c) => c.id), ["2", "3"]);

  const allOldest = getVisibleConcerts(items);
  assert.deepEqual(allOldest.map((c) => c.id), ["3", "2", "1"]);
});

test("getConcertThumbnail resolves local posters, YouTube hqdefault thumbnails, and blob posters safely", () => {
  assert.equal(
    getConcertThumbnail({
      source: { type: "local", src: "assets/videos/a.mp4", poster: "assets/videos/a.jpg" }
    }),
    "assets/videos/a.jpg"
  );
  assert.equal(
    getConcertThumbnail({
      source: { type: "youtube", src: "https://youtu.be/F0B7HDiY-10" }
    }),
    "https://i.ytimg.com/vi/F0B7HDiY-10/hqdefault.jpg"
  );
  assert.equal(
    getConcertThumbnail({
      origin: "local-upload",
      source: { type: "blob" }
    }),
    "assets/videos/poster-showcase-rehearsal.jpg"
  );
});

test("concert-vault.js does not use innerHTML / outerHTML / insertAdjacentHTML", () => {
  const source = fs.readFileSync(path.join(repoRoot, "scripts/concert-vault.js"), "utf8");
  assert.equal(/\.(innerHTML|outerHTML|insertAdjacentHTML)\b|document\.write\s*\(/i.test(source), false);
});

test("assets/videos/README.md exists and documents how to add local videos and YouTube links", () => {
  const readmePath = path.join(repoRoot, "assets/videos/README.md");
  assert.ok(fs.existsSync(readmePath), "assets/videos/README.md must exist");
  const content = fs.readFileSync(readmePath, "utf8");
  assert.ok(content.includes("scripts/concert-data.js"));
  assert.ok(content.includes("100 MB"));
  assert.ok(content.includes("YouTube"));
});

test("concert-upload.js pure helpers work correctly", () => {
  assert.equal(formatDurationSeconds(5), "00:05");
  assert.equal(formatDurationSeconds(65), "01:05");
  assert.equal(formatDurationSeconds(3665), "1:01:05");
  assert.equal(formatDurationSeconds(0), "");
  assert.equal(formatDurationSeconds(-10), "");

  assert.deepEqual(parseSetlistText("ELEVEN\n\n  LOVE DIVE  "), ["ELEVEN", "LOVE DIVE"]);
  assert.deepEqual(parseTagsText("ive, music, live，encore, ive"), ["ive", "music", "live", "encore"]);

  const validVid = { name: "test.mp4", size: 1024 * 1024, type: "video/mp4" };
  assert.equal(validateLocalVideoFile(validVid).valid, true);

  const invalidVid = { name: "test.txt", size: 100, type: "text/plain" };
  assert.equal(validateLocalVideoFile(invalidVid).valid, false);

  const validImg = { name: "cover.jpg", size: 1024, type: "image/jpeg" };
  assert.equal(validatePosterFile(validImg).valid, true);

  const merged = mergeConcertLists(
    [{ id: "seed1" }, { id: "seed2" }],
    [{ id: "cloud1" }],
    [{ id: "local1" }]
  );
  assert.equal(merged.length, 4);
  assert.equal(merged[0].id, "local1");
});

test("concert-upload.js does not use unsafe innerHTML with user data", () => {
  const source = fs.readFileSync(path.join(repoRoot, "scripts/concert-upload.js"), "utf8");
  assert.equal(/\.(innerHTML|outerHTML|insertAdjacentHTML)\b|document\.write\s*\(/i.test(source), false);
});
