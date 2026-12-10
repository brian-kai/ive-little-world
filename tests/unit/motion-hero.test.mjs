import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { forAll, genInt } from "./_lib/prop.mjs";
import { DISTANCE, DURATION, LIMITS, SCALE, STAGGER, springEase } from "../../scripts/motion/tokens.js";
import {
  CADENCE, CROP_MARK, HERO_ATTR, HERO_ROOTS, LCP_TEXT, ORNAMENT_ATTR, PLATE_ZOOM, REFRESH_BUDGET_MS,
  REFRESH_SEAL_SETTLE_MS, SEAL_SCALE_FROM, SEAL_SETTLE_MS, SPRING_TOLERANCE_MS, TITLE_AT, TRANSFORM_KEYS,
  animatedCount, beatEnd, beatMovesTransform, cropMarkPaths, heroPlan, isHeroPage,
  planEnd, preHideSelectors, sealSpring, staggerStepFor, switchPlan
} from "../../scripts/motion/hero-plan.js";
import hero, { buildCropMarks } from "../../scripts/motion/hero.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const read = (file) => fs.readFileSync(path.join(repoRoot, file), "utf8");

const PAGES = /** @type {const} */ (["home", "member", "concerts"]);
const HTML = { home: read("index.html"), member: read("member.html"), concerts: read("concerts.html") };
const MEMBER_SCRIPT = read("scripts/member-page.js");
const EASES = new Set(["editorial", "out", "inOut", "seal"]);
const DURATIONS = new Set([...Object.values(DURATION), SEAL_SETTLE_MS, REFRESH_SEAL_SETTLE_MS, REFRESH_BUDGET_MS]);

/** Every beat of every plan (entrances + member switch). */
const allBeats = () => [...PAGES.flatMap((p) => heroPlan(p)), ...switchPlan()];

/** The [hero] section of styles/motion.css, comments stripped, as { selectors, body } rules. */
function heroCssRules() {
  const css = read("styles/motion.css");
  const start = css.indexOf("/* ===== [hero]");
  const end = css.indexOf("/* ===== [/hero]");
  assert.ok(start >= 0 && end > start, "[hero] section markers present");
  const section = css.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, "");
  return section.split("}").map((chunk) => chunk.trim()).filter(Boolean).map((chunk) => {
    const [selectorText, body] = chunk.split("{");
    return { selectors: selectorText.split(",").map((s) => s.trim().replace(/\s+/g, " ")), body: body.trim() };
  });
}

/** Simple-selector tokens (#id, .class, [attr], [attr="value"]) of a selector list. */
function selectorTokens(selector) {
  return [...selector.matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g)].map(([, id, cls, attr, value]) => ({ id, cls, attr, value }));
}

/** Whether a token occurs in a markup source (static HTML or a render template). */
function tokenInMarkup(token, source) {
  if (token.id) return source.includes(`id="${token.id}"`);
  if (token.cls) return new RegExp(`class="[^"]*\\b${token.cls}\\b[^"]*"`).test(source);
  if (token.value !== undefined) return source.includes(`${token.attr}="${token.value}"`);
  return new RegExp(`\\s${token.attr}[\\s>=/]`).test(source);
}

/** Decorative hero SVG ornaments (outer <svg> markup) in an HTML source. */
function ornamentsIn(source) {
  const out = [];
  const re = /<svg\b[^>]*data-motion-hero-ornament="(\w+)"[^>]*>/g;
  for (let m = re.exec(source); m; m = re.exec(source)) {
    let depth = 1;
    let i = re.lastIndex;
    const tag = /<(\/?)svg\b[^>]*>/g;
    tag.lastIndex = i;
    for (let t = tag.exec(source); t; t = tag.exec(source)) {
      depth += t[1] ? -1 : 1;
      if (!depth) { i = t.index + t[0].length; break; }
    }
    out.push({ kind: m[1], open: m[0], markup: source.slice(m.index, i) });
  }
  return out;
}

/** Minimal DOM stand-in for buildCropMarks(). */
const fakeDoc = {
  createElementNS(ns, tagName) {
    return {
      ns, tagName, attrs: new Map(), children: [],
      setAttribute(name, value) { this.attrs.set(name, String(value)); },
      appendChild(child) { this.children.push(child); return child; }
    };
  }
};

