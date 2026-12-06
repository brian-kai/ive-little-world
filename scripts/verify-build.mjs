import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const errors = [];

function addError(message) {
  errors.push(message);
}

function stripHtmlComments(html) {
  return html.replace(/<!--[\s\S]*?-->/g, "");
}

function stripCssCommentsAndStrings(css) {
  let out = "";
  let i = 0;
  const len = css.length;
  while (i < len) {
    const ch = css[i];
    const next = css[i + 1];

    // Block comment
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(css[i] === "*" && css[i + 1] === "/")) {
        i += 1;
      }
      i += 2;
      continue;
    }

    // Quoted string
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      while (i < len) {
        if (css[i] === "\\") {
          i += 2;
          continue;
        }
        if (css[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    out += ch;
    i += 1;
  }
  return out;
}

// 1. Check JS/MJS syntax via `node --check`
const scriptsDir = path.join(ROOT, "scripts");
const scriptFiles = fs
  .readdirSync(scriptsDir)
  .filter((name) => name.endsWith(".js") || name.endsWith(".mjs"))
  .sort();

if (scriptFiles.length === 0) {
  addError("No script files found in scripts/");
} else {
  for (const file of scriptFiles) {
    const fullPath = path.join(scriptsDir, file);
    try {
      execFileSync(process.execPath, ["--check", fullPath], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"]
      });
    } catch (err) {
      addError(`Syntax check failed for scripts/${file}: ${err.stderr || err.message}`);
    }
  }
}

// 2 & 3. Check index.html and member.html local assets and unique IDs
const checkedRefs = new Set();
const htmlIdSummary = [];

function isRouteOnlyLink(cleanRel) {
  return (
    cleanRel === "/" ||
    cleanRel === "/member" ||
    cleanRel === "/member/" ||
    cleanRel === "/concerts" ||
    cleanRel === "/concerts/" ||
    /^\/members\/[a-z0-9-]+\/?$/i.test(cleanRel)
  );
}

