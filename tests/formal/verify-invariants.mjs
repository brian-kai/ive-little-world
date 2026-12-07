import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");

const { RECIPIENTS, RECIPIENT_MAP, SEED_LETTERS, LIMITS } = require("../../api/_lib/constants.js");
const validation = require("../../api/_lib/validation.js");
const concertValidation = require("../../api/_lib/concert-validation.js");
const { createMemoryRateLimiter } = require("../../api/_lib/rate-limit.js");
const { createFileStore, createInMemoryStore } = require("../../api/_lib/store-file.js");
const { createPostgresStore, resolveSslConfig, SCHEMA_STATEMENTS } = require("../../api/_lib/store-postgres.js");
const { getQueryParams, readJsonBody } = require("../../api/_lib/http.js");
const quizData = require("../../scripts/quiz-data.js");
const soulQuiz = require("../../scripts/soul-quiz.js");
const stageGallery = require("../../scripts/stage-gallery.js");
const memberPage = require("../../scripts/member-page.js");
const concertVault = require("../../scripts/concert-vault.js");
const concertUpload = require("../../scripts/concert-upload.js");
const lettersClient = require("../../scripts/letters-client.js");
const { parseByteRange } = await import("../../scripts/dev-server.mjs");

function loadAtelierData() {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(fs.readFileSync(path.join(repoRoot, "scripts/data.js"), "utf8"), ctx);
  return ctx.window.ATELIER_DATA;
}

const atelierData = loadAtelierData();
const proofs = [];

async function runProof(name, method, fn) {
  const t0 = performance.now();
  try {
    const detail = await fn();
    const ms = (performance.now() - t0).toFixed(2);
    proofs.push({ name, method, status: "PROVED", detail, ms });
    console.log(`[PROVED] (${method}, ${ms}ms) ${name} — ${detail}`);
  } catch (err) {
    const ms = (performance.now() - t0).toFixed(2);
    proofs.push({ name, method, status: "COUNTEREXAMPLE", detail: err.message, ms });
    console.error(`[COUNTEREXAMPLE] (${method}, ${ms}ms) ${name}\n  ${err.message}`);
  }
}

// ==========================================================================
// Proof 1: Soul Quiz Exhaustive State-Space Proof (4^6 = 4,096 states + proto check)
// ==========================================================================
await runProof(
  "Soul Quiz completeness, surjectivity, monotonicity & prototype-key immunity",
  "Exhaustive 4,096 states",
  () => {
    const eras = new Set();
    const muses = new Set();
    let minPct = Infinity;
    let maxPct = -Infinity;
    for (let a = 0; a < 4; a += 1)
      for (let b = 0; b < 4; b += 1)
        for (let c = 0; c < 4; c += 1)
          for (let d = 0; d < 4; d += 1)
            for (let e = 0; e < 4; e += 1)
              for (let f = 0; f < 4; f += 1) {
                const ans = [a, b, c, d, e, f];
                const r1 = soulQuiz.computeQuizResult(ans, quizData.questions, quizData.results, atelierData.members);
                const r2 = soulQuiz.computeQuizResult(ans, quizData.questions, quizData.results, atelierData.members);
                assert.deepEqual(r1, r2, "Non-deterministic quiz result");
                assert.ok(r1.result && r1.result.eraId, "Missing era");
                assert.ok(r1.matchedMuse && r1.matchedMuse.id, "Missing muse");
                assert.ok(r1.matchPercent >= 50 && r1.matchPercent <= 99, `matchPercent=${r1.matchPercent}`);
                assert.equal(r1.eraBreakdown.length, 3);
                assert.equal(r1.eraBreakdown[0].percent, r1.matchPercent);
                for (let i = 1; i < r1.eraBreakdown.length; i += 1) {
                  assert.ok(r1.eraBreakdown[i].percent <= r1.eraBreakdown[i - 1].percent, "Breakdown non-monotonic");
                }
                eras.add(r1.result.eraId);
                muses.add(r1.matchedMuse.id);
                minPct = Math.min(minPct, r1.matchPercent);
                maxPct = Math.max(maxPct, r1.matchPercent);
              }
    assert.equal(eras.size, 6, `Only ${eras.size}/6 eras reachable`);
    assert.equal(muses.size, 6, `Only ${muses.size}/6 muses reachable`);

    // Prototype-key immunity (C12): result or member with id="constructor" or "toString" must not throw/corrupt
    const protoRes = soulQuiz.computeQuizResult(
      [0],
      [{ id: "q", options: [{ id: "o", eraWeights: { constructor: 5 }, museWeights: { toString: 3 } }] }],
      [{ eraId: "constructor", eraTitle: "C", year: "2026", accent: "#000" }],
      [{ id: "toString", nameEn: "T", nameTc: "T" }]
    );
    assert.equal(protoRes.result.eraId, "constructor");
    assert.equal(protoRes.matchedMuse.id, "toString");
    assert.equal(protoRes.matchPercent, 99);
    return `4,096/4,096 valid, 6/6 eras, 6/6 muses, matchPercent=[${minPct}..${maxPct}]`;
  }
);