test("hero plans: known pages only, empty when entrances may not run", () => {
  for (const page of PAGES) {
    assert.ok(isHeroPage(page));
    assert.ok(heroPlan(page).length > 0, `${page} has a plan`);
    assert.deepEqual(heroPlan(page, { entrances: false }), [], `${page}: no entrance when disabled/reduced`);
  }
  for (const page of ["unknown", "", null, undefined, "__proto__"]) assert.deepEqual(heroPlan(page), []);
  assert.ok(switchPlan().length > 0);
  assert.deepEqual(switchPlan({ entrances: false }), []);
  assert.ok(Object.isFrozen(heroPlan("home")) && Object.isFrozen(heroPlan("home")[0].from), "plans are immutable");
});

test("beats use tokens, explicit start values and editorial-scale distances", () => {
  for (const page of [...PAGES, "switch"]) {
    const plan = page === "switch" ? switchPlan() : heroPlan(page);
    assert.equal(new Set(plan.map((b) => b.id)).size, plan.length, `${page}: unique beat ids`);
    for (const b of plan) {
      const where = `${page}/${b.id}`;
      assert.ok(EASES.has(b.ease), `${where}: known ease`);
      assert.ok(DURATIONS.has(b.duration), `${where}: duration comes from the tokens`);
      assert.equal(b.at % CADENCE, 0, `${where}: starts on the ${CADENCE} ms cadence grid`);
      assert.ok(Object.keys(b.from).length > 0, `${where}: explicit start values`);
      for (const key of Object.keys(b.from)) assert.ok(key === "opacity" || TRANSFORM_KEYS.includes(key), `${where}: animates only transform/opacity (${key})`);
      if (b.from.opacity !== undefined) assert.equal(b.from.opacity, 0, `${where}: fades from 0`);
      for (const axis of ["x", "y"]) if (b.from[axis] !== undefined) assert.ok(Math.abs(b.from[axis]) <= DISTANCE.lg, `${where}: ${axis} ≤ DISTANCE.lg`);
      if (b.step !== undefined) assert.ok(Object.values(STAGGER).includes(b.step), `${where}: stagger step is a token`);
      if (b.draw) {
        assert.ok(b.hide && b.selector.includes(`[${ORNAMENT_ATTR}=`), `${where}: draw beats target hidden ornaments`);
        assert.ok(b.duration === DURATION.draw && b.ease === "inOut", `${where}: hairlines draw over DURATION.draw with EASE.inOut`);
      }
      if (b.ease === "seal") {
        assert.equal(b.from.scale, SEAL_SCALE_FROM);
        assert.ok(SEAL_SCALE_FROM > 0.5 && SEAL_SCALE_FROM < SCALE.enter, "seal pops from a modest scale");
      }
    }
  }
});

test("rhythm: h1 within 150 ms, overlapping beats, sequence ends within the entrance budget", () => {
  assert.ok(TITLE_AT > 0 && TITLE_AT <= 150, `TITLE_AT=${TITLE_AT}`);
  for (const page of PAGES) {
    const plan = heroPlan(page);
    const h1IsLcp = LCP_TEXT[page].some((sel) => /\btitle\b/.test(sel));
    assert.equal(plan.find((b) => b.id === "title")?.at, h1IsLcp ? undefined : TITLE_AT, `${page}: h1 beat at TITLE_AT (none when the h1 is LCP text)`);
    assert.equal(Math.min(...plan.map((b) => b.at)), 0, `${page}: starts immediately`);
    const end = planEnd(plan);
    assert.ok(end >= 1000 && end <= LIMITS.maxEntranceMs, `${page}: ends at ${end} ms`);
    // Beats overlap: every beat starts before the previous ones have all ended.
    const sorted = [...plan].sort((a, b) => a.at - b.at);
    for (let i = 1; i < sorted.length; i += 1) {
      const prevEnd = Math.max(...sorted.slice(0, i).map((b) => b.at + b.duration));
      assert.ok(sorted[i].at < prevEnd, `${page}/${sorted[i].id} overlaps the beats before it`);
    }
  }
  assert.ok(planEnd(switchPlan(), {}, REFRESH_BUDGET_MS) <= REFRESH_BUDGET_MS, "member switch refresh within DURATION.slow");
});