function checkHtmlFile(relPath) {
  const htmlPath = path.join(ROOT, relPath);
  if (!fs.existsSync(htmlPath) || !fs.statSync(htmlPath).isFile()) {
    addError(`Missing required HTML file: ${relPath}`);
    return;
  }

  const rawHtml = fs.readFileSync(htmlPath, "utf8");
  const cleanHtml = stripHtmlComments(rawHtml);

  const refRegex = /\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let refMatch;
  while ((refMatch = refRegex.exec(cleanHtml)) !== null) {
    const value = (refMatch[1] ?? refMatch[2] ?? "").trim();
    if (
      !value ||
      value.startsWith("http://") ||
      value.startsWith("https://") ||
      value.startsWith("//") ||
      value.startsWith("#") ||
      value.startsWith("data:") ||
      value.startsWith("mailto:") ||
      value.startsWith("tel:") ||
      value.startsWith("javascript:")
    ) {
      continue;
    }
    const cleanRel = value.split(/[?#]/)[0];
    if (!cleanRel || isRouteOnlyLink(cleanRel)) continue;

    let decodedRel;
    try {
      decodedRel = decodeURIComponent(cleanRel).replace(/^\/+/, "");
    } catch {
      addError(`Malformed URI reference in ${relPath}: "${value}"`);
      continue;
    }
    if (!decodedRel) continue;

    const resolved = path.resolve(ROOT, decodedRel);
    checkedRefs.add(`${relPath}:${cleanRel}`);
    if (
      !resolved.startsWith(ROOT + path.sep) ||
      !fs.existsSync(resolved) ||
      !fs.statSync(resolved).isFile()
    ) {
      addError(`Missing local asset referenced in ${relPath}: "${value}" -> ${resolved}`);
    }
  }

  const tagRegex = /<([a-zA-Z][\w:-]*)\b([^>]*)>/g;
  const idCounts = new Map();
  let tagMatch;
  while ((tagMatch = tagRegex.exec(cleanHtml)) !== null) {
    const attrs = tagMatch[2];
    const idAttrRegex = /(?:^|\s)id\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
    let idMatch;
    while ((idMatch = idAttrRegex.exec(attrs)) !== null) {
      const idVal = idMatch[1] ?? idMatch[2];
      idCounts.set(idVal, (idCounts.get(idVal) || 0) + 1);
    }
  }

  for (const [idVal, count] of idCounts.entries()) {
    if (count > 1) {
      addError(`Duplicate id="${idVal}" found ${count} times in ${relPath}`);
    }
  }

  if (relPath === "concerts.html") {
    const requiredUploadIds = [
      "concert-open-upload-btn",
      "concert-upload-section",
      "concert-upload-panel",
      "concert-upload-form",
      "concert-dropzone",
      "concert-file-input",
      "concert-youtube-input",
      "concert-upload-submit",
      "concert-upload-status"
    ];
    for (const reqId of requiredUploadIds) {
      if (!idCounts.has(reqId)) {
        addError(`concerts.html is missing required upload ID: "${reqId}"`);
      }
    }
  }

  htmlIdSummary.push(`${relPath}:${idCounts.size}`);
}

checkHtmlFile("index.html");
checkHtmlFile("member.html");
checkHtmlFile("concerts.html");

// 4. Check balanced braces in styles/*.css
const stylesDir = path.join(ROOT, "styles");
const cssFiles = fs
  .readdirSync(stylesDir)
  .filter((name) => name.endsWith(".css"))
  .sort();

if (!cssFiles.includes("concert-vault.css")) {
  addError("Missing required stylesheet: styles/concert-vault.css");
}

if (cssFiles.length === 0) {
  addError("No CSS files found in styles/");
} else {
  for (const file of cssFiles) {
    const cssPath = path.join(stylesDir, file);
    const cssText = fs.readFileSync(cssPath, "utf8");
    const stripped = stripCssCommentsAndStrings(cssText);
    let depth = 0;
    let unbalanced = false;
    for (let i = 0; i < stripped.length; i += 1) {
      if (stripped[i] === "{") depth += 1;
      else if (stripped[i] === "}") {
        depth -= 1;
        if (depth < 0) {
          unbalanced = true;
          break;
        }
      }
    }
    if (unbalanced || depth !== 0) {
      addError(`Unbalanced braces in styles/${file} (final depth=${depth})`);
    }
  }
}

// 5. Evaluate data scripts in vm and cross-validate references
const sandbox = { window: {}, URL };
const context = vm.createContext(sandbox);
const dataFiles = [
  "scripts/data.js",
  "scripts/stage-data.js",
  "scripts/quiz-data.js",
  "scripts/member-profiles-data.js",
  "scripts/concert-data.js",
  "scripts/concert-vault.js"
];

for (const relFile of dataFiles) {
  const fullPath = path.join(ROOT, relFile);
  if (!fs.existsSync(fullPath)) {
    addError(`Missing required data file: ${relFile}`);
    continue;
  }
  try {
    const code = fs.readFileSync(fullPath, "utf8");
    vm.runInContext(code, context, { filename: relFile });
  } catch (err) {
    addError(`Failed to evaluate ${relFile} in vm: ${err.message}`);
  }
}

const atelierData = context.window.ATELIER_DATA;
const stageData = context.window.ATELIER_STAGE_DATA;
const quizData = context.window.ATELIER_QUIZ_DATA;
const memberProfilesData = context.window.ATELIER_MEMBER_PROFILES;
const concertData = context.window.CONCERT_DATA;
const concertVaultApi = context.ATELIER_CONCERT_VAULT || context.CONCERT_VAULT;

if (!atelierData || typeof atelierData !== "object") {
  addError("window.ATELIER_DATA was not populated by scripts/data.js");
} else {
  const memberIds = new Set((atelierData.members || []).map((m) => m.id));
  const eraIds = new Set((atelierData.discography || []).map((e) => e.id));
  const trackIds = new Set((atelierData.soundtrack || []).map((t) => t.id));
  const stageIds = new Set(
    stageData && Array.isArray(stageData.stages)
      ? stageData.stages.map((s) => s.id)
      : []
  );

  for (const member of atelierData.members || []) {
    if (!member.photo) {
      addError(`Member "${member.id}" is missing photo path`);
      continue;
    }
    const photoPath = path.resolve(ROOT, member.photo);
    if (!fs.existsSync(photoPath) || !fs.statSync(photoPath).isFile()) {
      addError(`Member "${member.id}" photo missing on disk: ${member.photo}`);
    }
  }

  if (!stageData || !Array.isArray(stageData.stages) || stageData.stages.length === 0) {
    addError("window.ATELIER_STAGE_DATA.stages is missing or empty");
  } else {
    for (const stage of stageData.stages) {
      if (!eraIds.has(stage.eraId)) {
        addError(`Stage "${stage.id}" references unknown eraId "${stage.eraId}"`);
      }
      if (!trackIds.has(stage.trackId)) {
        addError(`Stage "${stage.id}" references unknown trackId "${stage.trackId}"`);
      }
      if (typeof stage.photoAlt !== "string" || !stage.photoAlt.trim()) {
        addError(`Stage "${stage.id}" is missing photoAlt`);
      }
      if (typeof stage.photoCredit !== "string" || !stage.photoCredit.trim()) {
        addError(`Stage "${stage.id}" is missing photoCredit`);
      }
      if (typeof stage.photo !== "string" || !stage.photo.trim()) {
        addError(`Stage "${stage.id}" is missing photo path`);
        continue;
      }
      const photoPath = path.resolve(ROOT, stage.photo.trim());
      if (!photoPath.startsWith(ROOT + path.sep) || !fs.existsSync(photoPath)) {
        addError(`Stage "${stage.id}" photo missing on disk: ${stage.photo}`);
      } else {
        const stat = fs.statSync(photoPath);
        if (!stat.isFile() || stat.size <= 0) {
          addError(`Stage "${stage.id}" photo is not a non-empty file: ${stage.photo}`);
        }
      }
    }
  }

  if (!quizData || !quizData.results) {
    addError("window.ATELIER_QUIZ_DATA.results is missing");
  } else {
    const resultsList = Array.isArray(quizData.results)
      ? quizData.results
      : Object.values(quizData.results);
    if (resultsList.length === 0) {
      addError("window.ATELIER_QUIZ_DATA.results is empty");
    }
    for (const result of resultsList) {
      if (!eraIds.has(result.eraId)) {
        addError(`Quiz result "${result.eraId}" references unknown eraId`);
      }
      if (!trackIds.has(result.trackId)) {
        addError(`Quiz result "${result.eraId}" references unknown trackId "${result.trackId}"`);
      }
      if (!memberIds.has(result.defaultMuseId)) {
        addError(`Quiz result "${result.eraId}" references unknown defaultMuseId "${result.defaultMuseId}"`);
      }
    }
  }

  if (!memberProfilesData || typeof memberProfilesData !== "object") {
    addError("window.ATELIER_MEMBER_PROFILES was not populated by scripts/member-profiles-data.js");
  } else {
    if (!Array.isArray(memberProfilesData.memberOrder)) {
      addError("ATELIER_MEMBER_PROFILES.memberOrder must be an array");
    } else {
      const orderSet = new Set(memberProfilesData.memberOrder);
      if (
        memberProfilesData.memberOrder.length !== memberIds.size ||
        orderSet.size !== memberIds.size
      ) {
        addError(
          `ATELIER_MEMBER_PROFILES.memberOrder must list all ${memberIds.size} members without duplicates`
        );
      }
      for (const id of memberIds) {
        if (!orderSet.has(id)) {
          addError(`ATELIER_MEMBER_PROFILES.memberOrder is missing member "${id}"`);
        }
      }
    }

    const profiles = memberProfilesData.profiles;
    if (!profiles || typeof profiles !== "object") {
      addError("ATELIER_MEMBER_PROFILES.profiles is missing");
    } else {
      for (const id of memberIds) {
        const profile = profiles[id];
        if (!profile || typeof profile !== "object") {
          addError(`ATELIER_MEMBER_PROFILES.profiles is missing entry for "${id}"`);
          continue;
        }
        if (profile.id !== id) {
          addError(`ATELIER_MEMBER_PROFILES.profiles["${id}"].id mismatch: "${profile.id}"`);
        }
        if (
          !Array.isArray(profile.chord) ||
          profile.chord.length !== 5 ||
          !profile.chord.every((f) => typeof f === "number" && Number.isFinite(f) && f > 0)
        ) {
          addError(`Profile "${id}" must have chord array of 5 positive finite numbers`);
        }

        if (profile.soloSpotlight && typeof profile.soloSpotlight === "object") {
          if (!eraIds.has(profile.soloSpotlight.eraId)) {
            addError(`Profile "${id}" soloSpotlight references unknown eraId "${profile.soloSpotlight.eraId}"`);
          }
          if (!trackIds.has(profile.soloSpotlight.trackId)) {
            addError(`Profile "${id}" soloSpotlight references unknown trackId "${profile.soloSpotlight.trackId}"`);
          }
        } else {
          addError(`Profile "${id}" is missing soloSpotlight`);
        }

        if (!Array.isArray(profile.milestones) || profile.milestones.length === 0) {
          addError(`Profile "${id}" milestones must be a non-empty array`);
        } else {
          for (const ms of profile.milestones) {
            if (!ms || !eraIds.has(ms.eraId)) {
              addError(`Profile "${id}" milestone references unknown eraId "${ms && ms.eraId}"`);
            }
          }
        }

        if (!Array.isArray(profile.credits) || profile.credits.length === 0) {
          addError(`Profile "${id}" credits must be a non-empty array`);
        } else {
          for (const cr of profile.credits) {
            if (!cr || !eraIds.has(cr.eraId)) {
              addError(`Profile "${id}" credit "${cr && cr.song}" references unknown eraId "${cr && cr.eraId}"`);
            }
            if (!cr || !trackIds.has(cr.trackId)) {
              addError(`Profile "${id}" credit "${cr && cr.song}" references unknown trackId "${cr && cr.trackId}"`);
            }
          }
        }

        if (!Array.isArray(profile.featuredStages) || profile.featuredStages.length === 0) {
          addError(`Profile "${id}" featuredStages must be a non-empty array`);
        } else {
          for (const fsItem of profile.featuredStages) {
            if (!fsItem || !stageIds.has(fsItem.stageId)) {
              addError(`Profile "${id}" featuredStages references unknown stageId "${fsItem && fsItem.stageId}"`);
            }
          }
        }
      }
    }
  }
}

if (!concertData || typeof concertData !== "object") {
  addError("window.CONCERT_DATA was not populated by scripts/concert-data.js");
} else {
  const categoryIds = new Set();
  if (!Array.isArray(concertData.categories) || concertData.categories.length === 0) {
    addError("window.CONCERT_DATA.categories must be a non-empty array");
  } else {
    for (const cat of concertData.categories) {
      if (!cat || typeof cat.id !== "string" || !cat.id.trim()) {
        addError("CONCERT_DATA.categories contains entry with missing id");
        continue;
      }
      if (categoryIds.has(cat.id)) {
        addError(`Duplicate concert category id "${cat.id}"`);
      }
      categoryIds.add(cat.id);
    }
  }

  if (!Array.isArray(concertData.concerts) || concertData.concerts.length === 0) {
    addError("window.CONCERT_DATA.concerts must be a non-empty array");
  } else {
    const seenConcertIds = new Set();
    for (const entry of concertData.concerts) {
      const label = entry && entry.id ? entry.id : "(unknown)";
      if (!entry || typeof entry.id !== "string" || !entry.id.trim()) {
        addError("CONCERT_DATA.concerts contains entry with missing id");
        continue;
      }
      if (seenConcertIds.has(entry.id)) {
        addError(`Duplicate concert id "${entry.id}" in CONCERT_DATA.concerts`);
      }
      seenConcertIds.add(entry.id);

      if (concertVaultApi && typeof concertVaultApi.validateConcert === "function") {
        const res = concertVaultApi.validateConcert(entry);
        if (!res.valid) {
          addError(`Concert "${label}" failed validateConcert(): ${res.errors.join("; ")}`);
        }
      }

      if (!categoryIds.has(entry.category)) {
        addError(`Concert "${label}" references unknown category "${entry.category}"`);
      }

      if (entry.source && entry.source.type === "local") {
        const srcRel = typeof entry.source.src === "string" ? entry.source.src.trim() : "";
        const resolvedSrc = path.resolve(ROOT, srcRel);
        if (
          !srcRel ||
          !resolvedSrc.startsWith(ROOT + path.sep) ||
          !fs.existsSync(resolvedSrc) ||
          !fs.statSync(resolvedSrc).isFile() ||
          fs.statSync(resolvedSrc).size <= 0
        ) {
          addError(`Concert "${label}" local video missing or empty on disk: "${srcRel}"`);
        }

        if (entry.source.poster) {
          const posterRel = String(entry.source.poster).trim();
          const resolvedPoster = path.resolve(ROOT, posterRel);
          if (
            !resolvedPoster.startsWith(ROOT + path.sep) ||
            !fs.existsSync(resolvedPoster) ||
            !fs.statSync(resolvedPoster).isFile() ||
            fs.statSync(resolvedPoster).size <= 0
          ) {
            addError(`Concert "${label}" local poster missing or empty on disk: "${posterRel}"`);
          }
        }
      } else if (entry.source && entry.source.type === "youtube") {
        const ytId =
          concertVaultApi && typeof concertVaultApi.parseYouTubeId === "function"
            ? concertVaultApi.parseYouTubeId(entry.source.src)
            : null;
        if (!ytId) {
          addError(`Concert "${label}" has unparseable YouTube src: "${entry.source.src}"`);
        }
      } else {
        addError(`Concert "${label}" has unsupported source.type`);
      }
    }
  }
}

// 6. Check all JS/MJS files under api/ via `node --check` and cross-validate backend constants
function collectJsFilesRecursive(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectJsFilesRecursive(full));
    } else if (entry.isFile() && (entry.name.endsWith(".js") || entry.name.endsWith(".mjs"))) {
      results.push(full);
    }
  }
  return results;
}

