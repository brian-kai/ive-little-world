import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { forAll, genInt } from "./_lib/prop.mjs";
import { ANIME_EXPORTS, buildVendor } from "../../scripts/build-anime-vendor.mjs";
import * as vendor from "../../scripts/motion/vendor/anime.esm.min.js";
import {
  DURATION, EASE, STAGGER, DISTANCE, SCALE, SPRING, PARALLAX, SCROLL, LIMITS,
  springEase, cappedStaggerStep, motionDuration
} from "../../scripts/motion/tokens.js";
import {
  ANIME_VERSION, ENTER_ATTR, ENTER_DONE, HTML_CLASS, MEDIA_QUERIES,
  bootMotion, completeRunningAnimations, defineMotionModule, detectPage, domContentLoadedFired, isEngineIdle,
  markPending, pendingElements, prefersReducedMotion, settle, toElements, whenIdle
} from "../../scripts/motion/core.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const require = createRequire(import.meta.url);
const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));

/* -------------------------------------------------------------------------- */
/* Minimal DOM doubles (core only relies on attributes, style and selectors)   */
/* -------------------------------------------------------------------------- */

class FakeElement {
  constructor() {
    this.attrs = new Map();
    this.styleProps = new Map([["opacity", "0"], ["transform", "translateY(24px)"], ["color", "red"]]);
    this.style = { removeProperty: (p) => this.styleProps.delete(p) };
  }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
}

function withFakeElement(fn) {
  const prev = globalThis.Element;
  globalThis.Element = FakeElement;
  try { return fn(); } finally { globalThis.Element = prev; }
}

function fakeRoot(elements) {
  return {
    querySelectorAll(selector) {
      if (selector === `[${ENTER_ATTR}]:not([${ENTER_ATTR}="${ENTER_DONE}"])`) {
        return elements.filter((el) => el.getAttribute(ENTER_ATTR) !== null && el.getAttribute(ENTER_ATTR) !== ENTER_DONE);
      }
      return elements;
    }
  };
}

/* -------------------------------------------------------------------------- */
/* Vendor bundle                                                               */
/* -------------------------------------------------------------------------- */

test("animejs is pinned exactly and the vendor bundle matches that version", () => {
  assert.match(pkg.dependencies.animejs, /^\d+\.\d+\.\d+$/);
  assert.equal(ANIME_VERSION, pkg.dependencies.animejs);
  assert.equal(vendor.version, pkg.dependencies.animejs);
  const head = fs.readFileSync(path.join(repoRoot, "scripts/motion/vendor/anime.esm.min.js"), "utf8").slice(0, 160);
  assert.match(head, new RegExp(`Anime\\.js v${pkg.dependencies.animejs.replace(/\./g, "\\.")}`));
  assert.match(head, /MIT License/);
});

test("vendor bundle exports exactly ANIME_EXPORTS and its typings mirror them", () => {
  assert.deepEqual(Object.keys(vendor).sort(), [...ANIME_EXPORTS].sort());
  const dts = fs.readFileSync(path.join(repoRoot, "scripts/motion/vendor/anime.esm.min.d.ts"), "utf8");
  for (const name of ANIME_EXPORTS) assert.ok(dts.includes(name), `typings missing ${name}`);
  assert.ok(fs.existsSync(path.join(repoRoot, "scripts/motion/vendor/LICENSE.md")), "Anime.js MIT license must ship with the vendor bundle");
});

test("committed vendor bundle is reproducible from node_modules (no drift)", async () => {
  const { js, dts } = await buildVendor();
  assert.equal(js, fs.readFileSync(path.join(repoRoot, "scripts/motion/vendor/anime.esm.min.js"), "utf8"));
  assert.equal(dts, fs.readFileSync(path.join(repoRoot, "scripts/motion/vendor/anime.esm.min.d.ts"), "utf8"));
});

/* -------------------------------------------------------------------------- */
/* Motion tokens                                                               */
/* -------------------------------------------------------------------------- */