test("stagger caps keep any sibling count within the budget (property)", async () => {
  const plans = [...PAGES.map((p) => [heroPlan(p), LIMITS.maxEntranceMs]), [switchPlan(), REFRESH_BUDGET_MS]];
  await forAll(
    "hero plan budget",
    (rng) => ({ which: genInt(0, plans.length - 1)(rng), counts: Array.from({ length: 16 }, () => genInt(0, 400)(rng)) }),
    ({ which, counts }) => {
      const [plan, budget] = plans[which];
      const byId = Object.fromEntries(plan.map((b, i) => [b.id, counts[i % counts.length]]));
      assert.ok(planEnd(plan, byId, budget) <= budget, `plan ends within ${budget} ms`);
      for (const b of plan) {
        const n = byId[b.id];
        const step = staggerStepFor(b, n, budget);
        assert.ok(step >= 0 && step <= (b.step ?? 0), "step never grows");
        assert.ok(step * Math.max(0, animatedCount(n) - 1) <= STAGGER.maxTotal + 1e-6, "spread ≤ STAGGER.maxTotal");
        assert.ok(beatEnd(b, n, budget) <= budget, `${b.id} ends within budget`);
      }
      return true;
    },
    { runs: 300 }
  );
  assert.equal(animatedCount(1000), LIMITS.maxStaggerItems);
  assert.equal(animatedCount(-4), 0);
  assert.equal(animatedCount(Number.NaN), 0);
  assert.equal(beatEnd(heroPlan("home")[0], 0), 0, "an empty group takes no time");
});

test("seal spring is the bouncy preset compressed into its budget; the shared preset is untouched", () => {
  const shared = springEase("bouncy");
  const before = { settling: shared.settlingDuration, duration: shared.duration };
  for (const [settle, at, budget] of [[SEAL_SETTLE_MS, heroPlan("home").find((b) => b.id === "seal").at, LIMITS.maxEntranceMs], [REFRESH_SEAL_SETTLE_MS, switchPlan().find((b) => b.id === "seal").at, REFRESH_BUDGET_MS]]) {
    const ease = sealSpring(settle);
    assert.equal(sealSpring(settle), ease, "cached instance");
    assert.notEqual(ease, shared, "never the shared springEase instance");
    assert.ok(ease.settlingDuration <= settle + SPRING_TOLERANCE_MS, `settles in ${ease.settlingDuration} ms (target ${settle})`);
    assert.ok(at + ease.settlingDuration <= budget, "seal pop ends within its budget");
    const peak = Math.max(...Array.from({ length: 201 }, (_, i) => ease.ease(i / 200)));
    const scalePeak = SEAL_SCALE_FROM + (1 - SEAL_SCALE_FROM) * peak;
    assert.ok(scalePeak > 1 && scalePeak < SCALE.pop, `tiny badge pop (scale peak ${scalePeak.toFixed(3)})`);
  }
  assert.deepEqual({ settling: shared.settlingDuration, duration: shared.duration }, before);
  for (const page of ["home", "member"]) assert.equal(heroPlan(page).find((b) => b.id === "seal")?.duration, SEAL_SETTLE_MS);
});

test("LCP plates are never hidden; interactive elements only fade while their row rises", () => {
  const preHidden = new Set(preHideSelectors());
  for (const b of allBeats().filter((x) => x.media)) {
    assert.ok(!b.hide && b.from.opacity === undefined, `${b.id}: image keeps full opacity`);
    assert.deepEqual(Object.keys(b.from), ["scale"]);
    assert.equal(b.from.scale, PLATE_ZOOM);
    assert.ok(!preHidden.has(b.selector), "image never pre-hidden");
  }
  assert.equal(PLATE_ZOOM, 2 - SCALE.enter);
  for (const page of PAGES) {
    const plan = heroPlan(page);
    for (const b of plan.filter((x) => ["masthead", "cta", "actions", "toc"].includes(x.id))) {
      assert.equal(beatMovesTransform(b), false, `${page}/${b.id}: opacity only`);
    }
    for (const b of plan.filter((x) => ["cta", "actions", "toc"].includes(x.id))) {
      const row = plan.find((x) => x.id === `${b.id}Row`);
      assert.ok(row && row.at === b.at && !row.hide && row.from.opacity === undefined && beatMovesTransform(row), `${page}/${b.id}: container carries the rise`);
    }
  }
});

