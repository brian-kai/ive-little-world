import assert from "node:assert/strict";
import test from "node:test";

import { forAll, genBool, genInt } from "./_lib/prop.mjs";
import { DURATION, LIMITS, PARALLAX, SCROLL, STAGGER } from "../../scripts/motion/tokens.js";
import scroll, {
  FADE_ONLY, LEGACY_VISIBLE_CLASS, NEVER_LEAVE_PX, SECTION_TARGETS, TIMELINES, TIMELINE_RULE_CLASS,
  enterContainerPx, fadesOnly, parallaxRange, planRevealBatch, revealTiming, thresholdContainer, thresholdRatio
} from "../../scripts/motion/scroll.js";

test("module shape: named scroll, runs on every page, no DOM at import", () => {
  assert.equal(scroll.name, "scroll");
  assert.equal(typeof scroll.setup, "function");
  assert.equal(scroll.pages, undefined);
  assert.equal(typeof globalThis.document, "undefined", "importing must not need a DOM");
});

test("setup adds nothing when entrances are off (reduced motion / failsafe / breaker)", () => {
  const ctx = new Proxy({ entrances: false }, {
    get(target, key) {
      if (key in target) return target[key];
      throw new Error(`setup touched ctx.${String(key)} with entrances off`);
    }
  });
  assert.equal(scroll.setup(/** @type {any} */ (ctx)), undefined);
});

test("threshold parsing follows SCROLL tokens", () => {
  assert.equal(thresholdContainer(SCROLL.enter), "88%");
  assert.equal(thresholdRatio(SCROLL.enter), 0.88);
  assert.equal(thresholdContainer("  top   bottom "), "top");
  assert.equal(thresholdRatio("top bottom"), 0);
  assert.equal(thresholdRatio("center top"), 0.5);
  assert.equal(thresholdRatio("bottom top"), 1);
  assert.equal(thresholdRatio("150% top"), 1, "clamped to the viewport");
  assert.equal(thresholdRatio("-20% top"), 0, "clamped to the viewport");
  assert.equal(thresholdRatio("12px top"), 1, "non-percentage falls back to the bottom edge");
  assert.equal(thresholdContainer(""), "100%");
});

test("enter line keeps the token ratio and is always reachable", async () => {
  await forAll(
    "enter line",
    (rng) => ({
      top: genInt(-2000, 40000)(rng),
      vh: genInt(200, 2000)(rng),
      max: genInt(-50, 40000)(rng),
      ratio: genInt(0, 100)(rng) / 100
    }),
    ({ top, vh, max, ratio }) => {
      const px = enterContainerPx(top, vh, max, ratio);
      assert.ok(Number.isFinite(px));
      assert.ok(px >= ratio * vh - 1e-9, "never earlier than the token line");
      const offsetStart = top - px;
      assert.ok(offsetStart <= Math.max(0, max) - 1 + 1e-9, `reveal at scroll ${offsetStart} must be reachable (max ${max})`);
      if (top - ratio * vh <= Math.max(0, max) - 1) assert.equal(px, ratio * vh, "untouched when already reachable");
      return true;
    }
  );
});

test("never-leave threshold is far beyond any page", () => {
  assert.ok(NEVER_LEAVE_PX <= -1e8);
});

test("reveal batches: above-viewport and over-cap targets settle instantly", async () => {
  await forAll(
    "reveal batch",
    (rng) => {
      const n = genInt(0, 60)(rng);
      return { entries: Array.from({ length: n }, (_, i) => ({ el: i, above: genBool(0.3)(rng) })), cap: genInt(0, 30)(rng) };
    },
    ({ entries, cap }) => {
      const plan = planRevealBatch(entries, cap);
      assert.equal(plan.animate.length + plan.instant.length, entries.length, "every target is handled once");
      assert.ok(plan.animate.length <= cap, "stagger cap respected");
      for (const el of plan.animate) assert.equal(entries[el].above, false, "never animate content above the viewport");
      for (const entry of entries) if (entry.above) assert.ok(plan.instant.includes(entry.el));
      assert.deepEqual([...plan.animate].sort((a, b) => a - b), plan.animate, "keeps arrival order");
      return true;
    }
  );
  assert.equal(planRevealBatch([{ el: "a", above: false }]).animate.length, 1, "default cap allows animation");
  const many = Array.from({ length: LIMITS.maxStaggerItems + 5 }, (_, i) => ({ el: i, above: false }));
  assert.equal(planRevealBatch(many).animate.length, LIMITS.maxStaggerItems);
});