test("duration tokens are finite, positive and ordered from instant to draw", () => {
  const order = ["instant", "fast", "base", "slow", "hero", "draw"];
  assert.deepEqual(Object.keys(DURATION), order);
  for (let i = 0; i < order.length; i += 1) {
    const v = DURATION[order[i]];
    assert.ok(Number.isFinite(v) && v > 0, `${order[i]} must be > 0`);
    if (i > 0) assert.ok(v > DURATION[order[i - 1]], `${order[i]} must be longer than ${order[i - 1]}`);
  }
  assert.ok(DURATION.hero + STAGGER.maxTotal <= LIMITS.maxEntranceMs, "hero + full stagger must fit the entrance budget");
});

test("EASE.editorial mirrors CSS --ease-editorial and is a monotonic 0→1 curve", () => {
  const css = fs.readFileSync(path.join(repoRoot, "styles/main.css"), "utf8");
  const m = css.match(/--ease-editorial:\s*cubic-bezier\(([^)]+)\)/);
  assert.ok(m, "main.css must declare --ease-editorial");
  assert.deepEqual(m[1].split(",").map((n) => Number(n.trim())), [0.22, 1, 0.36, 1]);
  assert.equal(typeof EASE.editorial, "function");
  assert.equal(EASE.editorial(0), 0);
  assert.equal(EASE.editorial(1), 1);
  let prev = 0;
  for (let i = 1; i <= 100; i += 1) {
    const v = EASE.editorial(i / 100);
    assert.ok(v >= prev - 1e-9 && v <= 1 + 1e-9, `non-monotonic at t=${i / 100}`);
    prev = v;
  }
  for (const key of ["out", "outSoft", "inOut", "exit", "linear"]) assert.equal(typeof EASE[key], "string");
});

test("distance, scale, parallax and scroll tokens stay restrained", () => {
  assert.ok(Object.values(DISTANCE).every((v) => v > 0 && v <= 48));
  assert.ok(SCALE.press < 1 && SCALE.enter < 1 && SCALE.hover > 1 && SCALE.pop > SCALE.hover && SCALE.pop <= 1.2);
  assert.ok(PARALLAX.mobileMaxShift < PARALLAX.maxShift && PARALLAX.maxShift <= 48);
  assert.match(SCROLL.enter, /^\S+ \S+$/);
  assert.match(SCROLL.leave, /^\S+ \S+$/);
  assert.ok(LIMITS.maxStaggerItems >= 6);
});

test("spring presets produce cached Anime.js spring easings", () => {
  for (const preset of Object.keys(SPRING)) {
    const a = springEase(preset);
    assert.equal(springEase(preset), a, "spring instances are reused");
    assert.equal(typeof a.ease, "function");
    assert.equal(a.ease(0), 0);
    assert.ok(Math.abs(a.ease(1) - 1) < 1e-6);
    assert.ok(SPRING[preset].bounce >= 0 && SPRING[preset].bounce < 0.6, "no wobbly springs");
  }
  assert.throws(() => springEase("nope"), /Unknown spring preset/);
});

test("cappedStaggerStep never exceeds the step nor the total spread budget (property)", async () => {
  await forAll(
    "capped stagger",
    (rng) => ({ count: genInt(-3, 400)(rng), step: genInt(0, 300)(rng), max: genInt(0, 2000)(rng) }),
    ({ count, step, max }) => {
      const s = cappedStaggerStep(count, step, max);
      assert.ok(Number.isFinite(s) && s >= 0, `finite non-negative, got ${s}`);
      assert.ok(s <= step + 1e-9, "never larger than the requested step");
      if (count > 1) assert.ok(s * (count - 1) <= max + 1e-6, "group spread fits the budget");
      return true;
    },
    { runs: 400 }
  );
  assert.equal(cappedStaggerStep(10), Math.min(STAGGER.base, STAGGER.maxTotal / 9));
  assert.equal(cappedStaggerStep(1, 70), 70);
});

test("motionDuration collapses to 0 under reduced motion", () => {
  assert.equal(motionDuration(420, true), 0);
  assert.equal(motionDuration(420, false), 420);
  assert.equal(motionDuration(-5, false), 0);
});

/* -------------------------------------------------------------------------- */
/* Core helpers                                                                */
/* -------------------------------------------------------------------------- */

