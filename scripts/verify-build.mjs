import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");
const errors = [];
const fileCache = new Map();
const readText = (abs) => { let t = fileCache.get(abs); if (t === undefined) { t = fs.readFileSync(abs, "utf8"); fileCache.set(abs, t); } return t; };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const addError = (msg) => errors.push(msg);

function checkSyntax(fullPath, rel, cjs = false) {
  try {
    if (fullPath.endsWith(".mjs")) {
      if (path.resolve(fullPath) === __filename) return;
      const code = readText(fullPath)
        .replace(/^\s*import\s+[\s\S]*?\s+from\s+["'][^"']+["'];?/gm, "")
        .replace(/^\s*export\s+(?=(?:async\s+)?function\b|const\b|let\b|var\b|class\b)/gm, "")
        .replace(/^\s*export\s*\{[\s\S]*?\};?/gm, "")
        .replace(/\bimport\.meta\b/g, "({url:''})");
      new vm.Script(`(async()=>{\n${code}\n})`, { filename: rel });
    } else {
      const code = readText(fullPath);
      new vm.Script(cjs ? `(function(exports,require,module,__filename,__dirname){\n${code}\n})` : code, { filename: rel });
    }
  } catch (err) { addError(`Syntax check failed for ${rel}: ${err.message}`); }
}

function checkCssBraceBalance(css) {
  let depth = 0;
  for (let i = 0; i < css.length; i += 1) {
    const c = css.charCodeAt(i);
    if (c === 47 && css.charCodeAt(i + 1) === 42) {
      const end = css.indexOf("*/", i + 2);
      if (end === -1) return { unbalanced: true, depth };
      i = end + 1;
    } else if (c === 34 || c === 39) {
      while (++i < css.length) { if (css.charCodeAt(i) === 92) i += 1; else if (css.charCodeAt(i) === c) break; }
    } else if (c === 123) depth += 1;
    else if (c === 125 && --depth < 0) return { unbalanced: true, depth };
  }
  return { unbalanced: depth !== 0, depth };
}

const scriptFiles = fs.readdirSync(path.join(ROOT, "scripts")).filter((n) => /\.(?:js|mjs)$/.test(n)).sort();
if (!scriptFiles.length) addError("No script files found in scripts/");
else for (const f of scriptFiles) checkSyntax(path.join(ROOT, "scripts", f), `scripts/${f}`);

const checkedRefs = new Set();
const htmlIdSummary = [];
const ROUTE_LINKS = new Set(["/", "/member", "/member/", "/concerts", "/concerts/"]);
const UPLOAD_REQ_IDS = ["concert-open-upload-btn", "concert-upload-section", "concert-upload-panel", "concert-upload-form", "concert-dropzone", "concert-file-input", "concert-youtube-input", "concert-upload-submit", "concert-upload-status"];