test("reveal timing stays within the entrance budget", async () => {
  await forAll(
    "reveal timing",
    (rng) => ({ count: genInt(-5, 200)(rng) }),
    ({ count }) => {
      const { duration, step } = revealTiming(count);
      assert.equal(duration, DURATION.slow);
      assert.ok(step >= 0 && step <= STAGGER.base);
      const spread = Math.max(0, Math.floor(count) - 1) * step;
      assert.ok(spread <= STAGGER.maxTotal + 1e-6, "group spread capped");
      assert.ok(duration + spread <= LIMITS.maxEntranceMs + 1e-6, "duration + delay within LIMITS.maxEntranceMs");
      return true;
    }
  );
});

test("parallax range is symmetric and capped by PARALLAX tokens", async () => {
  await forAll(
    "parallax range",
    (rng) => ({ amp: genInt(-200, 200)(rng), mobile: genBool()(rng) }),
    ({ amp, mobile }) => {
      const [from, to] = parallaxRange(amp, mobile);
      assert.equal(from, -to);
      assert.ok(from >= 0);
      assert.ok(from - to <= (mobile ? PARALLAX.mobileMaxShift : PARALLAX.maxShift) + 1e-9, "total drift within the cap");
      return true;
    }
  );
  assert.deepEqual(parallaxRange(Number.NaN), [0, -0]);
});

test("targets: every page has section selectors, timelines are well formed", () => {
  for (const page of ["home", "member", "concerts", "unknown"]) {
    const list = SECTION_TARGETS[page];
    assert.ok(Array.isArray(list) && list.length > 0, `${page} has targets`);
    for (const sel of list) assert.equal(typeof sel, "string");
  }
  for (const sel of SECTION_TARGETS.member) assert.ok(!/#member-hero|#cover|concert-vault__hero/.test(sel), "never hero regions");
  for (const sel of SECTION_TARGETS.concerts) assert.ok(!/#concert-grid/.test(sel), "never concert cards");
  assert.deepEqual(TIMELINES.map((t) => t.list), ["#chronicle-list", "#member-milestones-list"]);
  assert.equal(TIMELINE_RULE_CLASS, "motion-timeline-rule");
  assert.equal(LEGACY_VISIBLE_CLASS, "is-visible");
});

test("fade-only reveals: SVG nodes and the measured catalog toolbar never translate", () => {
  const HTML_NS = "http://www.w3.org/1999/xhtml";
  const SVG_NS = "http://www.w3.org/2000/svg";
  /** @param {string} namespaceURI @param {string[]} matching selectors the stub element matches */
  const stub = (namespaceURI, matching = []) => ({ namespaceURI, matches: (/** @type {string} */ sel) => matching.includes(sel) });
  assert.equal(fadesOnly(stub(SVG_NS)), true, "any SVG element fades (core's rise would write the y attribute)");
  assert.equal(fadesOnly(stub(HTML_NS)), false, "plain HTML targets rise");
  for (const sel of FADE_ONLY) assert.equal(fadesOnly(stub(HTML_NS, [sel])), true, `${sel} fades`);
  assert.ok(Object.isFrozen(FADE_ONLY));
  assert.ok(
    SECTION_TARGETS.concerts.some((sel) => FADE_ONLY.some((fade) => sel.endsWith(fade))),
    "the concerts toolbar target is covered by FADE_ONLY"
  );
});