test("prefersReducedMotion reads the media query defensively", () => {
  const win = (matches) => ({ matchMedia: (q) => ({ matches: q === MEDIA_QUERIES.reduceMotion ? matches : false }) });
  assert.equal(prefersReducedMotion(win(true)), true);
  assert.equal(prefersReducedMotion(win(false)), false);
  assert.equal(prefersReducedMotion({}), false);
  assert.equal(prefersReducedMotion(null), false);
  assert.equal(prefersReducedMotion({ matchMedia: () => { throw new Error("boom"); } }), false);
});

test("detectPage identifies home, member and concerts pages", () => {
  const doc = ({ bodyClass = [], cover = false } = {}) => ({
    body: { classList: { contains: (c) => bodyClass.includes(c) } },
    getElementById: (id) => (cover && id === "cover" ? {} : null)
  });
  assert.equal(detectPage(doc({ cover: true })), "home");
  assert.equal(detectPage(doc({ bodyClass: ["member-page"] })), "member");
  assert.equal(detectPage(doc({ bodyClass: ["concert-page"] })), "concerts");
  assert.equal(detectPage(doc()), "unknown");
  assert.equal(detectPage(null), "unknown");
});

test("domContentLoadedFired waits for DOMContentLoaded even while readyState is interactive", () => {
  const winWith = (dclStart) => ({ performance: { getEntriesByType: (type) => (type === "navigation" ? [{ domContentLoadedEventStart: dclStart }] : []) } });
  // Module scripts run after parsing (readyState "interactive") but before DOMContentLoaded.
  assert.equal(domContentLoadedFired({ readyState: "interactive" }, winWith(0)), false);
  assert.equal(domContentLoadedFired({ readyState: "interactive" }, winWith(412.5)), true);
  assert.equal(domContentLoadedFired({ readyState: "loading" }, winWith(412.5)), false);
  assert.equal(domContentLoadedFired({ readyState: "complete" }, {}), true);
  // Without navigation timing an interactive document is treated as "not yet" (load fallback boots it).
  assert.equal(domContentLoadedFired({ readyState: "interactive" }, {}), false);
  assert.equal(domContentLoadedFired({ readyState: "interactive" }, { performance: {} }), false);
});

test("bootMotion (async entry) waits for DOMContentLoaded on window, after every document renderer", () => {
  // An async entry is not ordered against the page's document-level
  // DOMContentLoaded renderers; a window listener runs after all of them
  // whatever the registration order, because the event bubbles to window.
  const registered = [];
  const target = (name) => ({ addEventListener: (type) => registered.push(`${name}:${type}`) });
  const doc = { ...target("document"), readyState: "loading" };
  const win = { ...target("window"), performance: { getEntriesByType: () => [{ domContentLoadedEventStart: 0 }] } };
  bootMotion([], { doc: /** @type {any} */ (doc), win: /** @type {any} */ (win) });
  assert.deepEqual(registered, ["window:DOMContentLoaded", "window:load"]);
  // Booting is one-shot per page view.
  bootMotion([], { doc: /** @type {any} */ (doc), win: /** @type {any} */ (win) });
  assert.equal(registered.length, 2);
});

test("markPending/settle implement the pending → done protocol and clear motion styles only", () => {
  withFakeElement(() => {
    const a = new FakeElement();
    const b = new FakeElement();
    const root = fakeRoot([a, b]);
    assert.deepEqual(toElements([a, { not: "an element" }, b]), [a, b]);
    assert.deepEqual(toElements("x", root), [a, b]);
    assert.deepEqual(toElements(null), []);

    markPending([a, b]);
    assert.equal(a.getAttribute(ENTER_ATTR), "");
    assert.deepEqual(pendingElements(root), [a, b]);

    settle(a);
    assert.equal(a.getAttribute(ENTER_ATTR), ENTER_DONE);
    assert.equal(a.styleProps.has("opacity"), false);
    assert.equal(a.styleProps.has("transform"), false);
    assert.equal(a.styleProps.get("color"), "red", "non-motion inline styles are preserved");
    assert.deepEqual(pendingElements(root), [b]);

    markPending(a);
    assert.equal(a.getAttribute(ENTER_ATTR), ENTER_DONE, "settled elements never become pending again");
  });
});

test("HTML state classes and module helper keep their public names", () => {
  assert.deepEqual({ ...HTML_CLASS }, {
    ok: "motion-ok", ready: "motion-ready", reduce: "motion-reduce", off: "motion-off", failsafe: "motion-failsafe"
  });
  const mod = defineMotionModule({ name: "x", setup() {} });
  assert.equal(mod.name, "x");
});

