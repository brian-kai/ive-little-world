import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const require = createRequire(import.meta.url);

function loadAtelierData() {
  const code = fs.readFileSync(path.join(repoRoot, "scripts/data.js"), "utf8");
  const context = { window: {} };
  vm.runInNewContext(code, context, { filename: "scripts/data.js" });
  return context.window.ATELIER_DATA;
}

const atelierData = loadAtelierData();
const stageData = require("../../scripts/stage-data.js");
const profilesData = require("../../scripts/member-profiles-data.js");
const memberPage = require("../../scripts/member-page.js");
const { createAppServer } = await import("../../scripts/dev-server.mjs");

const {
  MEMBER_IDS,
  STORAGE_KEYS,
  resolveMemberIdFromLocation,
  buildMemberPageUrl,
  resolveRootAssetPath,
  computeMemberAdjacent,
  computeAgeAndCountdown,
  hexToRgba,
  buildHeroContent,
  getOrCreateDeviceToken,
  validateMemberProfilesData,
  escapeHtml,
  initMemberPage
} = memberPage;

const EXPECTED_MEMBER_IDS = ["yujin", "gaeul", "rei", "wonyoung", "liz", "leeseo"];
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

function sendRawHttpGet(port, rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method: "GET",
        path: rawPath
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8")
          });
        });
      }
    );
    req.on("error", reject);
    req.end();
  });
}

test("ATELIER_MEMBER_PROFILES covers all 6 members and passes cross-reference validation", () => {
  assert.deepEqual(MEMBER_IDS, EXPECTED_MEMBER_IDS);
  assert.deepEqual(profilesData.memberOrder, EXPECTED_MEMBER_IDS);
  assert.deepEqual(Object.keys(profilesData.profiles).sort(), [...EXPECTED_MEMBER_IDS].sort());

  for (const id of EXPECTED_MEMBER_IDS) {
    assert.ok(profilesData.profiles[id], `Missing profile for "${id}"`);
    assert.equal(profilesData.profiles[id].id, id);
  }

  const result = validateMemberProfilesData(atelierData, stageData, profilesData);
  assert.deepEqual(result, { valid: true, errors: [] });
});

test("validateMemberProfilesData flags missing objects and invalid era/track/stage cross-references", () => {
  assert.equal(validateMemberProfilesData(null, stageData, profilesData).valid, false);
  assert.equal(validateMemberProfilesData(atelierData, null, profilesData).valid, false);
  assert.equal(validateMemberProfilesData(atelierData, stageData, null).valid, false);

  const badEraProfiles = structuredClone(profilesData);
  badEraProfiles.profiles.yujin.soloSpotlight.eraId = "non-existent-era";
  const badEraResult = validateMemberProfilesData(atelierData, stageData, badEraProfiles);
  assert.equal(badEraResult.valid, false);
  assert.ok(badEraResult.errors.some((e) => e.includes("non-existent-era")));

  const badTrackProfiles = structuredClone(profilesData);
  badTrackProfiles.profiles.gaeul.credits[0].trackId = "non-existent-track";
  const badTrackResult = validateMemberProfilesData(atelierData, stageData, badTrackProfiles);
  assert.equal(badTrackResult.valid, false);
  assert.ok(badTrackResult.errors.some((e) => e.includes("non-existent-track")));

  const badStageProfiles = structuredClone(profilesData);
  badStageProfiles.profiles.rei.featuredStages[0].stageId = "non-existent-stage";
  const badStageResult = validateMemberProfilesData(atelierData, stageData, badStageProfiles);
  assert.equal(badStageResult.valid, false);
  assert.ok(badStageResult.errors.some((e) => e.includes("non-existent-stage")));
});

