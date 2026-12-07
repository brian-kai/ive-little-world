import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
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
console.log(`Build verification PASSED: ${scriptFiles.length} scripts, ${apiFiles.length} api files, ${checkedRefs.size} HTML asset refs, HTML IDs (${htmlIdSummary.join(", ")}), ${cssFiles.length} CSS files, vercel.json, robots.txt, and all data cross-references verified.`);
