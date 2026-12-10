import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { forAll, genBool, genInt } from "./_lib/prop.mjs";
import { DURATION, LIMITS, SCROLL } from "../../scripts/motion/tokens.js";
import { ENTER_ATTR, ENTER_DONE } from "../../scripts/motion/core.js";
import guards, {
  ELIGIBLE_TOP_RATIO, GRACE_MS, IDLE_SWEEP_MS, MAX_GRACE_MS, QUIET_MS, RESCUED_ATTR,
  isAtScrollEnd, isEligible, isStuck, isVisiblyAnimating, parseDebugFlag, planSweep, shiftTimestamps
} from "../../scripts/motion/guards.js";
import { countRunningAnimations, sumLayoutShift } from "../../scripts/motion/guards-debug.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const MOTION_DIR = path.join(repoRoot, "scripts", "motion");

/* ========================================================================== */
/* 1. Pure helpers                                                             */
/* ========================================================================== */

const rect = (top, height = 100, width = 300) => ({ top, height, width });

test("grace period and eligibility line sit past every legitimate entrance", () => {
  assert.equal(GRACE_MS, LIMITS.maxEntranceMs + DURATION.slow);
  assert.ok(GRACE_MS > LIMITS.maxEntranceMs, "grace must exceed the longest allowed entrance");
  assert.equal(MAX_GRACE_MS, 2 * GRACE_MS);
  const enterRatio = Number.parseFloat(SCROLL.enter) / 100;
  assert.ok(ELIGIBLE_TOP_RATIO < enterRatio, `eligibility (${ELIGIBLE_TOP_RATIO}) must be past SCROLL.enter (${enterRatio})`);
});

test("isEligible: rendered and past the 85% line, above the viewport, or in view at scroll end", () => {
  const vh = 800;
  assert.equal(isEligible(rect(0), vh), true);
  assert.equal(isEligible(rect(vh * 0.85 - 1), vh), true);
  assert.equal(isEligible(rect(vh * 0.85), vh), false, "exactly on the line is not past it");
  assert.equal(isEligible(rect(-5000), vh), true, "entirely above the viewport");
  assert.equal(isEligible(rect(vh * 0.9), vh), false);
  assert.equal(isEligible(rect(vh * 0.9), vh, { atScrollEnd: true }), true, "nothing can rise further at the end");
  assert.equal(isEligible(rect(vh + 10), vh, { atScrollEnd: true }), false);
  assert.equal(isEligible(rect(10, 0), vh), false, "zero height (display:none panel)");
  assert.equal(isEligible(rect(10, 100, 0), vh), false, "zero width");
  assert.equal(isEligible(null, vh), false);
  assert.equal(isEligible(rect(Number.NaN), vh), false);
  assert.equal(isEligible(rect(10), 0), false, "no viewport");
});

test("isStuck / isAtScrollEnd / isVisiblyAnimating", () => {
  assert.equal(isStuck(1000, 1000 + GRACE_MS), true);
  assert.equal(isStuck(1000, 1000 + GRACE_MS - 1), false);
  assert.equal(isStuck(undefined, 1e9), false);
  assert.equal(isStuck(null, 1e9), false);
  assert.equal(isStuck(0, 50, 0), true, "grace 0 settles at once");

  assert.equal(isAtScrollEnd(1200, 800, 2000), true);
  assert.equal(isAtScrollEnd(1199, 800, 2000), true, "2px tolerance for fractional scroll positions");
  assert.equal(isAtScrollEnd(1100, 800, 2000), false);
  assert.equal(isAtScrollEnd(Number.NaN, 800, 2000), false);

  assert.equal(isVisiblyAnimating(""), false);
  assert.equal(isVisiblyAnimating(undefined), false);
  assert.equal(isVisiblyAnimating("0"), false);
  assert.equal(isVisiblyAnimating("0.42"), true);
  assert.equal(isVisiblyAnimating("1"), false);
});

test("planSweep: tracks first sighting, settles after grace, resets when an element leaves", () => {
  const a = { id: "a" };
  const b = { id: "b" };
  const c = { id: "c" };
  const vh = 1000;
  const first = planSweep([{ el: a, rect: rect(100) }, { el: b, rect: rect(2000) }], new Map(), { now: 0, viewportHeight: vh });
  assert.deepEqual(first.due, []);
  assert.deepEqual([...first.tracked], [[a, 0]]);
  assert.equal(first.nextCheckIn, GRACE_MS);

  const early = planSweep([{ el: a, rect: rect(100) }], first.tracked, { now: GRACE_MS - 1, viewportHeight: vh });
  assert.deepEqual(early.due, []);
  assert.equal(early.nextCheckIn, 1);

  const due = planSweep([{ el: a, rect: rect(100) }, { el: c, rect: rect(-400) }], early.tracked, { now: GRACE_MS, viewportHeight: vh });
  assert.deepEqual(due.due, [a]);
  assert.deepEqual([...due.tracked], [[c, GRACE_MS]], "c starts its own grace period");

  const left = planSweep([{ el: c, rect: rect(950) }], due.tracked, { now: GRACE_MS * 3, viewportHeight: vh });
  assert.deepEqual(left.due, [], "c scrolled back below the line: no settle");
  assert.equal(left.tracked.size, 0, "and its clock restarts next time");
  assert.equal(left.nextCheckIn, null);
});

test("planSweep: visibly running entrances get the extended cap; grace 0 settles everything eligible", () => {
  const a = { id: "a" };
  const env = { now: GRACE_MS + 10, viewportHeight: 800 };
  const running = planSweep([{ el: a, rect: rect(10), animating: true }], new Map([[a, 0]]), env);
  assert.deepEqual(running.due, []);
  assert.equal(running.nextCheckIn, MAX_GRACE_MS - env.now);
  const capped = planSweep([{ el: a, rect: rect(10), animating: true }], new Map([[a, 0]]), { ...env, now: MAX_GRACE_MS });
  assert.deepEqual(capped.due, [a]);
  const immediate = planSweep([{ el: a, rect: rect(10) }, { el: { id: "below" }, rect: rect(5000) }], new Map(), { now: 5, viewportHeight: 800, grace: 0 });
  assert.deepEqual(immediate.due, [a]);
});