test("LCP text is shown from first paint: no beat hides or moves it and CSS never pre-hides it", () => {
  const css = heroCssRules();
  assert.deepEqual(Object.keys(LCP_TEXT).sort(), [...PAGES].sort());
  for (const page of PAGES) {
    assert.ok(LCP_TEXT[page].length > 0, `${page}: LCP text declared`);
    for (const sel of LCP_TEXT[page]) {
      for (const token of selectorTokens(sel)) assert.ok(tokenInMarkup(token, HTML[page]), `${page}: ${JSON.stringify(token)} in the static markup`);
      const last = selectorTokens(sel).at(-1);
      for (const b of heroPlan(page)) {
        const targets = b.selector.split(",").map((part) => part.trim());
        assert.ok(!targets.includes(sel), `${page}/${b.id} does not target LCP text ${sel}`);
        const tail = selectorTokens(targets.at(-1) ?? "").at(-1);
        assert.notDeepEqual(tail, last, `${page}/${b.id}: no beat ends on the LCP node (${sel})`);
      }
      assert.ok(!preHideSelectors(page).includes(sel), `${page}: ${sel} never pre-hidden`);
      for (const rule of css) {
        assert.ok(!rule.selectors.some((s) => s.endsWith(sel)), `${page}: no [hero] CSS rule styles ${sel}`);
      }
    }
  }
});

test("pre-hidden selectors exist in the static markup; rendered ones in the render templates", () => {
  for (const page of PAGES) {
    assert.ok(selectorTokens(HERO_ROOTS[page]).every((t) => tokenInMarkup(t, HTML[page])), `${page}: hero root present`);
    for (const b of heroPlan(page)) {
      const source = b.absent ? MEMBER_SCRIPT + HTML[page] : HTML[page];
      if (b.absent && b.draw) continue; // crop marks built by hero.js (see buildCropMarks test)
      for (const token of selectorTokens(b.selector)) assert.ok(tokenInMarkup(token, source), `${page}/${b.id}: ${JSON.stringify(token)} present`);
    }
  }
  for (const b of switchPlan()) {
    for (const token of selectorTokens(b.selector)) assert.ok(tokenInMarkup(token, HTML.member) || tokenInMarkup(token, MEMBER_SCRIPT), `switch/${b.id}: ${JSON.stringify(token)} present`);
  }
  const pre = preHideSelectors();
  assert.equal(new Set(pre).size, pre.length, "deduplicated");
  for (const page of PAGES) {
    for (const b of heroPlan(page)) assert.equal(pre.includes(b.selector), Boolean(b.hide && !b.absent), `${page}/${b.id}: pre-hide iff hidden static node`);
  }
  assert.deepEqual(preHideSelectors("nope"), []);
});

test("motion.css [hero]: pre-hide mirrors the plan and everything that hides or neutralizes is motion-ok scoped", () => {
  const rules = heroCssRules();
  const prehide = rules.find((r) => /opacity:\s*0;/.test(r.body));
  assert.ok(prehide, "first-paint pre-hide rule");
  assert.deepEqual(prehide.selectors, preHideSelectors().map((s) => `html.motion-ok:not(.motion-ready) ${s}`));
  for (const rule of rules) {
    const hides = /opacity:\s*0\b|visibility:\s*hidden|display:\s*none/.test(rule.body);
    const neutralizes = /transition:\s*none|animation:\s*none/.test(rule.body);
    const transforms = /(^|;)\s*transform:/.test(rule.body);
    if (hides || neutralizes || transforms) {
      for (const s of rule.selectors) assert.ok(s.startsWith("html.motion-ok"), `scoped under html.motion-ok: ${s}`);
    }
    if (hides) for (const s of rule.selectors) assert.ok(s.startsWith("html.motion-ok:not(.motion-ready) "), `CSS hides at first paint only: ${s}`);
    const zoom = /transform:\s*scale\(([\d.]+)\)/.exec(rule.body);
    if (zoom) assert.equal(Number(zoom[1]), PLATE_ZOOM, "CSS plate zoom equals PLATE_ZOOM");
    if (neutralizes) for (const s of rule.selectors) assert.ok(s.includes(`[${HERO_ATTR}]`), `transition neutralized only while the hero drives it: ${s}`);
    assert.ok(!/touch-action:\s*none/.test(rule.body), "no touch-action: none");
  }
  const origin = rules.find((r) => /transform-origin:\s*left center/.test(r.body));
  for (const b of PAGES.flatMap((p) => heroPlan(p)).filter((x) => x.from.scaleX !== undefined)) {
    assert.ok(origin?.selectors.includes(b.selector), `${b.id}: hairline grows from its left end`);
  }
  const ornament = rules.find((r) => r.selectors.includes(".hero-ornament"));
  assert.match(ornament.body, /pointer-events:\s*none/);
  assert.match(ornament.body, /position:\s*absolute/);
});