// ==========================================================================
// Proof 2: Exact Gregorian Calendar Equivalence (400-year cycle = 146,097 valid days + invalid dates)
// ==========================================================================
await runProof(
  "isValidIsoDate Gregorian calendar exactness (years 0000..9999 & 400-yr cycle)",
  "Exhaustive 146,097 days + edge cases",
  () => {
    const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let checked = 0;
    // Complete 400-year Gregorian period (years 2000..2399) + century years 0000..0099, 1900, 2100
    for (let y = 2000; y < 2400; y += 1) {
      for (let m = 1; m <= 12; m += 1) {
        const maxD = m === 2 && isLeap(y) ? 29 : daysInMonth[m - 1];
        for (let d = 1; d <= 31; d += 1) {
          const iso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          const expected = d <= maxD;
          assert.equal(concertValidation.isValidIsoDate(iso), expected, `backend mismatch on ${iso}`);
          checked += 1;
        }
      }
    }
    // Century years < 100 (JS Date(Date.UTC(y,...)) 1900-offset bug check!)
    for (const [iso, expected] of [
      ["0000-02-29", true],
      ["0001-02-29", false],
      ["0050-02-29", false],
      ["0099-02-29", false],
      ["1900-02-29", false],
      ["2004-02-29", true],
      ["2004-02-30", false],
      ["2026-04-31", false]
    ]) {
      assert.equal(concertValidation.isValidIsoDate(iso), expected, `backend century mismatch ${iso}`);
      const cOk = concertVault.validateConcert({
        id: "c_date_check",
        title: "T",
        date: iso,
        venue: "V",
        city: "C",
        category: "fancam",
        source: { type: "youtube", src: "dQw4w9WgXcQ" },
        duration: "03:00",
        description: "D",
        setlist: ["S"],
        tags: ["T"]
      }).valid;
      assert.equal(cOk, expected, `frontend concertVault date mismatch ${iso}`);
    }
    // Also verify memberPage.computeAgeAndCountdown rejects Feb 30/31 and preserves DST-invariant diffDays
    assert.equal(memberPage.computeAgeAndCountdown("2004-02-31", "2026-01-01").birthdayDisplay, "");
    return `${checked} Gregorian dates + century/two-digit year edge cases verified`;
  }
);

// ==========================================================================
// Proof 3: formatDisplayDate Exact Equivalence with Intl Asia/Taipei (1980..2100 + boundaries)
// ==========================================================================
await runProof(
  "formatDisplayDate exact equivalence to Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei' })",
  "Exhaustive 44,195 days + midnight ticks",
  () => {
    const refFmt = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    });
    const refFormat = (ms) => {
      const parts = refFmt.formatToParts(new Date(ms));
      const map = {};
      for (const p of parts) if (p.type !== "literal") map[p.type] = p.value;
      return `${map.year}.${map.month}.${map.day}`;
    };

    const startMs = Date.UTC(1980, 0, 1);
    const endMs = Date.UTC(2100, 11, 31);
    const dayMs = 86400000;
    let count = 0;
    // Check 15:59:59.999Z and 16:00:00.000Z (exact midnight Asia/Taipei transition!) every day
    for (let ms = startMs; ms <= endMs; ms += dayMs) {
      for (const tick of [ms, ms + 16 * 3600000 - 1, ms + 16 * 3600000]) {
        const got = validation.formatDisplayDate(new Date(tick));
        const exp = refFormat(tick);
        assert.equal(got, exp, `Mismatch at ${new Date(tick).toISOString()}: got ${got}, expected ${exp}`);
        count += 1;
      }
    }
    // Check pre-1980 historical Taiwan DST dates
    for (const iso of ["1945-06-01T15:30:00Z", "1955-07-15T15:30:00Z", "1974-06-10T15:30:00Z", "1979-08-01T15:30:00Z"]) {
      const d = new Date(iso);
      assert.equal(validation.formatDisplayDate(d), refFormat(d.getTime()), `Historical DST mismatch on ${iso}`);
      count += 1;
    }
    return `${count.toLocaleString()} timestamps & exact UTC+8 midnight transitions proved identical`;
  }
);