test("property: the watchdog never settles an element before its grace period has elapsed in view", async () => {
  await forAll(
    "no premature settle",
    (rng) => ({
      steps: Array.from({ length: genInt(1, 25)(rng) }, () => ({ dt: genInt(0, 900)(rng), top: genInt(-3000, 3000)(rng), animating: genBool(0.2)(rng) })),
      vh: genInt(300, 1400)(rng)
    }),
    ({ steps, vh }) => {
      const el = {};
      let tracked = new Map();
      let now = 0;
      let eligibleSince = null;
      for (const step of steps) {
        now += step.dt;
        const r = rect(step.top);
        if (!isEligible(r, vh)) eligibleSince = null;
        else if (eligibleSince === null) eligibleSince = now;
        const plan = planSweep([{ el, rect: r, animating: step.animating }], tracked, { now, viewportHeight: vh });
        // Settled only after being continuously eligible for at least the grace period.
        if (plan.due.includes(el)) return eligibleSince !== null && now - eligibleSince >= GRACE_MS;
        tracked = plan.tracked;
      }
      return true;
    },
    { runs: 300 }
  );
});

test("shiftTimestamps moves every first sighting by the hidden-tab pause", () => {
  const a = {};
  const b = {};
  const shifted = shiftTimestamps(new Map([[a, 100], [b, 250]]), 5000);
  assert.deepEqual([...shifted.values()], [5100, 5250]);
  assert.deepEqual([...shiftTimestamps(new Map([[a, 7]]), -3).values()], [7], "negative pauses are ignored");
  assert.deepEqual([...shiftTimestamps(new Map([[a, 7]]), Number.NaN).values()], [7]);
});

test("parseDebugFlag: ?motion-debug or localStorage '1' only", () => {
  assert.equal(parseDebugFlag("?motion-debug", null), true);
  assert.equal(parseDebugFlag("?a=1&motion-debug=1", null), true);
  assert.equal(parseDebugFlag("motion-debug", null), true);
  assert.equal(parseDebugFlag("?motion-debug=0", null), false);
  assert.equal(parseDebugFlag("?motion-debug=false", null), false);
  assert.equal(parseDebugFlag("?motion-debug=OFF", null), false);
  assert.equal(parseDebugFlag("?debug=1", null), false);
  assert.equal(parseDebugFlag("", null), false);
  assert.equal(parseDebugFlag(undefined, undefined), false);
  assert.equal(parseDebugFlag("", "1"), true);
  assert.equal(parseDebugFlag("", "true"), false);
  assert.equal(parseDebugFlag("?motion-debug=0", "1"), true, "storage opt-in wins");
});

test("debug helpers: CLS sum ignores input-driven shifts; engine counter is idle in Node", () => {
  assert.equal(sumLayoutShift([{ value: 0.01 }, { value: 0.2, hadRecentInput: true }, { value: 0.02 }, { value: Number.NaN }]).toFixed(4), "0.0300");
  assert.equal(countRunningAnimations(), 0);
});

/* ========================================================================== */
/* 2. Module wiring against a scripted DOM double                              */
/* ========================================================================== */

class FakeElement {
  constructor(name, { top = 0, height = 100, width = 300, parent = null, classes = [], attrs = {}, opacity = "1", visibility = "visible" } = {}) {
    const classSet = new Set(classes);
    const inline = new Map();
    this.tagName = name.toUpperCase();
    this.id = "";
    this.attrs = new Map(Object.entries(attrs));
    this.classSet = classSet;
    this.classList = {
      contains: (c) => classSet.has(c),
      add: (c) => { classSet.add(c); },
      remove: (c) => { classSet.delete(c); },
      [Symbol.iterator]: () => classSet[Symbol.iterator]()
    };
    this.box = { top, height, width };
    this.parentElement = parent;
    this.ownerDocument = null;
    this.computed = { opacity, visibility };
    this.inline = inline;
    this.style = {
      get opacity() { return inline.get("opacity") ?? ""; },
      removeProperty: (p) => { inline.delete(p); }
    };
  }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getBoundingClientRect() { return { ...this.box, bottom: this.box.top + this.box.height }; }
  closest(selector) {
    assert.equal(selector, "[hidden], [inert]");
    for (let node = this; node; node = node.parentElement) {
      if (node.attrs.has("hidden") || node.attrs.has("inert")) return node;
    }
    return null;
  }
  get pending() { const s = this.getAttribute(ENTER_ATTR); return s !== null && s !== ENTER_DONE; }
  get unrevealed() { return this.classSet.has("reveal") && !this.classSet.has("is-visible"); }
}