test("resolveMemberIdFromLocation resolves clean routes, query, hash, and fallbacks", () => {
  assert.deepEqual(
    resolveMemberIdFromLocation("/members/wonyoung", "", "", MEMBER_IDS),
    { memberId: "wonyoung", isFallback: false }
  );
  assert.deepEqual(
    resolveMemberIdFromLocation("/members/LIZ/", "", "", MEMBER_IDS),
    { memberId: "liz", isFallback: false }
  );
  assert.deepEqual(
    resolveMemberIdFromLocation("/member", "?id=rei", "", MEMBER_IDS),
    { memberId: "rei", isFallback: false }
  );
  assert.deepEqual(
    resolveMemberIdFromLocation("/member.html", "?id=rei", "", MEMBER_IDS),
    { memberId: "rei", isFallback: false }
  );
  assert.deepEqual(
    resolveMemberIdFromLocation("/member.html", "", "#gaeul", MEMBER_IDS),
    { memberId: "gaeul", isFallback: false }
  );
  assert.deepEqual(
    resolveMemberIdFromLocation("/", "", "#GAEUL", MEMBER_IDS),
    { memberId: "gaeul", isFallback: false }
  );
  assert.deepEqual(
    resolveMemberIdFromLocation("/members/unknown", "", "", MEMBER_IDS),
    { memberId: "yujin", isFallback: true }
  );
  assert.deepEqual(
    resolveMemberIdFromLocation("", "", "", MEMBER_IDS),
    { memberId: "yujin", isFallback: true }
  );

  // Precedence: /members/<id> beats query and hash; query beats hash
  assert.deepEqual(
    resolveMemberIdFromLocation("/members/leeseo", "?id=rei", "#gaeul", MEMBER_IDS),
    { memberId: "leeseo", isFallback: false }
  );
  assert.deepEqual(
    resolveMemberIdFromLocation("/member.html", "?id=rei", "#gaeul", MEMBER_IDS),
    { memberId: "rei", isFallback: false }
  );
});

test("buildMemberPageUrl preserves /member.html query mode vs /members/<id> clean routes", () => {
  assert.equal(
    buildMemberPageUrl("wonyoung", "/member.html"),
    "/member.html?id=wonyoung"
  );
  assert.equal(
    buildMemberPageUrl("LIZ", "/member.html"),
    "/member.html?id=liz"
  );
  assert.equal(
    buildMemberPageUrl("wonyoung", "/members/yujin"),
    "/members/wonyoung"
  );
  assert.equal(
    buildMemberPageUrl("gaeul", "/members/yujin/"),
    "/members/gaeul"
  );
  assert.equal(
    buildMemberPageUrl("rei", "/member"),
    "/members/rei"
  );
  assert.equal(
    buildMemberPageUrl("", "/members/yujin"),
    "/members/yujin"
  );
});

test("resolveRootAssetPath converts relative asset paths to root-relative and preserves absolute/remote URLs", () => {
  assert.equal(
    resolveRootAssetPath("./assets/images/members/yujin.jpg"),
    "/assets/images/members/yujin.jpg"
  );
  assert.equal(resolveRootAssetPath("assets/foo.png"), "/assets/foo.png");
  assert.equal(resolveRootAssetPath("/assets/foo.png"), "/assets/foo.png");
  assert.equal(
    resolveRootAssetPath("https://example.com/portrait.jpg"),
    "https://example.com/portrait.jpg"
  );
  assert.equal(
    resolveRootAssetPath("http://example.com/portrait.jpg"),
    "http://example.com/portrait.jpg"
  );
  assert.equal(
    resolveRootAssetPath("data:image/svg+xml;utf8,<svg/>"),
    "data:image/svg+xml;utf8,<svg/>"
  );
  assert.equal(resolveRootAssetPath(""), "");
  assert.equal(resolveRootAssetPath(null), "");
});

test("computeMemberAdjacent performs circular wraparound for first, middle, last, and edge inputs", () => {
  assert.deepEqual(computeMemberAdjacent(MEMBER_IDS, "yujin"), {
    prevId: "leeseo",
    nextId: "gaeul",
    index: 0,
    total: 6
  });
  assert.deepEqual(computeMemberAdjacent(MEMBER_IDS, "rei"), {
    prevId: "gaeul",
    nextId: "wonyoung",
    index: 2,
    total: 6
  });
  assert.deepEqual(computeMemberAdjacent(MEMBER_IDS, "leeseo"), {
    prevId: "liz",
    nextId: "yujin",
    index: 5,
    total: 6
  });
  assert.deepEqual(computeMemberAdjacent(MEMBER_IDS, "unknown"), {
    prevId: "leeseo",
    nextId: "gaeul",
    index: 0,
    total: 6
  });
  assert.deepEqual(computeMemberAdjacent([], "yujin"), {
    prevId: null,
    nextId: null,
    index: -1,
    total: 0
  });
});

