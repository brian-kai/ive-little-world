import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const require = createRequire(import.meta.url);

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function benchSync(name, fn, { warmup = 1, runs = 5 } = {}) {
  for (let i = 0; i < warmup; i += 1) fn();
  const samples = [];
  for (let i = 0; i < runs; i += 1) {
    const t0 = performance.now();
    fn();
    samples.push(performance.now() - t0);
  }
  const med = median(samples);
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  return { name, medianMs: Number(med.toFixed(3)), meanMs: Number(mean.toFixed(3)), samples };
}

async function benchAsync(name, fn, { warmup = 1, runs = 5 } = {}) {
  for (let i = 0; i < warmup; i += 1) await fn();
  const samples = [];
  for (let i = 0; i < runs; i += 1) {
    const t0 = performance.now();
    await fn();
    samples.push(performance.now() - t0);
  }
  const med = median(samples);
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  return { name, medianMs: Number(med.toFixed(3)), meanMs: Number(mean.toFixed(3)), samples };
}

function httpGetRaw(port, reqPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, method: "GET", path: reqPath, headers },
      (res) => {
        let bytes = 0;
        res.on("data", (c) => { bytes += c.length; });
        res.on("end", () => resolve({ status: res.statusCode, bytes }));
      }
    );
    req.on("error", reject);
    req.end();
  });
}