/** A scripted document/window/context with a fake clock, timers and animation frames. */
function createEnv({ entrances = true, vh = 800, elements = [] } = {}) {
  let clock = 0;
  let nextId = 1;
  const timers = new Map();
  const frames = new Map();
  const listeners = [];
  const observers = [];
  const cleanups = [];
  const root = Object.assign(new FakeElement("html"), { clientHeight: vh, scrollHeight: 6000 });
  const body = new FakeElement("body", { parent: root });
  const doc = {
    documentElement: root,
    body,
    hidden: false,
    visibilityState: "visible",
    querySelectorAll(selector) {
      if (selector.includes('[style*="will-change"]')) {
        return elements.filter((el) => el.getAttribute(ENTER_ATTR) === ENTER_DONE && el.inline.has("will-change"));
      }
      if (selector.includes(".reveal:not(.is-visible)")) return elements.filter((el) => el.pending || el.unrevealed);
      if (selector.includes(`:not([${ENTER_ATTR}="${ENTER_DONE}"])`)) return elements.filter((el) => el.pending);
      throw new Error(`unexpected selector ${selector}`);
    }
  };
  for (const el of [root, body, ...elements]) {
    el.ownerDocument = doc;
    if (el !== root && !el.parentElement) el.parentElement = body;
  }
  const win = {
    innerHeight: vh,
    scrollY: 0,
    location: { search: "" },
    localStorage: { getItem: () => null },
    performance: { now: () => clock },
    setTimeout: (fn, ms) => { const id = nextId++; timers.set(id, { fn, at: clock + Math.max(0, ms) }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    requestAnimationFrame: (fn) => { const id = nextId++; frames.set(id, fn); return id; },
    cancelAnimationFrame: (id) => { frames.delete(id); },
    getComputedStyle: (el) => ({ opacity: el.computed.opacity, visibility: el.computed.visibility }),
    matchMedia: (query) => ({ media: query, matches: false })
  };
  const ctx = {
    name: "guards", page: "home", doc, win, entrances, reduced: !entrances, firstRun: true, mobile: false, coarse: false, hover: true,
    on(target, type, handler, options) {
      const rec = { target, type, handler, options };
      listeners.push(rec);
      const off = () => { const i = listeners.indexOf(rec); if (i !== -1) listeners.splice(i, 1); };
      cleanups.push(off);
      return off;
    },
    observe(target, init, callback) {
      const rec = { target, init, callback };
      observers.push(rec);
      const stop = () => { const i = observers.indexOf(rec); if (i !== -1) observers.splice(i, 1); };
      cleanups.push(stop);
      return stop;
    },
    onCleanup(fn) { cleanups.push(fn); }
  };
  /** Advance the fake clock in 8 ms steps, firing due timers, then animation frames (not while hidden). */
  const advance = (ms) => {
    const end = clock + ms;
    while (clock < end) {
      clock = Math.min(end, clock + 8);
      let fired = true;
      while (fired) {
        fired = false;
        const due = [...timers.entries()].filter(([, t]) => t.at <= clock).sort((x, y) => x[1].at - y[1].at);
        for (const [id, t] of due) {
          if (!timers.has(id)) continue;
          timers.delete(id);
          t.fn();
          fired = true;
        }
      }
      if (!doc.hidden) {
        const ready = [...frames.values()];
        frames.clear();
        for (const fn of ready) fn(clock);
      }
    }
  };
  const emit = (type, extra = {}) => {
    for (const rec of listeners.filter((l) => l.type === type)) rec.handler({ type, ...extra });
  };
  const runSetup = () => {
    const result = guards.setup(ctx);
    if (typeof result === "function") cleanups.push(result);
  };
  const cleanup = () => { for (let i = cleanups.length - 1; i >= 0; i -= 1) cleanups[i](); cleanups.length = 0; };
  return { ctx, doc, win, listeners, observers, timers, frames, advance, emit, runSetup, cleanup };
}

function withFakeElementGlobal(fn) {
  const prev = globalThis.Element;
  globalThis.Element = FakeElement;
  try { return fn(); } finally { globalThis.Element = prev; }
}

const pendingEl = (name, opts = {}) => new FakeElement(name, { ...opts, attrs: { [ENTER_ATTR]: "", ...(opts.attrs || {}) } });

test("module shape: guards runs on every page and its setup is a function", () => {
  assert.equal(guards.name, "guards");
  assert.equal(guards.pages, undefined);
  assert.equal(typeof guards.setup, "function");
});

test("watchdog settles an eligible pending element only after its grace period", () => withFakeElementGlobal(() => {
  const inView = pendingEl("p", { top: 120 });
  const below = pendingEl("p", { top: 2400 });
  const panel = pendingEl("div", { top: 50, height: 0 });
  const closedModal = new FakeElement("div", { top: 0, opacity: "0" });
  const inModal = pendingEl("h2", { top: 40, parent: closedModal });
  const hiddenAttr = pendingEl("h3", { top: 40, attrs: { hidden: "" } });
  const invisible = pendingEl("h4", { top: 40, visibility: "hidden" });
  const legacyReveal = new FakeElement("section", { top: 200, classes: ["reveal"] });
  const env = createEnv({ elements: [inView, below, panel, closedModal, inModal, hiddenAttr, invisible, legacyReveal] });
  env.runSetup();

  env.advance(GRACE_MS - 100);
  assert.equal(inView.pending, true, "still inside its grace period");
  env.advance(200);
  assert.equal(inView.getAttribute(ENTER_ATTR), ENTER_DONE);
  assert.equal(inView.getAttribute(RESCUED_ATTR), "watchdog");
  assert.equal(legacyReveal.classList.contains("is-visible"), true, "legacy .reveal gets .is-visible");
  assert.equal(below.pending, true, "below the fold: legit scroll reveal still ahead");
  assert.equal(panel.pending, true, "zero-size (inactive tab panel) is skipped");
  assert.equal(inModal.pending, true, "inside a transparent closed overlay is skipped");
  assert.equal(hiddenAttr.pending, true, "[hidden] subtree is skipped");
  assert.equal(invisible.pending, true, "visibility:hidden is skipped");

  // Scroll the late element into view: its clock starts at scroll end.
  below.box.top = 300;
  env.win.scrollY = 2100;
  env.emit("scroll");
  env.advance(QUIET_MS + 40);
  env.advance(GRACE_MS - 200);
  assert.equal(below.pending, true);
  env.advance(400);
  assert.equal(below.getAttribute(ENTER_ATTR), ENTER_DONE);

  // Opening the overlay makes its content eligible; the periodic sweep notices without any event.
  closedModal.computed.opacity = "1";
  env.advance(IDLE_SWEEP_MS + GRACE_MS + 400);
  assert.equal(inModal.getAttribute(ENTER_ATTR), ENTER_DONE);
  env.cleanup();
}));

test("watchdog listeners are passive and every timer/frame is released on cleanup", () => withFakeElementGlobal(() => {
  const el = pendingEl("p", { top: 2000 });
  const env = createEnv({ elements: [el] });
  env.runSetup();
  const byType = Object.fromEntries(env.listeners.map((l) => [l.type, l]));
  for (const type of ["scroll", "resize"]) assert.equal(byType[type]?.options?.passive, true, `${type} listener must be passive`);
  for (const type of ["hashchange", "visibilitychange", "pageshow", "beforeprint", "change"]) assert.ok(byType[type], `missing ${type} listener`);
  assert.equal(env.observers.length, 1);
  assert.deepEqual(env.observers[0].init.attributeFilter, [ENTER_ATTR]);
  env.advance(100);
  env.cleanup();
  assert.equal(env.timers.size, 0, "no timer survives cleanup");
  assert.equal(env.frames.size, 0, "no animation frame survives cleanup");
  assert.equal(env.listeners.length, 0);
  el.box.top = 10;
  env.advance(GRACE_MS * 3);
  assert.equal(el.pending, true, "a cleaned-up run never settles anything");
}));

test("hidden tab pauses grace clocks; bfcache restore and printing reveal at once", () => withFakeElementGlobal(() => {
  const a = pendingEl("p", { top: 100 });
  const env = createEnv({ elements: [a] });
  env.runSetup();
  env.advance(500);
  env.doc.hidden = true;
  env.emit("visibilitychange");
  env.advance(60_000);
  env.doc.hidden = false;
  env.emit("visibilitychange");
  env.advance(200);
  assert.equal(a.pending, true, "time spent in a background tab does not count");
  env.advance(GRACE_MS);
  assert.equal(a.getAttribute(ENTER_ATTR), ENTER_DONE);
  env.cleanup();

  const inView = pendingEl("p", { top: 200 });
  const below = pendingEl("p", { top: 3000 });
  const env2 = createEnv({ elements: [inView, below] });
  env2.runSetup();
  env2.advance(50);
  env2.emit("pageshow", { persisted: false });
  assert.equal(inView.pending, true, "a normal pageshow changes nothing");
  env2.emit("pageshow", { persisted: true });
  assert.equal(inView.getAttribute(ENTER_ATTR), ENTER_DONE, "bfcache restore shows what is in view at once");
  assert.equal(inView.getAttribute(RESCUED_ATTR), "pageshow");
  assert.equal(below.pending, true, "below-the-fold reveals keep working after a restore");
  env2.emit("beforeprint");
  assert.equal(below.getAttribute(ENTER_ATTR), ENTER_DONE, "printing reveals everything");
  env2.cleanup();

  const legacy = new FakeElement("div", { top: 4000, classes: ["reveal"] });
  const env3 = createEnv({ elements: [legacy] });
  env3.runSetup();
  const printListener = env3.listeners.find((l) => l.type === "change");
  printListener.handler({ matches: false });
  assert.equal(legacy.classList.contains("is-visible"), false);
  printListener.handler({ matches: true });
  assert.equal(legacy.classList.contains("is-visible"), true, "print media reveals legacy .reveal blocks");
  env3.cleanup();
}));

test("entrances off (reduced motion / failsafe): every pending element settles immediately, later ones too", () => withFakeElementGlobal(() => {
  const a = pendingEl("p", { top: 5000 });
  const legacy = new FakeElement("div", { top: 4000, classes: ["reveal"] });
  const late = new FakeElement("p", { top: 10 });
  const env = createEnv({ entrances: false, elements: [a, legacy, late] });
  env.runSetup();
  assert.equal(a.getAttribute(ENTER_ATTR), ENTER_DONE);
  assert.equal(legacy.classList.contains("is-visible"), false, "legacy .reveal keeps its own IntersectionObserver behavior");
  assert.equal(env.listeners.length, 0, "no watchdog listeners without entrances");
  late.setAttribute(ENTER_ATTR, "");
  env.observers[0].callback([], null);
  assert.equal(late.getAttribute(ENTER_ATTR), ENTER_DONE);
  env.cleanup();
}));

test("will-change hygiene drops inline will-change from settled elements once the engine is idle", () => withFakeElementGlobal(() => {
  const done = new FakeElement("article", { top: 50, attrs: { [ENTER_ATTR]: ENTER_DONE } });
  done.inline.set("will-change", "transform");
  const env = createEnv({ elements: [done] });
  env.runSetup();
  env.advance(50);
  assert.equal(done.inline.has("will-change"), false);
  env.cleanup();
}));

/* ========================================================================== */
/* 3. Static contract guard over scripts/motion/*.js                           */
/* ========================================================================== */

/**
 * Two position-preserving views of a JS source: `code` (comments blanked) and
 * `bare` (comments plus string / template / regex contents blanked; template
 * `${}` expressions stay). Blanked characters become spaces and newlines are
 * kept, so an index found in `bare` points at the same token in `code`.
 * Known limitation (fine for this code base): a regex literal right after `)`
 * is read as a division.
 */
function scanSource(src) {
  const n = src.length;
  const code = src.split("");
  const bare = src.split("");
  const blank = (arr, from, to) => { for (let k = from; k < to && k < n; k += 1) if (arr[k] !== "\n") arr[k] = " "; };
  const isId = (ch) => ch !== undefined && /[\w$]/.test(ch);
  const REGEX_AFTER_WORD = new Set(["return", "typeof", "case", "do", "else", "in", "of", "new", "delete", "void", "throw", "yield", "await", "instanceof"]);
  let prev = "";

  const skipString = (start, quote) => {
    let j = start + 1;
    while (j < n) {
      if (src[j] === "\\") { j += 2; continue; }
      if (src[j] === quote || src[j] === "\n") return j + 1;
      j += 1;
    }
    return n;
  };
  const skipRegex = (start) => {
    let j = start + 1;
    let inClass = false;
    while (j < n) {
      const ch = src[j];
      if (ch === "\\") { j += 2; continue; }
      if (ch === "\n") break;
      if (ch === "[") inClass = true;
      else if (ch === "]") inClass = false;
      else if (ch === "/" && !inClass) { j += 1; break; }
      j += 1;
    }
    while (isId(src[j])) j += 1;
    return j;
  };
  const scanTemplate = (start) => {
    let j = start + 1;
    let segment = j;
    while (j < n) {
      const ch = src[j];
      if (ch === "\\") { j += 2; continue; }
      if (ch === "`") { blank(bare, segment, j); return j + 1; }
      if (ch === "$" && src[j + 1] === "{") {
        blank(bare, segment, j);
        const saved = prev;
        prev = "";
        j = scanCode(j + 2, true);
        prev = saved;
        segment = j;
        continue;
      }
      j += 1;
    }
    return n;
  };
  function scanCode(start, inTemplateExpr) {
    let i = start;
    let depth = 0;
    while (i < n) {
      const ch = src[i];
      const next = src[i + 1];
      if (ch === "/" && next === "/") { const e = src.indexOf("\n", i); const end = e === -1 ? n : e; blank(code, i, end); blank(bare, i, end); i = end; continue; }
      if (ch === "/" && next === "*") { const e = src.indexOf("*/", i + 2); const end = e === -1 ? n : e + 2; blank(code, i, end); blank(bare, i, end); i = end; continue; }
      if (ch === "\"" || ch === "'") { const end = skipString(i, ch); blank(bare, i + 1, end - 1); i = end; prev = "str"; continue; }
      if (ch === "`") { i = scanTemplate(i); prev = "str"; continue; }
      if (ch === "/" && (prev === "" || /[(,=:[!&|?{};+\-*%<>~^]$/.test(prev) || REGEX_AFTER_WORD.has(prev))) {
        const end = skipRegex(i);
        blank(bare, i + 1, end);
        i = end;
        prev = "re";
        continue;
      }
      if (inTemplateExpr && ch === "{") depth += 1;
      if (inTemplateExpr && ch === "}") { if (depth === 0) return i + 1; depth -= 1; }
      if (/\s/.test(ch)) { i += 1; continue; }
      if (isId(ch)) { let j = i; while (isId(src[j])) j += 1; prev = src.slice(i, j); i = j; continue; }
      prev = ch;
      i += 1;
    }
    return n;
  }
  scanCode(0, false);
  return { code: code.join(""), bare: bare.join("") };
}

const lineOf = (src, index) => src.slice(0, index).split("\n").length;

/** Index of the bracket closing the one at `open` (structure read from `bare`). */
function matchBracket(bare, open) {
  const pairs = { "(": ")", "[": "]", "{": "}" };
  const stack = [];
  for (let i = open; i < bare.length; i += 1) {
    const ch = bare[i];
    if (pairs[ch]) stack.push(pairs[ch]);
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (stack.pop() !== ch) return -1;
      if (!stack.length) return i;
    }
  }
  return -1;
}

/** Split the argument list opened at `open` into top-level pieces (text taken from `view`). */
function splitArgs(view, bare, open) {
  const close = matchBracket(bare, open);
  if (close === -1) return [];
  const args = [];
  let depth = 0;
  let from = open + 1;
  for (let i = open + 1; i < close; i += 1) {
    const ch = bare[i];
    if (ch === "(" || ch === "[" || ch === "{") depth += 1;
    else if (ch === ")" || ch === "]" || ch === "}") depth -= 1;
    else if (ch === "," && depth === 0) { args.push({ text: view.slice(from, i).trim(), start: from }); from = i + 1; }
  }
  const last = view.slice(from, close).trim();
  if (last) args.push({ text: last, start: from });
  return args;
}

/**
 * Keys of every object literal in bare[start, end) — nested objects and arrays
 * included, function bodies skipped (callbacks are not animation parameters).
 */
function collectObjectKeys(code, bare, start, end) {
  const keys = [];
  const stack = ["paren"];
  let prevTok = "(";
  let expectKey = false;
  let i = start;
  const nextSignificant = (from) => { let j = from; while (j < end && /\s/.test(bare[j])) j += 1; return bare[j]; };
  while (i < end) {
    const ch = bare[i];
    const top = stack[stack.length - 1];
    if (/\s/.test(ch)) { i += 1; continue; }
    if (ch === "\"" || ch === "'") {
      const close = bare.indexOf(ch, i + 1);
      if (top === "object" && expectKey && [":", ",", "}"].includes(nextSignificant(close + 1))) keys.push({ key: code.slice(i + 1, close), index: i });
      expectKey = false;
      prevTok = "str";
      i = close + 1;
      continue;
    }
    if (ch === "`") {
      let j = i + 1;
      while (j < end && bare[j] !== "`") j = bare[j] === "$" && bare[j + 1] === "{" ? matchBracket(bare, j + 1) + 1 : j + 1;
      expectKey = false;
      prevTok = "str";
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i;
      while (j < end && /[\w$]/.test(bare[j])) j += 1;
      const word = bare.slice(i, j);
      if (top === "object" && expectKey && [":", ",", "}"].includes(nextSignificant(j))) keys.push({ key: word, index: i });
      expectKey = false;
      prevTok = word;
      i = j;
      continue;
    }
    if (ch === "=" && bare[i + 1] === ">") { prevTok = "=>"; expectKey = false; i += 2; continue; }
    if (ch === "." && bare[i + 1] === "." && bare[i + 2] === ".") { prevTok = "..."; expectKey = false; i += 3; continue; }
    if (ch === "{") {
      const isBlock = prevTok === "=>" || prevTok === ")" || ["else", "try", "finally", "do"].includes(prevTok);
      if (isBlock) { i = matchBracket(bare, i) + 1; prevTok = "}"; expectKey = false; continue; }
      stack.push("object");
      expectKey = true;
      prevTok = "{";
      i += 1;
      continue;
    }
    if (ch === "[" || ch === "(") { stack.push(ch === "[" ? "array" : "paren"); prevTok = ch; expectKey = false; i += 1; continue; }
    if (ch === "}" || ch === "]" || ch === ")") { stack.pop(); prevTok = ch; expectKey = false; i += 1; continue; }
    if (ch === ",") { expectKey = top === "object"; prevTok = ","; i += 1; continue; }
    prevTok = ch;
    expectKey = false;
    i += 1;
  }
  return keys;
}

/** Names bound to Anime.js timelines (`const tl = createTimeline(...)`, `state.tl = ctx.transient(createTimeline(...))`). */
function timelineNames(bare) {
  const names = new Set();
  for (const m of bare.matchAll(/([A-Za-z_$][\w$]*)\s*=\s*(?:[^;=]|=>)*?\bcreateTimeline\s*\(/g)) names.add(m[1]);
  return names;
}

const TIMELINE_CHAIN_METHODS = new Set(["add", "set", "call", "label", "sync", "init", "play", "pause", "restart"]);

/** Whether the member call whose "." sits at `dot` is made on an Anime.js timeline. */
function isTimelineCall(bare, dot, names, depth = 0) {
  let j = dot - 1;
  while (j >= 0 && /\s/.test(bare[j])) j -= 1;
  if (j < 0 || depth > 12) return false;
  if (bare[j] === ")") {
    let level = 0;
    let k = j;
    for (; k >= 0; k -= 1) {
      if (bare[k] === ")") level += 1;
      else if (bare[k] === "(" && --level === 0) break;
    }
    let e = k - 1;
    while (e >= 0 && /\s/.test(bare[e])) e -= 1;
    let s = e;
    while (s >= 0 && /[\w$]/.test(bare[s])) s -= 1;
    const callee = bare.slice(s + 1, e + 1);
    if (callee === "createTimeline") return true;
    if (callee === "transient") return /^\(\s*createTimeline\s*\(/.test(bare.slice(k, j));
    if (TIMELINE_CHAIN_METHODS.has(callee) && bare[s] === ".") return isTimelineCall(bare, s, names, depth + 1);
    return false;
  }
  let s = j;
  while (s >= 0 && /[\w$]/.test(bare[s])) s -= 1;
  return names.has(bare.slice(s + 1, j + 1));
}

const FORBIDDEN_EXACT = new Set([
  "width", "height", "minWidth", "maxWidth", "minHeight", "maxHeight", "top", "left", "right", "bottom", "inset",
  "fontSize", "letterSpacing", "lineHeight", "filter", "clipPath", "boxShadow", "backgroundColor", "color"
]);
const camel = (key) => key.replace(/-([a-z])/g, (_m, c) => c.toUpperCase());

/** Why an animation parameter key is not allowed (null when it is fine). */
function forbiddenAnimatedKey(rawKey) {
  if (rawKey.startsWith("--")) return "CSS custom property";
  const key = camel(rawKey);
  if (FORBIDDEN_EXACT.has(key) || /^(margin|padding)/.test(key)) return "layout/paint property";
  return null;
}

const SCROLL_BLOCKING_TYPES = new Set(["touchstart", "touchmove", "touchend", "touchcancel", "wheel", "mousewheel", "scroll"]);
const ALLOWED_IMPORTS = new Set(["./vendor/anime.esm.min.js", "./core.js", "./tokens.js"]);
const SIBLING_IMPORT_RE = /^\.\/[a-z0-9][a-z0-9.-]*\.js$/;

/**
 * Contract violations in one motion source file.
 * @param {string} src file contents
 * @param {{ file: string, isCore?: boolean, siblings?: Set<string> | null, passiveConsts?: Set<string> }} options
 */
function findViolations(src, { file, isCore = false, siblings = null, passiveConsts = new Set() }) {
  const { code, bare } = scanSource(src);
  const out = [];
  const report = (index, message) => out.push(`${file}:${lineOf(src, index)} ${message}`);

  // 1. Forbidden properties inside animation parameter objects (inline or passed by name).
  const names = timelineNames(bare);
  const callOpens = [];
  for (const m of bare.matchAll(/\b(?:animate|createAnimatable|createTimeline|enter)\s*\(/g)) callOpens.push(m.index + m[0].length - 1);
  for (const m of bare.matchAll(/(?<![.\w$])set\s*\(/g)) callOpens.push(m.index + m[0].length - 1);
  for (const m of bare.matchAll(/\.\s*(?:add|set)\s*\(/g)) if (isTimelineCall(bare, m.index, names)) callOpens.push(m.index + m[0].length - 1);
  for (const open of callOpens) {
    const close = matchBracket(bare, open);
    if (close === -1) continue;
    const scan = (from, to) => {
      for (const { key, index } of collectObjectKeys(code, bare, from, to)) {
        const why = forbiddenAnimatedKey(key);
        if (why) report(index, `animates "${key}" (${why}); only transform, opacity and SVG stroke-dashoffset may be animated`);
      }
    };
    scan(open + 1, close);
    for (const arg of splitArgs(bare, bare, open)) {
      if (!/^[A-Za-z_$][\w$]*$/.test(arg.text)) continue;
      const decl = new RegExp(`\\b(?:const|let|var)\\s+${arg.text}\\s*=\\s*(?:Object\\.freeze\\(\\s*)?\\{`).exec(bare);
      if (decl) {
        const brace = decl.index + decl[0].length - 1;
        scan(brace, matchBracket(bare, brace) + 1);
      }
      for (const assign of bare.matchAll(new RegExp(`\\b${arg.text}\\.([A-Za-z_$][\\w$]*)\\s*=(?!=)`, "g"))) {
        const why = forbiddenAnimatedKey(assign[1]);
        if (why) report(assign.index, `animates "${assign[1]}" via ${arg.text} (${why})`);
      }
    }
  }

  // 2. Raw listeners / observers belong to core.js only (ctx.on / ctx.observe elsewhere).
  if (!isCore) {
    for (const m of bare.matchAll(/\.\s*(addEventListener|addListener)\s*\(/g)) report(m.index, `raw ${m[1]}() — use ctx.on() so it is removed on cleanup and guarded by the circuit breaker`);
    for (const m of bare.matchAll(/\bnew\s+MutationObserver\s*\(/g)) report(m.index, "raw new MutationObserver() — use ctx.observe()");
  }

  // 3. Touch / wheel / scroll listeners must be passive.
  for (const m of bare.matchAll(/\b(?:on|addEventListener)\s*\(/g)) {
    const args = splitArgs(code, bare, m.index + m[0].length - 1);
    const isOn = !m[0].startsWith("addEventListener");
    const typeArg = args[isOn ? 1 : 0]?.text ?? "";
    const literal = /^(["'`])([\w-]+)\1$/.exec(typeArg);
    if (!literal || !SCROLL_BLOCKING_TYPES.has(literal[2])) continue;
    const opts = args[isOn ? 3 : 2]?.text ?? "";
    const passive = /\bpassive\s*:\s*true\b/.test(opts) || passiveConsts.has(opts.replace(/^.*\./, ""));
    if (!passive) report(m.index, `"${literal[2]}" listener without { passive: true }`);
  }

  // 4. Banned APIs (strings and comments do not count).
  for (const m of bare.matchAll(/\b(splitText|waapi)\b/g)) report(m.index, `uses ${m[1]} (not part of the vendored Anime.js build)`);
  for (const m of bare.matchAll(/\bconsole\s*\.\s*(\w+)/g)) if (m[1] !== "warn") report(m.index, `console.${m[1]}() — the motion layer may only console.warn`);

  // 5. Imports: vendor bundle, core, tokens or a sibling module only.
  const specifiers = [];
  for (const m of bare.matchAll(/\b(?:from|import)\s*(["'])/g)) specifiers.push({ index: m.index, at: m.index + m[0].length - 1 });
  for (const m of bare.matchAll(/\bimport\s*\(/g)) {
    const arg = splitArgs(code, bare, m.index + m[0].length - 1)[0];
    if (!arg || !/^(["'])[^"'`]+\1$/.test(arg.text)) { report(m.index, "dynamic import() needs a string literal"); continue; }
    specifiers.push({ index: m.index, at: arg.start + code.slice(arg.start).search(/["']/) });
  }
  for (const { index, at } of specifiers) {
    const quote = code[at];
    const spec = code.slice(at + 1, code.indexOf(quote, at + 1));
    const ok = ALLOWED_IMPORTS.has(spec) || (SIBLING_IMPORT_RE.test(spec) && (!siblings || siblings.has(spec.slice(2))));
    if (!ok) report(index, `imports "${spec}" (only ./vendor/anime.esm.min.js, ./core.js, ./tokens.js or a sibling ./*.js)`);
  }
  return out;
}

const motionFiles = () => fs.readdirSync(MOTION_DIR).filter((f) => f.endsWith(".js") && fs.statSync(path.join(MOTION_DIR, f)).isFile()).sort();

test("static guard: the scanner itself catches violations and ignores comments, strings and tokens", () => {
  const scan = (src) => findViolations(src, { file: "fixture.js", passiveConsts: new Set(["PASSIVE"]) });
  const bad = [
    "animate(el, { width: 100 })",
    "animate(el, { 'margin-top': 10 })",
    "set(el, { keyframes: [{ y: 0 }, { boxShadow: '0 0 0' }] })",
    "createAnimatable(el, { color: 200 })",
    "animate(el, { '--glow': 1 })",
    "ctx.enter(el, { y: 4, paddingTop: 2 })",
    "const params = { opacity: [0, 1] }; params.top = 3; animate(el, params)",
    "const p = { filter: 'blur(4px)' }; animate(el, p)",
    "const tl = createTimeline(); tl.add(el, { y: 4, letterSpacing: '1px' })",
    "createTimeline().add(a, { y: 1 }).add(b, { height: 2 })",
    "const state = {}; state.tl = ctx.transient(createTimeline({})); state.tl.set(el, { left: 0 })",
    "const tl = createTimeline({ defaults: { padding: 2 } })",
    "ctx.on(win, \"touchmove\", fn)",
    "ctx.on(win, \"wheel\", fn, { passive: false })",
    "el.addEventListener(\"click\", fn)",
    "matchMedia(q).addListener(fn)",
    "new MutationObserver(fn)",
    "console.log(1)",
    "console.error(1)",
    "import { animate } from \"animejs\"",
    "import x from \"../shared.js\"",
    "import(\"https://cdn.example/x.js\")",
    "import(name)",
    "splitText(el)"
  ];
  for (const src of bad) assert.ok(scan(src).length > 0, `should flag: ${src}`);
  const good = [
    "// animate(el, { width: 100 })",
    "/* el.addEventListener('x', f); console.log(1) */",
    "const s = \"animate(el, { width: 1 }) console.log() addEventListener(\";",
    "const t = `ctx.on(win, \"touchmove\", fn) ${a ? 1 : 2}`;",
    "animate(el, { x: DISTANCE.lg, y: cond ? top : 0, delay: stagger(60, { from: 'left' }) })",
    "animate(el, { opacity: [0, 1], onComplete: () => { const box = { width: 1, top: 2 }; use(box); } })",
    "animate(el, { scale: 1, onComplete() { const r = { height: 3 }; } })",
    "animate(el, { autoplay: onScroll({ enter: SCROLL.enter, target: el }), strokeDashoffset: [1, 0] })",
    "cache.set(el, { top: r.top, height: r.height }); seen.add({ width: 1 }); scope.add(() => { const o = { left: 1 }; })",
    "ctx.on(win, \"touchstart\", fn, { passive: true })",
    "ctx.on(win, \"scroll\", fn, PASSIVE)",
    "ctx.on(win, \"click\", fn)",
    "console.warn('x')",
    "import { animate } from \"./vendor/anime.esm.min.js\"; import { settle } from './core.js';",
    "import(\"./guards-debug.js\").then(() => {})",
    "const r = /animate\\(el, \\{ width: 1 \\}\\)/g;",
    "settle(el); tracked.set(el, now); el.classList.add('is-visible')"
  ];
  for (const src of good) assert.deepEqual(scan(src), [], `should not flag: ${src}`);
});

test("static guard: motion modules keep the contract (layout-free animation, ctx-managed passive listeners, clean imports)", () => {
  const files = motionFiles();
  assert.ok(files.includes("core.js") && files.includes("guards.js"));
  const sources = new Map(files.map((f) => [f, fs.readFileSync(path.join(MOTION_DIR, f), "utf8")]));
  // Shared `{ passive: true }` constants declared anywhere in the motion layer.
  const passiveConsts = new Set();
  for (const src of sources.values()) {
    const { code, bare } = scanSource(src);
    for (const m of bare.matchAll(/\b(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:Object\.freeze\(\s*)?\{/g)) {
      const brace = m.index + m[0].length - 1;
      if (/\bpassive\s*:\s*true\b/.test(code.slice(brace, matchBracket(bare, brace) + 1))) passiveConsts.add(m[1]);
    }
  }
  const siblings = new Set(files);
  const violations = files.flatMap((f) => findViolations(sources.get(f), { file: `scripts/motion/${f}`, isCore: f === "core.js", siblings, passiveConsts }));
  assert.deepEqual(violations, [], `motion contract violations:\n  ${violations.join("\n  ")}`);
});

test("static guard: every booted module imports cleanly in Node (no DOM at import time) with a valid shape", async () => {
  const index = fs.readFileSync(path.join(MOTION_DIR, "index.js"), "utf8");
  const { bare, code } = scanSource(index);
  const imports = new Map();
  for (const m of bare.matchAll(/\bimport\s+([A-Za-z_$][\w$]*)\s+from\s*(["'])/g)) {
    const at = m.index + m[0].length - 1;
    imports.set(m[1], code.slice(at + 1, code.indexOf(m[2], at + 1)));
  }
  const boot = /bootMotion\(\s*\[([^\]]*)\]/.exec(bare);
  assert.ok(boot, "index.js must call bootMotion([...])");
  const order = boot[1].split(",").map((s) => s.trim()).filter(Boolean);
  assert.equal(order[0], "guards", "guards must boot first");
  for (const name of order) {
    const spec = imports.get(name);
    assert.ok(spec, `bootMotion entry "${name}" has no default import`);
    const mod = (await import(pathToFileURL(path.join(MOTION_DIR, spec)).href)).default;
    assert.equal(typeof mod?.setup, "function", `${spec}: default export needs setup()`);
    assert.equal(mod.name, path.basename(spec, ".js"), `${spec}: module name must match its file`);
    if (mod.pages !== undefined) {
      assert.ok(Array.isArray(mod.pages) && mod.pages.every((p) => ["home", "member", "concerts"].includes(p)), `${spec}: invalid pages ${JSON.stringify(mod.pages)}`);
    }
  }
});

/** Style rules of a stylesheet, at-rule blocks flattened: [{ selectors, body, line }]. */
function cssRules(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const rules = [];
  const walk = (from, to) => {
    let i = from;
    while (i < to) {
      const open = src.indexOf("{", i);
      if (open === -1 || open >= to) return;
      const prelude = src.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < to && depth) { if (src[j] === "{") depth += 1; else if (src[j] === "}") depth -= 1; j += 1; }
      if (prelude.startsWith("@")) walk(open + 1, j - 1);
      else {
        const selectors = [];
        let level = 0;
        let start = 0;
        for (let k = 0; k < prelude.length; k += 1) {
          if (prelude[k] === "(") level += 1;
          else if (prelude[k] === ")") level -= 1;
          else if (prelude[k] === "," && level === 0) { selectors.push(prelude.slice(start, k).trim()); start = k + 1; }
        }
        selectors.push(prelude.slice(start).trim());
        rules.push({ selectors, body: src.slice(open + 1, j - 1), line: lineOf(src, open) });
      }
      i = j;
    }
  };
  walk(0, src.length);
  return rules;
}

test("static guard: motion.css hides content only under html.motion-ok and never blocks touch scrolling", () => {
  const css = fs.readFileSync(path.join(repoRoot, "styles", "motion.css"), "utf8");
  const problems = [];
  for (const { selectors, body, line } of cssRules(css)) {
    const hides = /(?:^|;)\s*opacity\s*:\s*0(?:\.0*)?\s*(?:!important\s*)?(?:;|$)/.test(body) || /(?:^|;)\s*visibility\s*:\s*hidden\b/.test(body);
    if (hides) {
      for (const sel of selectors) if (!/^(?:html|:root)?\.motion-ok(?![\w-])/.test(sel)) problems.push(`styles/motion.css:${line} "${sel}" hides content outside html.motion-ok`);
    }
    if (/(?:^|;)\s*touch-action\s*:\s*none\b/.test(body)) {
      for (const sel of selectors) {
        const last = sel.split(/[\s>+~]+/).filter(Boolean).pop() ?? "";
        if (/^(?:html|body|main|section)(?![\w-])/.test(last)) problems.push(`styles/motion.css:${line} "${sel}" sets touch-action: none on a scroll container`);
      }
    }
  }
  assert.deepEqual(problems, [], problems.join("\n"));
  const guardsSection = /\/\* ===== \[guards\][\s\S]*?\/\* ===== \[\/guards\]/.exec(css)?.[0] ?? "";
  assert.ok(guardsSection.includes("@media print"), "guards CSS keeps its print safety net");
});