test("computeAgeAndCountdown computes accurate age and countdown before, on, and after birthday", () => {
  const before = computeAgeAndCountdown("2004-08-31", new Date(2026, 7, 30));
  assert.deepEqual(before, {
    birthdayDisplay: "2004.08.31",
    countdownText: "距離生日 1 天",
    age: 21
  });

  const onBirthday = computeAgeAndCountdown("2004-08-31", new Date(2026, 7, 31));
  assert.deepEqual(onBirthday, {
    birthdayDisplay: "2004.08.31",
    countdownText: "今日壽星 · Happy Birthday",
    age: 22
  });

  const onBirthdayStr = computeAgeAndCountdown("2003-09-01", "2026-09-01");
  assert.deepEqual(onBirthdayStr, {
    birthdayDisplay: "2003.09.01",
    countdownText: "今日壽星 · Happy Birthday",
    age: 23
  });

  const after = computeAgeAndCountdown("2004-08-31", new Date(2026, 8, 1));
  assert.deepEqual(after, {
    birthdayDisplay: "2004.08.31",
    countdownText: "距離生日 364 天",
    age: 22
  });

  assert.deepEqual(computeAgeAndCountdown("invalid", new Date(2026, 8, 1)), {
    birthdayDisplay: "",
    countdownText: "",
    age: 0
  });
});

test("hexToRgba handles 6-digit hex, 3-digit hex, alpha clamping, and invalid input fallbacks", () => {
  assert.equal(hexToRgba("#A67C3B", 0.14), "rgba(166, 124, 59, 0.14)");
  assert.equal(hexToRgba("8f3242"), "rgba(143, 50, 66, 1)");
  assert.equal(hexToRgba("#abc", 0.5), "rgba(170, 187, 204, 0.5)");
  assert.equal(hexToRgba("0f8", 0.25), "rgba(0, 255, 136, 0.25)");

  // Invalid hex falls back safely to gold rgb(179, 144, 88)
  assert.equal(hexToRgba("invalid", 0.4), "rgba(179, 144, 88, 0.4)");
  assert.equal(hexToRgba(null, 0.2), "rgba(179, 144, 88, 0.2)");
  assert.equal(hexToRgba("#12345", 0.5), "rgba(179, 144, 88, 0.5)");

  // Alpha clamping
  assert.equal(hexToRgba("#000000", 2), "rgba(0, 0, 0, 1)");
  assert.equal(hexToRgba("#000000", -0.5), "rgba(0, 0, 0, 0)");
  assert.equal(hexToRgba("#000000", "NaN"), "rgba(0, 0, 0, 1)");
});

test("getOrCreateDeviceToken generates, reuses, and handles restricted/null storage safely", () => {
  assert.equal(STORAGE_KEYS.deviceToken, "atelier_ive_device_token_v1");

  const storage = createMemoryStorage();
  const token1 = getOrCreateDeviceToken(storage);
  assert.match(token1, TOKEN_PATTERN);
  assert.equal(storage.getItem("atelier_ive_device_token_v1"), token1);

  const token2 = getOrCreateDeviceToken(storage);
  assert.equal(token2, token1);

  const invalidStorage = createMemoryStorage({
    atelier_ive_device_token_v1: "bad token!"
  });
  const regenerated = getOrCreateDeviceToken(invalidStorage);
  assert.match(regenerated, TOKEN_PATTERN);
  assert.notEqual(regenerated, "bad token!");
  assert.equal(invalidStorage.getItem("atelier_ive_device_token_v1"), regenerated);

  assert.match(getOrCreateDeviceToken(null), TOKEN_PATTERN);

  const throwingStorage = {
    getItem() {
      throw new Error("SecurityError: storage blocked");
    },
    setItem() {
      throw new Error("QuotaExceededError: storage blocked");
    }
  };
  assert.match(getOrCreateDeviceToken(throwingStorage), TOKEN_PATTERN);
});

test("escapeHtml and initMemberPage behave safely in Node environment", () => {
  assert.equal(
    escapeHtml(`<script>alert("x" & 'y')</script>`),
    "&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;"
  );
  assert.equal(initMemberPage(), null);
});