const apiDir = path.join(ROOT, "api");
const apiFiles = collectJsFilesRecursive(apiDir);
if (apiFiles.length === 0) {
  addError("No backend API files found under api/");
} else {
  for (const fullPath of apiFiles) {
    const rel = path.relative(ROOT, fullPath);
    try {
      execFileSync(process.execPath, ["--check", fullPath], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"]
      });
    } catch (err) {
      addError(`Syntax check failed for ${rel}: ${err.stderr || err.message}`);
    }
  }
}

const constantsPath = path.join(ROOT, "api", "_lib", "constants.js");
if (!fs.existsSync(constantsPath)) {
  addError("Missing backend constants file: api/_lib/constants.js");
} else if (atelierData && typeof atelierData === "object") {
  try {
    const mod = { exports: {} };
    const fn = new Function("module", "exports", fs.readFileSync(constantsPath, "utf8"));
    fn(mod, mod.exports);
    const backendConstants = mod.exports;

    const expectedRecipientIds = new Set(["OT6", ...(atelierData.members || []).map((m) => m.id)]);
    const actualRecipientIds = new Set((backendConstants.RECIPIENTS || []).map((r) => r.id));
    for (const id of expectedRecipientIds) {
      if (!actualRecipientIds.has(id)) {
        addError(`api/_lib/constants.js RECIPIENTS is missing recipient id "${id}"`);
      }
    }
    for (const id of actualRecipientIds) {
      if (!expectedRecipientIds.has(id)) {
        addError(`api/_lib/constants.js RECIPIENTS has unexpected recipient id "${id}"`);
      }
    }

    const expectedSeedIds = (atelierData.defaultLetters || []).map((l) => l.id);
    const actualSeedIds = (backendConstants.SEED_LETTERS || []).map((l) => l.id);
    if (expectedSeedIds.join(",") !== actualSeedIds.join(",")) {
      addError(
        `api/_lib/constants.js SEED_LETTERS IDs (${actualSeedIds.join(",")}) do not match scripts/data.js defaultLetters IDs (${expectedSeedIds.join(",")})`
      );
    }
  } catch (err) {
    addError(`Failed to validate api/_lib/constants.js: ${err.message}`);
  }
}