export async function runBenchmarks() {
  const validation = require("../api/_lib/validation.js");
  const { createMemoryRateLimiter } = require("../api/_lib/rate-limit.js");
  const { createFileStore } = require("../api/_lib/store-file.js");
  const concertVault = require("./concert-vault.js");
  const lettersClient = require("./letters-client.js");
  const { createAppServer } = await import("./dev-server.mjs");

  const results = [];

  // 1. verifyBuild: full cold run of node scripts/verify-build.mjs
  results.push(
    benchSync(
      "verifyBuild",
      () => {
        execFileSync(process.execPath, [path.join(ROOT, "scripts/verify-build.mjs")], {
          cwd: ROOT,
          stdio: "ignore"
        });
      },
      { warmup: 1, runs: 3 }
    )
  );

  // 2. formatDisplayDate x10,000
  const dates = Array.from({ length: 10000 }, (_, i) => new Date(1700000000000 + i * 86400000));
  results.push(
    benchSync(
      "formatDisplayDate",
      () => {
        let last = "";
        for (let i = 0; i < dates.length; i += 1) {
          last = validation.formatDisplayDate(dates[i]);
        }
        return last;
      },
      { warmup: 1, runs: 5 }
    )
  );

  // 3. sortConcerts(500 items, "title") x20
  const concertSample = Array.from({ length: 500 }, (_, i) => ({
    id: `c_${i}`,
    title: `IVE 世界巡演現場 ${(i * 7919) % 500} · Seoul Encore`,
    date: "2026-06-15",
    venue: "KSPO Dome",
    city: "Seoul",
    category: "fancam",
    tags: ["IVE"],
    setlist: ["I AM"]
  }));
  results.push(
    benchSync(
      "sortConcertsTitle",
      () => {
        let res;
        for (let i = 0; i < 20; i += 1) {
          res = concertVault.sortConcerts(concertSample, "title");
        }
        return res;
      },
      { warmup: 1, runs: 5 }
    )
  );

  // 4. storeCreateLetter x1000
  const recipients = ["OT6", "yujin", "gaeul", "rei", "wonyoung", "liz", "leeseo"];
  results.push(
    await benchAsync(
      "storeCreateLetter",
      async () => {
        const s = createFileStore({ memoryOnly: true, now: () => 1700000000000 });
        for (let i = 0; i < 1000; i += 1) {
          await s.createLetter({
            to: recipients[i % recipients.length],
            author: `DIVE ${i}`,
            body: `Anniversary note #${i} for IVE!`,
            authorHash: `hash_${i % 50}`
          });
        }
      },
      { warmup: 1, runs: 5 }
    )
  );

  // 5. storeListLetters (1004 letters) x200
  const listStore = createFileStore({ memoryOnly: true, now: () => 1700000000000 });
  for (let i = 0; i < 1000; i += 1) {
    await listStore.createLetter({
      to: recipients[i % recipients.length],
      author: `DIVE ${i}`,
      body: `Anniversary note #${i} for IVE!`,
      authorHash: `hash_${i % 50}`
    });
  }
  results.push(
    await benchAsync(
      "storeListLetters",
      async () => {
        for (let i = 0; i < 200; i += 1) {
          await listStore.listLetters({
            to: "all",
            sort: i % 2 ? "popular" : "newest",
            limit: 20,
            offset: 0,
            viewerHash: "hash_1"
          });
        }
      },
      { warmup: 1, runs: 5 }
    )
  );

  // 6. rateLimiterSaturated x5,000
  results.push(
    benchSync(
      "rateLimiterSaturated",
      () => {
        const rl = createMemoryRateLimiter({ maxBuckets: 1000 });
        for (let i = 0; i < 5000; i += 1) {
          rl.check({ key: `k_${i}`, limit: 10, windowSec: 600, nowMs: 1000 + i });
        }
      },
      { warmup: 1, runs: 5 }
    )
  );

  // 7. sortAndFilterLocalLetters(1000 letters) x100
  const localLetters = Array.from({ length: 1000 }, (_, i) => ({
    id: `user-${1700000000000 + i}`,
    to: recipients[i % recipients.length],
    author: `DIVE ${i}`,
    createdAt: new Date(1700000000000 + ((i * 997) % 1000) * 60000).toISOString(),
    body: `Letter ${i}`,
    hearts: (i * 13) % 50,
    canDelete: i % 3 === 0
  }));
  results.push(
    benchSync(
      "sortLocalLetters",
      () => {
        let out;
        for (let i = 0; i < 100; i += 1) {
          out = lettersClient.sortAndFilterLocalLetters(
            localLetters,
            "all",
            i % 2 ? "popular" : "newest"
          );
        }
        return out;
      },
      { warmup: 1, runs: 5 }
    )
  );

  // 8. devServerStaticCached: 200 GET /styles/main.css + 200 Range bytes=0-1023
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    results.push(
      await benchAsync(
        "devServerStaticCached",
        async () => {
          for (let i = 0; i < 200; i += 1) {
            await httpGetRaw(port, "/styles/main.css");
            await httpGetRaw(port, "/styles/main.css", { Range: "bytes=0-1023" });
          }
        },
        { warmup: 1, runs: 3 }
      )
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  return {
    timestamp: new Date().toISOString(),
    node: process.version,
    results
  };
}

function printReport(current, baseline) {
  const baseByName = new Map((baseline?.results || []).map((r) => [r.name, r]));
  console.log("\n=== ATELIER IVE BENCHMARK RESULTS ===");
  for (const r of current.results) {
    const base = baseByName.get(r.name);
    if (base) {
      const ratio = base.medianMs / Math.max(r.medianMs, 0.001);
      console.log(
        `${r.name.padEnd(24)} | baseline=${String(base.medianMs).padStart(9)} ms | after=${String(r.medianMs).padStart(8)} ms | speedup=${ratio.toFixed(1)}x`
      );
    } else {
      console.log(`${r.name.padEnd(24)} | median=${String(r.medianMs).padStart(9)} ms | mean=${r.meanMs} ms`);
    }
  }
}

const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  const args = process.argv.slice(2);
  let savePath = null;
  let comparePath = null;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--save" && args[i + 1]) {
      savePath = args[i + 1];
      i += 1;
    } else if (args[i] === "--compare" && args[i + 1]) {
      comparePath = args[i + 1];
      i += 1;
    }
  }

  const data = await runBenchmarks();
  let baseline = null;
  if (comparePath) {
    baseline = JSON.parse(fs.readFileSync(comparePath, "utf8"));
  }
  printReport(data, baseline);

  if (savePath) {
    fs.mkdirSync(path.dirname(savePath), { recursive: true });
    fs.writeFileSync(savePath, JSON.stringify(data, null, 2));
    console.log(`\nSaved benchmark snapshot to ${savePath}`);
  }
}