test("static SVG ornaments are decorative, text-free and match the crop-mark geometry", () => {
  const expected = { home: ["crop", "seal", "rule"], member: [], concerts: ["crop"] };
  const marks = cropMarkPaths();
  for (const page of PAGES) {
    const ornaments = ornamentsIn(HTML[page]);
    assert.deepEqual(ornaments.map((o) => o.kind).sort(), [...expected[page]].sort(), `${page}: ornaments`);
    for (const o of ornaments) {
      assert.match(o.open, /aria-hidden="true"/);
      assert.match(o.open, /focusable="false"/);
      assert.match(o.open, /class="hero-ornament hero-ornament--\w+"/);
      assert.equal(o.markup.replace(/<[^>]*>/g, "").trim(), "", `${page}/${o.kind}: no text nodes`);
      assert.ok(!/\b(id|tabindex|role)=/.test(o.markup), `${page}/${o.kind}: no ids, focus or roles`);
      if (o.kind === "crop") {
        const corners = [...o.markup.matchAll(/<svg x="([^"]+)" y="([^"]+)" overflow="visible"><path d="([^"]+)" \/><\/svg>/g)].map(([, x, y, d]) => ({ x, y, d }));
        assert.deepEqual(corners, marks.map(({ x, y, d }) => ({ x, y, d })), `${page}: crop marks match cropMarkPaths()`);
      }
    }
    for (const b of heroPlan(page).filter((x) => x.selector.includes(ORNAMENT_ATTR) && !x.absent)) {
      assert.ok(ornaments.some((o) => b.selector.includes(`"${o.kind}"`)), `${page}/${b.id}: ornament in markup`);
    }
  }
  assert.ok(CROP_MARK.reach - 0 < 20, "crop marks stay inside the 20 px mobile gutter");
  assert.deepEqual(marks.map((m) => m.corner), ["tl", "tr", "br", "bl"]);
  assert.equal(marks[0].d, "M-4 0.5H-16M0.5 -4V-16");
  assert.equal(marks[2].d, "M4 -0.5H16M-0.5 4V16");
});

test("buildCropMarks builds the same decorative markup as the static ornaments", () => {
  const svg = buildCropMarks(/** @type {any} */ (fakeDoc));
  assert.equal(svg.tagName, "svg");
  assert.equal(svg.ns, "http://www.w3.org/2000/svg");
  assert.deepEqual(Object.fromEntries(svg.attrs), {
    class: "hero-ornament hero-ornament--crop", [ORNAMENT_ATTR]: "crop", "aria-hidden": "true", focusable: "false"
  });
  assert.deepEqual(svg.children.map((c) => ({ x: c.attrs.get("x"), y: c.attrs.get("y"), overflow: c.attrs.get("overflow"), d: c.children[0].attrs.get("d") })),
    cropMarkPaths().map(({ x, y, d }) => ({ x, y, overflow: "visible", d })));
});

test("hero module: contract shape and a safe no-op without its root", () => {
  assert.equal(hero.name, "hero");
  assert.deepEqual(hero.pages, ["home", "member", "concerts"]);
  assert.equal(typeof hero.setup, "function");
  for (const page of ["unknown", ...PAGES]) {
    const ctx = /** @type {any} */ ({ page, doc: { querySelector: () => null, body: null }, entrances: true, firstRun: true, markPending() { throw new Error("must not hide"); } });
    assert.equal(hero.setup(ctx), undefined, `${page}: returns quietly`);
  }
  assert.deepEqual(Object.keys(HERO_ROOTS).sort(), [...PAGES].sort());
});