test("engine idle tracking follows running animations (whenIdle / completeRunningAnimations)", async () => {
  assert.equal(isEngineIdle(), true);
  const target = { v: 0 };
  vendor.animate(target, { v: 10, duration: 80, ease: "linear" });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(isEngineIdle(), false);
  assert.equal(await whenIdle({ timeout: 2000 }), true);
  assert.equal(target.v, 10);

  const slow = { v: 0 };
  vendor.animate(slow, { v: 1, duration: 60_000 });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(await whenIdle({ timeout: 60 }), false, "times out while a long animation runs");
  assert.ok(completeRunningAnimations() >= 1);
  assert.equal(slow.v, 1);
  assert.equal(await whenIdle({ timeout: 1000 }), true);
});

/* -------------------------------------------------------------------------- */
/* Preflight (classic head script)                                             */
/* -------------------------------------------------------------------------- */

function runPreflight({ reduced = false, modules = true } = {}) {
  const classes = new Set();
  const timers = [];
  const html = {
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c)
    }
  };
  const HTMLScriptElement = function HTMLScriptElement() {};
  if (modules) HTMLScriptElement.prototype.noModule = false;
  const context = {
    document: { documentElement: html },
    window: {
      matchMedia: (q) => ({ matches: reduced && q === "(prefers-reduced-motion: reduce)" }),
      setTimeout: (fn, ms) => timers.push({ fn, ms })
    },
    HTMLScriptElement
  };
  vm.runInNewContext(fs.readFileSync(path.join(repoRoot, "scripts/motion-preflight.js"), "utf8"), context);
  return { classes, timers };
}

test("preflight arms motion-ok and reveals content if the core never boots", () => {
  const { classes, timers } = runPreflight();
  assert.ok(classes.has("motion-ok"));
  assert.equal(timers.length, 1);
  assert.ok(timers[0].ms >= 2000 && timers[0].ms <= 6000, "failsafe window is a few seconds");
  timers[0].fn();
  assert.ok(!classes.has("motion-ok"));
  assert.ok(classes.has("motion-failsafe"));
});

test("preflight keeps motion when the core boots in time", () => {
  const { classes, timers } = runPreflight();
  classes.add("motion-ready");
  timers[0].fn();
  assert.ok(classes.has("motion-ok"));
  assert.ok(!classes.has("motion-failsafe"));
});

test("preflight never pre-hides content for reduced motion or legacy browsers", () => {
  const reduced = runPreflight({ reduced: true });
  assert.ok(reduced.classes.has("motion-reduce"));
  assert.ok(!reduced.classes.has("motion-ok"));
  assert.equal(reduced.timers.length, 0);

  const legacy = runPreflight({ modules: false });
  assert.equal(legacy.classes.size, 0);
  assert.equal(legacy.timers.length, 0);
});

/* -------------------------------------------------------------------------- */
/* Dev server serves the motion modules (and nothing private next to them)     */
/* -------------------------------------------------------------------------- */

test("dev server serves motion ES modules with a JavaScript MIME and keeps internals private", async () => {
  const { createAppServer } = require("../../scripts/dev-server.mjs");
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const p of ["/scripts/motion/index.js", "/scripts/motion/core.js", "/scripts/motion/tokens.js", "/scripts/motion/vendor/anime.esm.min.js", "/scripts/motion-preflight.js", "/styles/motion.css"]) {
      const res = await fetch(base + p);
      assert.equal(res.status, 200, `${p} should be served`);
      if (p.endsWith(".js")) assert.match(res.headers.get("content-type") || "", /javascript/i);
      await res.arrayBuffer();
    }
    for (const p of [
      "/scripts/motion/package.json",
      "/scripts/motion/vendor/anime.esm.min.d.ts",
      "/scripts/motion/vendor/LICENSE.md",
      "/scripts/build-anime-vendor.mjs",
      "/scripts/motion/%2e%2e/dev-server.mjs",
      "/scripts/motion/.hidden.js"
    ]) {
      const res = await fetch(base + p);
      assert.equal(res.status, 404, `${p} must not be served`);
      await res.arrayBuffer();
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