function checkHtmlFile(relPath) {
  const abs = path.join(ROOT, relPath);
  if (!isFile(abs)) return addError(`Missing required HTML file: ${relPath}`);
  const cleanHtml = readText(abs).replace(/<!--[\s\S]*?-->/g, "");

  for (const m of cleanHtml.matchAll(/\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const val = (m[1] ?? m[2] ?? "").trim();
    if (!val || /^(?:https?:|\/\/|#|data:|mailto:|tel:|javascript:)/i.test(val)) continue;
    const rel = val.split(/[?#]/)[0];
    if (!rel || ROUTE_LINKS.has(rel) || /^\/members\/[a-z0-9-]+\/?$/i.test(rel)) continue;
    let dec;
    try { dec = decodeURIComponent(rel).replace(/^\/+/, ""); } catch { addError(`Malformed URI reference in ${relPath}: "${val}"`); continue; }
    if (!dec) continue;
    checkedRefs.add(`${relPath}:${rel}`);
    const resolved = path.resolve(ROOT, dec);
    if (!resolved.startsWith(ROOT + path.sep) || !isFile(resolved)) addError(`Missing local asset referenced in ${relPath}: "${val}" -> ${resolved}`);
  }

  const idCounts = new Map();
  for (const tag of cleanHtml.matchAll(/<[a-zA-Z][\w:-]*\b([^>]*)>/g)) {
    for (const idM of tag[1].matchAll(/(?:^|\s)id\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) {
      const id = idM[1] ?? idM[2];
      idCounts.set(id, (idCounts.get(id) || 0) + 1);
    }
  }
  for (const [id, count] of idCounts) if (count > 1) addError(`Duplicate id="${id}" found ${count} times in ${relPath}`);
  if (relPath === "concerts.html") for (const id of UPLOAD_REQ_IDS) if (!idCounts.has(id)) addError(`concerts.html is missing required upload ID: "${id}"`);
  htmlIdSummary.push(`${relPath}:${idCounts.size}`);
}
["index.html", "member.html", "concerts.html"].forEach(checkHtmlFile);

const cssFiles = fs.readdirSync(path.join(ROOT, "styles")).filter((n) => n.endsWith(".css")).sort();
if (!cssFiles.includes("concert-vault.css")) addError("Missing required stylesheet: styles/concert-vault.css");
if (!cssFiles.length) addError("No CSS files found in styles/");
else for (const f of cssFiles) {
  const { unbalanced, depth } = checkCssBraceBalance(readText(path.join(ROOT, "styles", f)));
  if (unbalanced) addError(`Unbalanced braces in styles/${f} (final depth=${depth})`);
}

const context = vm.createContext({ window: {}, URL });
for (const rel of ["scripts/data.js", "scripts/stage-data.js", "scripts/quiz-data.js", "scripts/member-profiles-data.js", "scripts/concert-data.js", "scripts/concert-vault.js"]) {
  const abs = path.join(ROOT, rel);
  if (!isFile(abs)) addError(`Missing required data file: ${rel}`);
  else try { vm.runInContext(readText(abs), context, { filename: rel }); } catch (e) { addError(`Failed to evaluate ${rel} in vm: ${e.message}`); }
}

const { ATELIER_DATA: atelierData, ATELIER_STAGE_DATA: stageData, ATELIER_QUIZ_DATA: quizData, ATELIER_MEMBER_PROFILES: profilesData, CONCERT_DATA: concertData } = context.window;
const concertVaultApi = context.ATELIER_CONCERT_VAULT || context.CONCERT_VAULT;
const checkDiskFile = (rel, errMsg) => {
  const abs = path.resolve(ROOT, rel);
  if (!rel || !abs.startsWith(ROOT + path.sep) || !isFile(abs) || fs.statSync(abs).size <= 0) addError(errMsg);
};

if (!atelierData || typeof atelierData !== "object") addError("window.ATELIER_DATA was not populated by scripts/data.js");
else {
  const memberIds = new Set((atelierData.members || []).map((m) => m.id));
  const eraIds = new Set((atelierData.discography || []).map((e) => e.id));
  const trackIds = new Set((atelierData.soundtrack || []).map((t) => t.id));
  const stageIds = new Set((stageData?.stages || []).map((s) => s.id));

  for (const m of atelierData.members || []) checkDiskFile(m.photo || "", `Member "${m.id}" photo missing on disk: ${m.photo}`);
  if (!stageData?.stages?.length) addError("window.ATELIER_STAGE_DATA.stages is missing or empty");
  else for (const s of stageData.stages) {
    if (!eraIds.has(s.eraId)) addError(`Stage "${s.id}" references unknown eraId "${s.eraId}"`);
    if (!trackIds.has(s.trackId)) addError(`Stage "${s.id}" references unknown trackId "${s.trackId}"`);
    if (!s.photoAlt?.trim()) addError(`Stage "${s.id}" is missing photoAlt`);
    if (!s.photoCredit?.trim()) addError(`Stage "${s.id}" is missing photoCredit`);
    checkDiskFile((s.photo || "").trim(), `Stage "${s.id}" photo missing on disk: ${s.photo}`);
  }

  const rList = quizData?.results ? (Array.isArray(quizData.results) ? quizData.results : Object.values(quizData.results)) : [];
  if (!rList.length) addError("window.ATELIER_QUIZ_DATA.results is missing");
  else for (const r of rList) {
    if (!eraIds.has(r.eraId)) addError(`Quiz result "${r.eraId}" references unknown eraId`);
    if (!trackIds.has(r.trackId)) addError(`Quiz result "${r.eraId}" references unknown trackId "${r.trackId}"`);
    if (!memberIds.has(r.defaultMuseId)) addError(`Quiz result "${r.eraId}" references unknown defaultMuseId "${r.defaultMuseId}"`);
  }

  if (!profilesData || typeof profilesData !== "object") addError("window.ATELIER_MEMBER_PROFILES was not populated by scripts/member-profiles-data.js");
  else {
    const order = profilesData.memberOrder, orderSet = new Set(order);
    if (!Array.isArray(order)) addError("ATELIER_MEMBER_PROFILES.memberOrder must be an array");
    else {
      if (order.length !== memberIds.size || orderSet.size !== memberIds.size) addError(`ATELIER_MEMBER_PROFILES.memberOrder must list all ${memberIds.size} members without duplicates`);
      for (const id of memberIds) if (!orderSet.has(id)) addError(`ATELIER_MEMBER_PROFILES.memberOrder is missing member "${id}"`);
    }
    const profiles = profilesData.profiles;
    if (!profiles || typeof profiles !== "object") addError("ATELIER_MEMBER_PROFILES.profiles is missing");
    else for (const id of memberIds) {
      const p = profiles[id];
      if (!p || typeof p !== "object") { addError(`ATELIER_MEMBER_PROFILES.profiles is missing entry for "${id}"`); continue; }
      if (p.id !== id) addError(`ATELIER_MEMBER_PROFILES.profiles["${id}"].id mismatch: "${p.id}"`);
      if (!Array.isArray(p.chord) || p.chord.length !== 5 || !p.chord.every((f) => typeof f === "number" && Number.isFinite(f) && f > 0)) addError(`Profile "${id}" must have chord array of 5 positive finite numbers`);
      if (!p.soloSpotlight || !eraIds.has(p.soloSpotlight.eraId) || !trackIds.has(p.soloSpotlight.trackId)) addError(`Profile "${id}" soloSpotlight eraId/trackId invalid`);
      for (const ms of p.milestones || []) if (!ms || !eraIds.has(ms.eraId)) addError(`Profile "${id}" milestone references unknown eraId "${ms?.eraId}"`);
      for (const cr of p.credits || []) if (!cr || !eraIds.has(cr.eraId) || !trackIds.has(cr.trackId)) addError(`Profile "${id}" credit "${cr?.song}" invalid eraId/trackId`);
      for (const fsItem of p.featuredStages || []) if (!fsItem || !stageIds.has(fsItem.stageId)) addError(`Profile "${id}" featuredStages references unknown stageId "${fsItem?.stageId}"`);
    }
  }
}

if (!concertData || typeof concertData !== "object") addError("window.CONCERT_DATA was not populated by scripts/concert-data.js");
else {
  const catIds = new Set();
  for (const c of concertData.categories || []) if (c?.id?.trim()) catIds.add(c.id);
  const seenC = new Set();
  for (const e of concertData.concerts || []) {
    if (!e?.id?.trim()) continue;
    if (seenC.has(e.id)) addError(`Duplicate concert id "${e.id}" in CONCERT_DATA.concerts`);
    seenC.add(e.id);
    const vRes = concertVaultApi?.validateConcert?.(e);
    if (vRes && !vRes.valid) addError(`Concert "${e.id}" failed validateConcert(): ${vRes.errors.join("; ")}`);
    if (!catIds.has(e.category)) addError(`Concert "${e.id}" references unknown category "${e.category}"`);
    if (e.source?.type === "local") {
      checkDiskFile((e.source.src || "").trim(), `Concert "${e.id}" local video missing on disk: "${e.source.src}"`);
      if (e.source.poster) checkDiskFile(String(e.source.poster).trim(), `Concert "${e.id}" local poster missing on disk: "${e.source.poster}"`);
    } else if (e.source?.type !== "youtube" || !concertVaultApi?.parseYouTubeId?.(e.source.src)) {
      addError(`Concert "${e.id}" has invalid source`);
    }
  }
}

const collectJs = (dir) => fs.existsSync(dir)
  ? fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
      .flatMap((e) => e.isDirectory() ? collectJs(path.join(dir, e.name)) : /\.(?:js|mjs)$/.test(e.name) ? [path.join(dir, e.name)] : [])
  : [];
const apiFiles = collectJs(path.join(ROOT, "api"));
if (!apiFiles.length) addError("No backend API files found under api/");
else for (const full of apiFiles) checkSyntax(full, path.relative(ROOT, full), true);

// ---- Anime.js motion layer (native ES modules under scripts/motion) ----------
const MOTION_DIR = path.join(ROOT, "scripts", "motion");
const VENDOR_JS = path.join(MOTION_DIR, "vendor", "anime.esm.min.js");
const VENDOR_IMPORT_RE = /import\s*\{([^}]*)\}\s*from\s*["']((?:\.\.?\/)+(?:[\w-]+\/)*vendor\/anime\.esm\.min\.js)["']/g;
const RELATIVE_IMPORT_RE = /(?:import|export)\s+(?:[^"';]*?\s+from\s+)?["'](\.{1,2}\/[^"']+)["']/g;
const VENDOR_MAX_BYTES = 120 * 1024;
let motionModuleCount = 0;
const motionSummary = [];

const pinnedAnime = (() => { try { return JSON.parse(readText(path.join(ROOT, "package.json"))).dependencies?.animejs; } catch { return undefined; } })();
if (!pinnedAnime || !/^\d+\.\d+\.\d+$/.test(pinnedAnime)) addError(`package.json must pin an exact animejs version (found "${pinnedAnime}")`);

try {
  const pkg = JSON.parse(readText(path.join(MOTION_DIR, "package.json")));
  if (pkg.type !== "module") addError('scripts/motion/package.json must declare "type": "module"');
} catch (err) { addError(`Missing or invalid scripts/motion/package.json: ${err.message}`); }

const vendorExports = new Set();
if (!isFile(VENDOR_JS)) addError("Missing Anime.js vendor bundle: scripts/motion/vendor/anime.esm.min.js (run `npm run vendor:anime`)");
else {
  const vendorText = readText(VENDOR_JS);
  const header = vendorText.slice(0, 200).match(/Anime\.js v(\d+\.\d+\.\d+)/);
  if (!header) addError("Anime.js vendor bundle is missing its version banner");
  else if (pinnedAnime && header[1] !== pinnedAnime) addError(`Anime.js vendor bundle is v${header[1]} but package.json pins animejs@${pinnedAnime} (run \`npm run vendor:anime\`)`);
  const exportBlock = vendorText.match(/export\s*\{([^}]*)\}\s*;?\s*$/);
  if (!exportBlock) addError("Anime.js vendor bundle has no trailing ESM export list");
  else for (const spec of exportBlock[1].split(",")) { const name = spec.trim().split(/\s+as\s+/).pop(); if (name) vendorExports.add(name); }
  const size = fs.statSync(VENDOR_JS).size;
  if (size > VENDOR_MAX_BYTES) addError(`Anime.js vendor bundle is ${size} bytes (> ${VENDOR_MAX_BYTES}); keep it tree-shaken`);
  motionSummary.push(`vendor v${header?.[1] ?? "?"} ${Math.round(size / 1024)}KB/${vendorExports.size} exports`);
}

for (const full of collectJs(MOTION_DIR)) {
  const rel = path.relative(ROOT, full);
  const check = spawnSync(process.execPath, ["--check", full], { encoding: "utf8" });
  if (check.status !== 0) addError(`ES module syntax check failed for ${rel}: ${(check.stderr || check.stdout).trim().split("\n").slice(0, 4).join(" | ")}`);
  if (full === VENDOR_JS) continue;
  motionModuleCount += 1;
  const code = readText(full);
  for (const m of code.matchAll(VENDOR_IMPORT_RE)) {
    for (const spec of m[1].split(",")) {
      const name = spec.trim().split(/\s+as\s+/)[0].trim();
      if (name && vendorExports.size && !vendorExports.has(name)) addError(`${rel} imports "${name}" which is not in the Anime.js vendor bundle (add it to ANIME_EXPORTS in scripts/build-anime-vendor.mjs)`);
    }
  }
  for (const m of code.matchAll(RELATIVE_IMPORT_RE)) {
    const target = path.resolve(path.dirname(full), m[1]);
    if (!target.startsWith(MOTION_DIR + path.sep) || !isFile(target)) addError(`${rel} imports missing or out-of-tree module "${m[1]}"`);
  }
}
if (!isFile(path.join(MOTION_DIR, "index.js"))) addError("Missing motion entry module scripts/motion/index.js");

// Static import closure of the entry (dynamic import() and JSDoc import types
// are not followed): every page modulepreloads exactly these files, so the
// async entry boots without an import waterfall.
const motionGraph = [];
for (const queue = ["index.js"]; queue.length;) {
  const rel = queue.shift();
  if (motionGraph.includes(rel)) continue;
  motionGraph.push(rel);
  const full = path.join(MOTION_DIR, rel);
  if (!isFile(full)) continue;
  for (const m of readText(full).matchAll(RELATIVE_IMPORT_RE)) {
    const target = path.relative(MOTION_DIR, path.resolve(path.dirname(full), m[1])).split(path.sep).join("/");
    if (!target.startsWith("..") && !motionGraph.includes(target)) queue.push(target);
  }
}

for (const page of ["index.html", "member.html", "concerts.html"]) {
  const abs = path.join(ROOT, page);
  if (!isFile(abs)) continue;
  const html = readText(abs).replace(/<!--[\s\S]*?-->/g, "");
  const head = html.split(/<\/head>/i)[0] || "";
  const preflightAt = head.search(/<script\s+src="[^"]*scripts\/motion-preflight\.js"\s*><\/script>/);
  const firstCssAt = head.search(/<link\s+rel="stylesheet"/);
  if (preflightAt === -1) addError(`${page} must load scripts/motion-preflight.js in <head>`);
  else if (firstCssAt !== -1 && preflightAt > firstCssAt) addError(`${page} must load scripts/motion-preflight.js before its stylesheets`);
  if (!/<link\s+rel="stylesheet"\s+href="[^"]*styles\/motion\.css"/.test(head)) addError(`${page} must link styles/motion.css in <head>`);
  // async: a deferred module would hold DOMContentLoaded (and every page
  // renderer listening for it) until the whole motion graph has downloaded.
  if (!/<script\s+type="module"\s+async\s+src="[^"]*scripts\/motion\/index\.js"\s*><\/script>/.test(html)) addError(`${page} must load scripts/motion/index.js as an async module script (<script type="module" async src=…>)`);
  const preloaded = [...head.matchAll(/<link\s+rel="modulepreload"\s+href="[^"]*?scripts\/motion\/([^"]+)"\s*\/?>/g)].map((m) => m[1]);
  const missing = motionGraph.filter((rel) => !preloaded.includes(rel));
  const extra = preloaded.filter((rel) => !motionGraph.includes(rel));
  if (missing.length || extra.length || new Set(preloaded).size !== preloaded.length) {
    addError(`${page} <head> must modulepreload exactly the static motion graph (${motionGraph.length} files)${missing.length ? `; missing: ${missing.join(", ")}` : ""}${extra.length ? `; not in the graph: ${extra.join(", ")}` : ""}`);
  }
}
motionSummary.push(`${motionModuleCount} motion modules (${motionGraph.length} preloaded)`);

const constPath = path.join(ROOT, "api/_lib/constants.js");
if (!isFile(constPath)) addError("Missing backend constants file: api/_lib/constants.js");
else if (atelierData) {
  try {
    const mod = { exports: {} };
    new Function("module", "exports", readText(constPath))(mod, mod.exports);
    const expIds = new Set(["OT6", ...(atelierData.members || []).map((m) => m.id)]);
    const actIds = new Set((mod.exports.RECIPIENTS || []).map((r) => r.id));
    for (const id of expIds) if (!actIds.has(id)) addError(`api/_lib/constants.js RECIPIENTS missing "${id}"`);
    for (const id of actIds) if (!expIds.has(id)) addError(`api/_lib/constants.js RECIPIENTS unexpected "${id}"`);
    const expSeeds = (atelierData.defaultLetters || []).map((l) => l.id).join(",");
    const actSeeds = (mod.exports.SEED_LETTERS || []).map((l) => l.id).join(",");
    if (expSeeds !== actSeeds) addError(`constants.js SEED_LETTERS (${actSeeds}) != defaultLetters (${expSeeds})`);
  } catch (err) { addError(`Failed to validate api/_lib/constants.js: ${err.message}`); }
}

const vercelPath = path.join(ROOT, "vercel.json");
if (!isFile(vercelPath)) addError("Missing vercel.json");
else try {
  const vc = JSON.parse(readText(vercelPath));
  if (vc.installCommand === "") addError('vercel.json must not disable npm dependency installation with installCommand: ""');
  if (!vc.rewrites?.some((r) => r?.source === "/members/:id" && r.destination === "/member.html")) addError('vercel.json must rewrite "/members/:id" -> "/member.html"');
  for (const s of ["/package.json", "/tests/:path*", "/scripts/:name.mjs"]) {
    if (!vc.redirects?.some((r) => r?.source === s && r.destination)) addError(`vercel.json redirects must protect "${s}"`);
  }
  const gRule = vc.headers?.find((r) => r?.source === "/(.*)" && Array.isArray(r.headers));
  if (!gRule) addError('vercel.json must include global "/(.*)" headers');
  else {
    const map = new Map(gRule.headers.filter((h) => h?.key && h?.value).map((h) => [h.key.toLowerCase(), h.value.trim()]));
    for (const h of ["Content-Security-Policy", "X-Frame-Options", "X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy"]) {
      if (!map.get(h.toLowerCase())) addError(`vercel.json missing global header "${h}"`);
    }
  }
} catch (err) { addError(`Invalid JSON in vercel.json: ${err.message}`); }

const robotsPath = path.join(ROOT, "robots.txt");
if (!isFile(robotsPath) || !/^Disallow:\s*\/api\/\s*$/m.test(readText(robotsPath))) addError('robots.txt must exist and contain "Disallow: /api/"');

if (errors.length > 0) {
  console.error(`Build verification FAILED (${errors.length} error${errors.length === 1 ? "" : "s"}):`);
  errors.forEach((e) => console.error(`  - ${e}`));
  process.exit(1);
}
console.log(`Build verification PASSED: ${scriptFiles.length} scripts, ${motionSummary.join(", ")}, ${apiFiles.length} api files, ${checkedRefs.size} HTML asset refs, HTML IDs (${htmlIdSummary.join(", ")}), ${cssFiles.length} CSS files, vercel.json, robots.txt, and all data cross-references verified.`);