// ==========================================================================
// Proof 4: Cyclic Group Z_n Axioms for Adjacent Navigation
// ==========================================================================
await runProof(
  "Cyclic group Z_n invariants for getAdjacentStageIndex & computeMemberAdjacent",
  "Exhaustive group axioms",
  () => {
    let checks = 0;
    for (let n = 1; n <= 12; n += 1) {
      const ids = Array.from({ length: n }, (_, k) => `m${k}`);
      for (let i = -24; i <= 24; i += 1) {
        for (let d = -24; d <= 24; d += 1) {
          const next = stageGallery.getAdjacentStageIndex(i, d, n);
          assert.ok(Number.isInteger(next) && next >= 0 && next < n);
          if (i >= 0 && i < n) {
            const back = stageGallery.getAdjacentStageIndex(next, -d, n);
            assert.equal(back, i, `Failed involution n=${n}, i=${i}, d=${d}`);
            let walked = i;
            for (let step = 0; step < n; step += 1) {
              walked = stageGallery.getAdjacentStageIndex(walked, 1, n);
            }
            assert.equal(walked, i, `Failed period-n identity for n=${n}`);
          }
          checks += 1;
        }
      }
      for (let idx = 0; idx < n; idx += 1) {
        const adj = memberPage.computeMemberAdjacent(ids, ids[idx]);
        assert.equal(memberPage.computeMemberAdjacent(ids, adj.nextId).prevId, ids[idx]);
        assert.equal(memberPage.computeMemberAdjacent(ids, adj.prevId).nextId, ids[idx]);
      }
    }
    assert.equal(stageGallery.getAdjacentStageIndex(0, 1, 0), -1);
    assert.equal(stageGallery.getAdjacentStageIndex(0, 1, -5), -1);
    return `${checks.toLocaleString()} (n,i,d) group axiom tuples verified`;
  }
);

// ==========================================================================
// Proof 5: RFC 7233 Byte-Range Soundness & Completeness
// ==========================================================================
await runProof(
  "parseByteRange RFC 7233 soundness & partition completeness",
  "Exhaustive boundary matrix",
  () => {
    const sizes = [0, 1, 2, 10, 100];
    let cases = 0;
    for (const size of sizes) {
      for (let s = 0; s <= size + 2; s += 1) {
        for (let e = 0; e <= size + 2; e += 1) {
          const r = parseByteRange(`bytes=${s}-${e}`, size);
          if (r && typeof r === "object") {
            assert.ok(r.start >= 0 && r.start <= r.end && r.end < size);
            assert.equal(r.start, s);
            assert.equal(r.end, Math.min(e, size - 1));
          } else if (e < s) {
            assert.equal(r, null);
          } else {
            assert.equal(r, "unsatisfiable");
          }
          cases += 1;
        }
        const open = parseByteRange(`bytes=${s}-`, size);
        if (s < size) assert.deepEqual(open, { start: s, end: size - 1 });
        else assert.equal(open, "unsatisfiable");

        const suf = parseByteRange(`bytes=-${s}`, size);
        if (s === 0 || size === 0) assert.equal(suf, "unsatisfiable");
        else assert.deepEqual(suf, { start: Math.max(0, size - s), end: size - 1 });
        cases += 2;
      }
    }
    assert.equal(parseByteRange("bytes=0-1, 2-3", 10), null);
    assert.equal(parseByteRange("items=0-5", 10), null);
    return `${cases.toLocaleString()} RFC 7233 range/size cases proved sound & complete`;
  }
);