// 7. Validate vercel.json syntax, installCommand, /members/:id rewrite, redirects, and security headers
const vercelJsonPath = path.join(ROOT, "vercel.json");
if (!fs.existsSync(vercelJsonPath)) {
  addError("Missing vercel.json");
} else {
  try {
    const vercelCfg = JSON.parse(fs.readFileSync(vercelJsonPath, "utf8"));
    if (vercelCfg.installCommand === "") {
      addError('vercel.json must not disable npm dependency installation with installCommand: ""');
    }
    const hasMemberRewrite =
      Array.isArray(vercelCfg.rewrites) &&
      vercelCfg.rewrites.some(
        (rule) =>
          rule &&
          rule.source === "/members/:id" &&
          rule.destination === "/member.html"
      );
    if (!hasMemberRewrite) {
      addError('vercel.json must include a rewrite from "/members/:id" to "/member.html"');
    }

    const requiredRedirects = ["/package.json", "/tests/:path*", "/scripts/:name.mjs"];
    if (!Array.isArray(vercelCfg.redirects)) {
      addError('vercel.json must include a "redirects" array protecting internal files');
    } else {
      for (const reqSource of requiredRedirects) {
        const hasRule = vercelCfg.redirects.some(
          (rule) =>
            rule &&
            rule.source === reqSource &&
            typeof rule.destination === "string" &&
            rule.destination.length > 0
        );
        if (!hasRule) {
          addError(`vercel.json redirects must protect "${reqSource}"`);
        }
      }
    }

    const globalHeaderRule = Array.isArray(vercelCfg.headers)
      ? vercelCfg.headers.find(
          (rule) => rule && rule.source === "/(.*)" && Array.isArray(rule.headers)
        )
      : null;

    if (!globalHeaderRule) {
      addError('vercel.json must include a global "/(.*)" header rule');
    } else {
      const headerMap = new Map();
      for (const h of globalHeaderRule.headers) {
        if (h && typeof h.key === "string" && typeof h.value === "string") {
          headerMap.set(h.key.toLowerCase(), h.value.trim());
        }
      }
      const requiredHeaders = [
        "Content-Security-Policy",
        "X-Frame-Options",
        "X-Content-Type-Options",
        "Referrer-Policy",
        "Permissions-Policy"
      ];
      for (const headerName of requiredHeaders) {
        const val = headerMap.get(headerName.toLowerCase());
        if (!val) {
          addError(`vercel.json "/(.*)" rule must define non-empty "${headerName}" header`);
        }
      }
    }
  } catch (err) {
    addError(`Invalid JSON in vercel.json: ${err.message}`);
  }
}

// 8. Verify robots.txt exists at repo root and disallows /api/
const robotsTxtPath = path.join(ROOT, "robots.txt");
if (!fs.existsSync(robotsTxtPath) || !fs.statSync(robotsTxtPath).isFile()) {
  addError("Missing robots.txt at repository root");
} else {
  const robotsText = fs.readFileSync(robotsTxtPath, "utf8");
  if (!/^Disallow:\s*\/api\/\s*$/m.test(robotsText)) {
    addError('robots.txt must contain "Disallow: /api/"');
  }
}

if (errors.length > 0) {
  console.error(`Build verification FAILED (${errors.length} error${errors.length === 1 ? "" : "s"}):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `Build verification PASSED: ${scriptFiles.length} scripts, ${apiFiles.length} api files, ${checkedRefs.size} HTML asset refs, HTML IDs (${htmlIdSummary.join(", ")}), ${cssFiles.length} CSS files, vercel.json, robots.txt, and all data cross-references verified.`
);