/** Inner HTML of the element with this id in a static HTML document. */
function innerHtmlById(html, id) {
  const open = new RegExp(`<([a-zA-Z][\\w-]*)\\b[^>]*\\sid="${id}"[^>]*>`).exec(html);
  assert.ok(open, `#${id} exists`);
  const start = open.index + open[0].length;
  const tags = new RegExp(`<(/?)${open[1]}\\b[^>]*>`, "g");
  tags.lastIndex = start;
  let depth = 1;
  for (let m = tags.exec(html); m; m = tags.exec(html)) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index);
  }
  assert.fail(`#${id} is never closed`);
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };
const decodeEntities = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, name) => ENTITIES[name]);
const textOf = (fragment) => decodeEntities(fragment.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
const markupOf = (fragment) => decodeEntities(fragment.replace(/>\s+</g, "><").trim());
// The birthday fact's age and countdown change with the date; its shape does not.
const anyDay = (s) => s.replace(/（\d+ 歲 · (?:距離生日 \d+ 天|今日壽星 · Happy Birthday)）/g, "（N 歲 · …）");

test("member.html hero shell mirrors the hero member-page.js renders, so rendering only swaps text (no CLS)", () => {
  const html = fs.readFileSync(path.join(repoRoot, "member.html"), "utf8");
  const { memberId: defaultId, isFallback } = resolveMemberIdFromLocation("/member.html", "", "", profilesData.memberOrder);
  assert.equal(isFallback, true);
  assert.match(html, new RegExp(`<body\\b[^>]*\\sdata-member-id="${defaultId}"`));

  const member = atelierData.members.find((m) => m.id === defaultId);
  const hero = buildHeroContent(member, profilesData.profiles[defaultId]);
  for (const [id, text] of Object.entries(hero.text)) {
    assert.equal(textOf(innerHtmlById(html, id)), text, `#${id}`);
  }
  assert.ok(hero.quoteHtml, "default member has a signature quote");
  assert.equal(markupOf(innerHtmlById(html, "member-hero-quote")), markupOf(hero.quoteHtml));
  assert.equal(anyDay(markupOf(innerHtmlById(html, "member-facts-grid"))), anyDay(markupOf(hero.factsHtml)));
  // Same number format as the rendered counter (toLocaleString("en-US")).
  assert.match(textOf(innerHtmlById(html, "member-debut-counter")), /^D\+\d{1,3}(?:,\d{3})* WITH DIVE$/);

  // Every member renders the shell's structure: a bilingual quote and six facts.
  for (const id of EXPECTED_MEMBER_IDS) {
    const m = atelierData.members.find((x) => x.id === id);
    const h = buildHeroContent(m, profilesData.profiles[id]);
    assert.match(h.quoteHtml ?? "", /^<p>「[^<]+」<\/p><span class="member-hero__quote-en">[^<]+<\/span>$/, `${id} quote`);
    assert.equal(h.factsHtml.match(/<div class="member-fact">/g)?.length, 6, `${id} facts`);
  }
});

test("createAppServer serves all member profile routes and blocks traversal/private paths with 404", async (t) => {
  const server = createAppServer();
  await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  t.after(async () => {
    if (typeof server.closeAllConnections === "function") {
      server.closeAllConnections();
    }
    await new Promise((resolve) => server.close(resolve));
  });

  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const memberRoutes = [
    "/members/yujin",
    "/members/gaeul",
    "/members/rei",
    "/members/wonyoung",
    "/members/liz",
    "/members/leeseo",
    "/members/yujin/",
    "/member",
    "/member/",
    "/member.html"
  ];

  for (const route of memberRoutes) {
    const res = await fetch(`${baseUrl}${route}`);
    assert.equal(res.status, 200, `Expected 200 for ${route}, got ${res.status}`);
    assert.match(
      res.headers.get("content-type") || "",
      /text\/html/i,
      `Expected text/html for ${route}`
    );
    const html = await res.text();
    assert.ok(
      html.includes('id="member-name-en"'),
      `Expected id="member-name-en" in response body for ${route}`
    );
  }

  const blockedPaths = [
    "/members/../package.json",
    "/members/..%2fpackage.json",
    "/members/%2e%2e/vercel.json",
    "/scripts/dev-server.mjs"
  ];

  for (const blocked of blockedPaths) {
    // Use raw http.request so Node fetch does not normalize /../ before sending
    const rawRes = await sendRawHttpGet(port, blocked);
    assert.equal(
      rawRes.status,
      404,
      `Expected 404 (raw HTTP) for blocked path ${blocked}, got ${rawRes.status}`
    );

    const fetchRes = await fetch(`${baseUrl}${blocked}`);
    assert.equal(
      fetchRes.status,
      404,
      `Expected 404 (fetch) for blocked path ${blocked}, got ${fetchRes.status}`
    );
  }
});