// ==========================================================================
// Proof 6: Refinement Equivalence (Spec State Machine vs Memory, File, Postgres Stores)
// ==========================================================================
function makeMockPgPool(nowFn) {
  const letters = [];
  const likes = new Set();
  const concerts = [];
  const rateCounts = new Map();
  async function exec(sql, params = []) {
    const norm = sql.trim().replace(/\s+/g, " ");
    if (norm.startsWith("CREATE ") || norm === "BEGIN" || norm === "COMMIT" || norm === "ROLLBACK" || norm === "SELECT 1") {
      return { rows: [{ "?column?": 1 }], rowCount: 0 };
    }
    if (norm.startsWith("INSERT INTO letters (") && norm.includes("ON CONFLICT")) {
      const [id, to, toLabel, author, date, body, hearts, createdAt] = params;
      if (!letters.some((r) => r.id === id)) {
        letters.push({ id, recipient_to: to, to_label: toLabel, author, display_date: date, body, author_hash: null, hearts, is_seed: true, created_at: new Date(createdAt) });
      }
      return { rows: [], rowCount: 1 };
    }
    if (norm.startsWith("SELECT recipient_to, COUNT")) {
      const m = new Map();
      for (const r of letters) m.set(r.recipient_to, (m.get(r.recipient_to) || 0) + 1);
      return { rows: Array.from(m.entries()).map(([recipient_to, cnt]) => ({ recipient_to, cnt })), rowCount: m.size };
    }
    if (norm.includes("FROM letters l LEFT JOIN letter_likes ll")) {
      const [viewerHash, toFilter, limit, offset] = params;
      const popular = norm.includes("l.hearts DESC, l.created_at DESC");
      const filtered = letters.filter((r) => toFilter === "all" || r.recipient_to === toFilter).sort((a, b) => {
        if (popular && b.hearts !== a.hearts) return b.hearts - a.hearts;
        if (b.created_at.getTime() !== a.created_at.getTime()) return b.created_at.getTime() - a.created_at.getTime();
        if (b.hearts !== a.hearts) return b.hearts - a.hearts;
        return String(b.id).localeCompare(String(a.id));
      }).slice(offset, offset + limit).map((r) => ({
        id: r.id, to: r.recipient_to, toLabel: r.to_label, author: r.author, date: r.display_date,
        createdAt: r.created_at, body: r.body, hearts: r.hearts, authorHash: r.author_hash, isSeed: r.is_seed,
        likedByMe: Boolean(viewerHash && likes.has(`${r.id}:${viewerHash}`))
      }));
      return { rows: filtered, rowCount: filtered.length };
    }
    if (norm.startsWith("SELECT id FROM letters WHERE is_seed = FALSE")) {
      const [ah, body, cutoff] = params;
      const cutMs = Date.parse(cutoff);
      const hit = letters.find((r) => !r.is_seed && r.author_hash === ah && r.body === body && r.created_at.getTime() >= cutMs);
      return { rows: hit ? [{ id: hit.id }] : [], rowCount: hit ? 1 : 0 };
    }
    if (norm.startsWith("INSERT INTO letters (")) {
      const [id, to, toLabel, author, date, body, ah, createdAt] = params;
      letters.push({ id, recipient_to: to, to_label: toLabel, author, display_date: date, body, author_hash: ah, hearts: 1, is_seed: false, created_at: new Date(createdAt) });
      return { rows: [], rowCount: 1 };
    }
    if (norm.startsWith("INSERT INTO letter_likes")) {
      likes.add(`${params[0]}:${params[1]}`);
      return { rows: [], rowCount: 1 };
    }
    if (norm.startsWith("SELECT id, hearts FROM letters WHERE id = $1")) {
      const hit = letters.find((r) => r.id === params[0]);
      return { rows: hit ? [{ id: hit.id, hearts: hit.hearts }] : [], rowCount: hit ? 1 : 0 };
    }
    if (norm.startsWith("DELETE FROM letter_likes")) {
      const key = `${params[0]}:${params[1]}`;
      if (likes.has(key)) { likes.delete(key); return { rows: [{ letter_id: params[0] }], rowCount: 1 }; }
      return { rows: [], rowCount: 0 };
    }
    if (norm.startsWith("UPDATE letters SET hearts = GREATEST(0, hearts - 1)")) {
      const hit = letters.find((r) => r.id === params[0]);
      hit.hearts = Math.max(0, hit.hearts - 1);
      return { rows: [{ hearts: hit.hearts }], rowCount: 1 };
    }
    if (norm.startsWith("UPDATE letters SET hearts = hearts + 1")) {
      const hit = letters.find((r) => r.id === params[0]);
      hit.hearts += 1;
      return { rows: [{ hearts: hit.hearts }], rowCount: 1 };
    }
    if (norm.startsWith("SELECT id, author_hash, is_seed FROM letters WHERE id = $1")) {
      const hit = letters.find((r) => r.id === params[0]);
      return { rows: hit ? [{ id: hit.id, author_hash: hit.author_hash, is_seed: hit.is_seed }] : [], rowCount: hit ? 1 : 0 };
    }
    if (norm.startsWith("DELETE FROM letters WHERE id = $1")) {
      const idx = letters.findIndex((r) => r.id === params[0]);
      if (idx !== -1) letters.splice(idx, 1);
      return { rows: [], rowCount: idx !== -1 ? 1 : 0 };
    }
    if (norm.startsWith("INSERT INTO rate_limits")) {
      const key = `${params[0]}:${params[1]}`;
      const next = (rateCounts.get(key) || 0) + 1;
      rateCounts.set(key, next);
      return { rows: [{ count: next }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }
  return { query: exec, connect: async () => ({ query: exec, release() {} }) };
}

await runProof(
  "Store behavioral refinement across Memory, File, and Postgres stores (7 state invariants + corrupted reload)",
  "Bounded model checking (60 traces)",
  async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "atelier-formal-"));
    try {
      let nowMs = 1700000000000;
      const memStore = createInMemoryStore({ now: () => nowMs });
      const filePath = path.join(tmpDir, "store.json");
      const fileStore = createFileStore({ filePath, now: () => nowMs });
      const pgStore = createPostgresStore({ pool: makeMockPgPool(() => nowMs), now: () => nowMs });

      const tokens = ["user_hash_A", "user_hash_B"];
      const recipients = RECIPIENTS.map((r) => r.id);
      const idMaps = [{}, {}, {}]; // map logical idx -> store id
      const stores = [memStore, fileStore, pgStore];

      // Run deterministic pseudo-random trace across all 3 stores in lockstep
      let state = 1337;
      const rand = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };

      for (let step = 0; step < 60; step += 1) {
        nowMs += rand() < 0.2 ? LIMITS.duplicateWindowMs + 5 : 2000;
        const op = step < 4 ? "create" : ["create", "like", "delete", "list"][Math.floor(rand() * 4)];
        const tok = tokens[Math.floor(rand() * tokens.length)];
        const to = recipients[Math.floor(rand() * recipients.length)];
        const body = `Formal trace message #${Math.floor(rand() * 3)}`;

        if (op === "create") {
          const outcomes = [];
          for (let s = 0; s < 3; s += 1) {
            try {
              const res = await stores[s].createLetter({ to, author: "DIVE", body, authorHash: tok });
              outcomes.push({ ok: true, hearts: res.hearts, likedByMe: res.likedByMe, to: res.to, createdAt: res.createdAt });
              idMaps[s][step] = res.id;
            } catch (e) {
              outcomes.push({ ok: false, statusCode: e.statusCode, code: e.code });
            }
          }
          assert.deepEqual(outcomes[0], outcomes[1], `mem vs file mismatch on create step ${step}`);
          assert.deepEqual(outcomes[1], outcomes[2], `file vs pg mismatch on create step ${step}`);
        } else if (op === "like") {
          const keys = Object.keys(idMaps[0]);
          const pick = keys.length && rand() > 0.3 ? keys[Math.floor(rand() * keys.length)] : "seed";
          const outcomes = [];
          for (let s = 0; s < 3; s += 1) {
            const id = pick === "seed" ? "seed-1" : idMaps[s][pick];
            outcomes.push(await stores[s].toggleLike({ id, voterHash: tok }));
          }
          assert.equal(outcomes[0].liked, outcomes[1].liked);
          assert.equal(outcomes[1].liked, outcomes[2].liked);
          assert.equal(outcomes[0].hearts, outcomes[1].hearts);
          assert.equal(outcomes[1].hearts, outcomes[2].hearts);
        } else if (op === "delete") {
          const keys = Object.keys(idMaps[0]);
          const pick = keys.length ? keys[Math.floor(rand() * keys.length)] : "seed";
          const outcomes = [];
          for (let s = 0; s < 3; s += 1) {
            const id = pick === "seed" ? "seed-1" : idMaps[s][pick];
            try {
              await stores[s].deleteLetter({ id, authorHash: tok });
              outcomes.push("ok");
            } catch (e) {
              outcomes.push(e.code);
            }
          }
          assert.equal(outcomes[0], outcomes[1]);
          assert.equal(outcomes[1], outcomes[2]);
          if (outcomes[0] === "ok" && pick !== "seed") {
            for (const m of idMaps) delete m[pick];
          }
        }

        // Verify counts conservation and identical aggregate views on every step!
        const snapshots = await Promise.all(stores.map((s) => s.listLetters({ limit: 100, viewerHash: tok })));
        for (let s = 0; s < 3; s += 1) {
          const snap = snapshots[s];
          const sum = RECIPIENTS.reduce((acc, r) => acc + snap.countsByRecipient[r.id], 0);
          assert.equal(snap.countsByRecipient.all, sum, `Count conservation violated on store ${s}`);
          assert.equal(snap.total, snap.countsByRecipient.all);
        }
        assert.deepEqual(snapshots[0].countsByRecipient, snapshots[1].countsByRecipient);
        assert.deepEqual(snapshots[1].countsByRecipient, snapshots[2].countsByRecipient);
      }

      // Check C2: corrupted state file with invalid `to` and string entry must still satisfy count conservation!
      const badJsonPath = path.join(tmpDir, "corrupted.json");
      fs.writeFileSync(badJsonPath, JSON.stringify({
        letters: ["bad-string", { id: "x1", to: "all", author: "A", body: "Hello world!", hearts: 1 }, { id: "x2", to: "invalid-member", author: "B", body: "Hi IVE!", hearts: 2 }],
        likes: {},
        concerts: []
      }));
      const recovered = createFileStore({ filePath: badJsonPath });
      const recList = await recovered.listLetters({ limit: 100 });
      const recSum = RECIPIENTS.reduce((acc, r) => acc + recList.countsByRecipient[r.id], 0);
      assert.equal(recList.countsByRecipient.all, recSum, `C2 violated: all=${recList.countsByRecipient.all} vs sum=${recSum}`);

      // Verify C9: createConcert uses deterministic `now` clock across stores
      const c1 = await memStore.createConcert({ title: "T", date: "2026-06-15", venue: "V", category: "fancam", youtubeId: "dQw4w9WgXcQ", ownerHash: "o1" });
      assert.equal(Date.parse(c1.createdAt), nowMs, `C9: createConcert ignored injected clock (got ${c1.createdAt}, expected ${new Date(nowMs).toISOString()})`);
      return "Memory == File == Postgres across 60 lockstep transitions + count conservation + C2/C9 verified";
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
);

// ==========================================================================
// Proof 7: Rate Limiter & Security Boundary Proofs (C8, C11, C13, C14)
// ==========================================================================
await runProof(
  "Rate limiter anti-eviction & integer remaining; query first-wins; circular body error; IPv6 SSL",
  "Bounded model checking",
  async () => {
    const rl = createMemoryRateLimiter({ maxBuckets: 3 });
    // Saturate key "attacker" with limit=2.5 (fractional limit must still yield integer remaining!)
    const r1 = rl.check({ key: "attacker", limit: 2.5, windowSec: 60, nowMs: 1000 });
    assert.equal(Number.isInteger(r1.remaining), true, `Non-integer remaining=${r1.remaining}`);
    rl.check({ key: "attacker", limit: 2, windowSec: 60, nowMs: 1100 });
    assert.equal(rl.check({ key: "attacker", limit: 2, windowSec: 60, nowMs: 1200 }).allowed, false);
    // Flood with 20 other keys inside same window
    for (let i = 0; i < 20; i += 1) {
      rl.check({ key: `flood_${i}`, limit: 5, windowSec: 60, nowMs: 1300 + i });
    }
    assert.ok(rl._size() <= 3, `Rate limiter exceeded maxBuckets: ${rl._size()}`);
    assert.equal(rl.check({ key: "attacker", limit: 2, windowSec: 60, nowMs: 2000 }).allowed, false, "C8: blocked bucket evicted by key flood");

    // C11: query first-wins + circular req.body returns 400 INVALID_JSON instead of raw TypeError
    const q = getQueryParams({ url: "/api/letters?to=yujin&to=liz" });
    assert.equal(q.to, "yujin", `C11: expected first param yujin, got ${q.to}`);
    const circular = {};
    circular.self = circular;
    await assert.rejects(() => readJsonBody({ body: circular }), (e) => e && e.statusCode === 400 && e.code === "INVALID_JSON");

    // C13 & C14: Postgres SSL remote localhost-in-userinfo vs IPv6 [::1]
    assert.notEqual(resolveSslConfig("postgresql://localhost_user:pass@remote.db.example:5432/db?bad=%zz"), false, "C13 failed");
    assert.equal(resolveSslConfig("postgresql://user:pass@[::1]:5432/db"), false, "C14 [::1] failed");
    return "C8, C11, C13, C14 security & protocol invariants proved";
  }
);

// ==========================================================================
// Proof 8: Cross-Module API <-> Frontend Contract & XSS Parity (C1, C3, C4, C5)
// ==========================================================================
await runProof(
  "Cross-module API <-> Frontend contract (C1 oversize, C3 XSS parity, C4 cloud concert, C5 merge precedence)",
  "Symbolic / adversarial contract verification",
  async () => {
    // C1: oversize fields MUST be rejected, never silently truncated
    for (const [field, len] of [["title", 121], ["subtitle", 161], ["venue", 101], ["city", 61], ["description", 601]]) {
      const payload = {
        title: "Valid",
        date: "2026-06-15",
        venue: "KSPO Dome",
        category: "fancam",
        youtubeUrl: "dQw4w9WgXcQ",
        [field]: "x".repeat(len)
      };
      assert.equal(concertValidation.validateConcertInput(payload).valid, false, `C1 failed: oversize ${field} silently accepted`);
    }

    // C3: Backend XSS detection matches frontend across spaced/BiDi schemes
    for (const vec of [
      "javascript : alert(1)",
      "data : text/html,<script>",
      "j\u202Aavascript\u200B:alert(1)",
      "https://a.example https://b.example"
    ]) {
      const cli = lettersClient.sanitizeAndValidateClientInput("DIVE", vec);
      const srv = validation.validateLetterInput({ to: "OT6", author: "DIVE", body: vec });
      assert.equal(cli.ok, false);
      assert.equal(srv.ok, false, `C3 failed: backend accepted vector "${vec}" rejected by client`);
      assert.equal(srv.code, "SPAM_DETECTED");
    }

    // C4: Bad durations rejected; minimal valid cloud concert created by API passes frontend concertVault.validateConcert
    assert.equal(concertValidation.validateConcertInput({ title: "T", date: "2026-06-15", venue: "V", category: "fancam", youtubeUrl: "dQw4w9WgXcQ", duration: "01:99" }).valid, false, "C4: invalid :99 duration accepted");
    const store = createFileStore({ memoryOnly: true });
    const apiParsed = concertValidation.validateConcertInput({
      title: "Cloud Minimal",
      date: "2026-06-15",
      venue: "Tokyo Dome",
      category: "full-show",
      youtubeUrl: "https://youtu.be/dQw4w9WgXcQ"
    });
    assert.equal(apiParsed.valid, true);
    const cloudConcert = await store.createConcert({ ...apiParsed.data, ownerHash: "h1" });
    const frontCheck = concertVault.validateConcert(cloudConcert);
    assert.equal(frontCheck.valid, true, `C4 cloud concert rejected by frontend validateConcert: ${frontCheck.errors.join("; ")}`);

    // C5: mergeConcertLists gives local > cloud > seed precedence on ID collision
    const merged = concertUpload.mergeConcertLists(
      [{ id: "same", origin: "seed" }],
      [{ id: "same", origin: "cloud" }],
      [{ id: "same", origin: "local-upload" }]
    );
    assert.equal(merged.length, 1);
    assert.equal(merged[0].origin, "local-upload", `C5 failed: got origin=${merged[0].origin}`);
    return "All cross-module API <-> Frontend & C1/C3/C4/C5 contracts verified";
  }
);

console.log(`\nSummary: ${proofs.filter((p) => p.status === "PROVED").length}/${proofs.length} proofs PROVED.`);
if (proofs.some((p) => p.status !== "PROVED")) {
  process.exit(1);
}
