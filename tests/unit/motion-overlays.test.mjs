import assert from "node:assert/strict";
import test from "node:test";

import { forAll, genInt } from "./_lib/prop.mjs";
import { DURATION, LIMITS, SPRING, STAGGER, springEase } from "../../scripts/motion/tokens.js";
import overlays, {
  DRAWER_TIMING, INTENT_WINDOW_MS, MODALS, MODAL_BLOCK_TIMING, NAV_WINDOW_MS, OPEN_CLASS, ORACLE_TIMING,
  PANEL_TIMING, RESULT_STEP, fitStagger, keyDirection, parseStepLabel, springWithin, stepDirection
} from "../../scripts/motion/overlays.js";

const EPS = 1e-6;

test("module shape: named overlays, runs on every page, no DOM at import", () => {
  assert.equal(overlays.name, "overlays");
  assert.equal(typeof overlays.setup, "function");
  assert.equal(overlays.pages, undefined);
  assert.equal(typeof globalThis.document, "undefined");
});

test("setup adds nothing when entrances are off (reduced motion / failsafe / breaker)", () => {
  const ctx = new Proxy({ entrances: false }, {
    get(target, key) {
      if (key in target) return target[key];
      throw new Error(`setup touched ctx.${String(key)} with entrances off`);
    }
  });
  assert.equal(overlays.setup(/** @type {any} */ (ctx)), undefined);
});

test("fitStagger always fits the group in its budget", async () => {
  await forAll(
    "fit stagger",
    (rng) => ({
      count: genInt(-3, 120)(rng),
      total: genInt(0, 2000)(rng),
      duration: genInt(0, 1500)(rng),
      step: genInt(0, 300)(rng),
      start: genInt(0, 600)(rng)
    }),
    ({ count, total, duration, step, start }) => {
      const plan = fitStagger(count, { total, duration, step, start });
      const n = Math.max(1, Math.floor(count) || 1);
      assert.ok(plan.step >= 0 && plan.step <= step + EPS, "step never grows");
      assert.ok(plan.duration >= 0 && plan.duration <= duration, "duration never grows");
      assert.ok(plan.start >= 0 && plan.start <= start, "lead never grows");
      assert.ok(plan.start + (n - 1) * plan.step + plan.duration <= total + EPS, "whole group within total");
      return true;
    }
  );
});

test("overlay timings respect their caps for every group size", () => {
  for (let n = 1; n <= LIMITS.maxStaggerItems; n += 1) {
    const end = (/** @type {{ total: number, duration: number, step: number, start?: number }} */ budget) => {
      const plan = fitStagger(n, budget);
      return plan.start + (n - 1) * plan.step + plan.duration;
    };
    assert.ok(end(PANEL_TIMING) <= DURATION.base + EPS, "panel switches / paging within DURATION.base");
    assert.ok(end(MODAL_BLOCK_TIMING) <= DURATION.slow + EPS, "modal blocks within DURATION.slow");
    assert.ok(end(DRAWER_TIMING) <= DURATION.slow + EPS, "drawers within DURATION.slow");
    assert.ok(end(ORACLE_TIMING) <= DURATION.slow + EPS, "oracle text within DURATION.slow");
    assert.ok(fitStagger(n, DRAWER_TIMING).step <= STAGGER.tight);
  }
  assert.ok(PANEL_TIMING.duration > 0 && PANEL_TIMING.duration <= DURATION.base);
  assert.ok(ORACLE_TIMING.start >= DURATION.instant, "text waits for the CSS flip to pass 90°");
});

test("modal springs settle within DURATION.slow without touching the shared token springs", () => {
  const sharedBefore = springEase("gentle").settlingDuration;
  const panel = springWithin("gentle", DURATION.slow);
  assert.ok(panel.settlingDuration > 0 && panel.settlingDuration <= DURATION.slow, `settles in ${panel.settlingDuration}ms`);
  assert.equal(panel.bounce, SPRING.gentle.bounce, "bounce preserved");
  assert.notEqual(panel, springEase("gentle"), "private instance");
  assert.equal(springEase("gentle").settlingDuration, sharedBefore, "token spring untouched");
  const toast = springWithin("snappy", DURATION.base);
  assert.ok(toast.settlingDuration > 0 && toast.settlingDuration <= DURATION.base, `toast settles in ${toast.settlingDuration}ms`);
  assert.ok(panel.settlingDuration <= LIMITS.maxEntranceMs);
});

test("step direction and labels", () => {
  assert.equal(stepDirection(1, 2), 1);
  assert.equal(stepDirection(3, 2), -1);
  assert.equal(stepDirection(2, 2), 0);
  assert.equal(stepDirection(null, 2), 0);
  assert.equal(stepDirection(2, null), 0);
  assert.equal(stepDirection(Number.NaN, 2), 0);
  assert.equal(stepDirection(6, RESULT_STEP), 1, "result spread comes after the last question");
  assert.equal(stepDirection(RESULT_STEP, 1), -1, "retake goes back");
  assert.equal(parseStepLabel("QUESTION 02 / 06"), 2);
  assert.equal(parseStepLabel("question 10 of 12"), 10);
  assert.equal(parseStepLabel("RESULT"), null);
  assert.equal(parseStepLabel(undefined), null);
  assert.equal(keyDirection("ArrowLeft"), -1);
  assert.equal(keyDirection("ArrowRight"), 1);
  assert.equal(keyDirection("Escape"), 0);
  assert.equal(keyDirection("Enter"), 0);
});

test("modal config: one controller per dialog, measured player never scales", () => {
  assert.deepEqual(MODALS.map((m) => m.root), ["#member-modal", "#stage-modal", "#concert-player-modal"]);
  for (const m of MODALS) {
    assert.ok(m.panel && m.keep && m.hosts.length && m.content.length);
    assert.ok(Object.isFrozen(m));
  }
  assert.equal(MODALS.find((m) => m.root === "#concert-player-modal")?.scale, false);
  assert.equal(MODALS.find((m) => m.root === "#concert-player-modal")?.rise, false, "measured player fades in place");
  for (const m of MODALS) assert.equal(typeof m.rise, "boolean");
  assert.equal(OPEN_CLASS, "is-open");
  assert.ok(NAV_WINDOW_MS <= INTENT_WINDOW_MS);
  assert.ok(INTENT_WINDOW_MS <= LIMITS.maxEntranceMs);
});
