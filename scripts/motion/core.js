// @ts-check
/* ==========================================================================
   ATELIER IVE — Motion Core (Anime.js v5)
   --------------------------------------------------------------------------
   Shared runtime for every motion module. It owns:

   1. Lifecycle — each module runs inside its own Anime.js Scope
      (createScope + mediaQueries). Animations created synchronously during
      setup are registered to the scope; listeners/observers registered through
      the context are removed on cleanup; the scope is reverted (inline styles
      removed) when media queries change or motion is disabled.
   2. Accessibility — `prefers-reduced-motion: reduce` is detected globally
      (preflight at first paint + live media-query changes). Reduced motion
      skips decorative motion and reveals everything instantly.
   3. Fail-open circuit breaker — any error in a motion module reverts every
      scope, removes `html.motion-ok` and reveals all content, so the site
      falls back to its original static behavior instead of breaking.
   4. Pending/settle protocol — elements that start hidden carry
      `data-motion-enter` (CSS hides them only while `html.motion-ok` is set);
      `settle()` marks them `done` and drops inline motion styles.
   5. Idle tracking — `whenIdle()` / `ATELIER_MOTION` for guardrails and tests.

   Module contract (see defineMotionModule):
     export default defineMotionModule({
       name: "cards",
       pages: ["home", "member", "concerts"],
       setup(ctx) {
         // build long-lived controllers here; return an optional cleanup
       }
     });

   Rules for module authors:
   - Never touch the DOM at import time; do everything inside setup().
   - Register listeners/observers only during setup via ctx.on / ctx.observe /
     ctx.onCleanup (never inside event handlers → no duplicate bindings).
   - Event-driven (runtime) animations must be wrapped with ctx.transient(...)
     so they are reverted on cleanup without growing the scope (no leaks).
   - setup() may re-run after media-query changes: play one-shot entrances only
     when ctx.firstRun is true, otherwise ctx.settle() the targets.
   - Entrance animations must use explicit [from, to] values (pending elements
     compute to opacity 0) and must end in ctx.settle().
   - Use translateX/translateY rather than the x/y shorthands: on SVG elements
     Anime.js animates the x/y attributes instead of a transform.
   ========================================================================== */

import { animate, createScope, engine, version } from "./vendor/anime.esm.min.js";
import { DISTANCE, DURATION, EASE } from "./tokens.js";

/** @typedef {import("./vendor/anime.esm.min.js").Scope} Scope */
/** @typedef {import("./vendor/anime.esm.min.js").JSAnimation} JSAnimation */
/** @typedef {import("./vendor/anime.esm.min.js").Timeline} Timeline */
/** @typedef {import("./vendor/anime.esm.min.js").Timer} Timer */
/** @typedef {import("./vendor/anime.esm.min.js").AnimationParams} AnimationParams */
/** @typedef {import("./vendor/anime.esm.min.js").EasingParam} EasingParam */
/** @typedef {import("./vendor/anime.esm.min.js").FunctionValue} FunctionValue */
/** @typedef {"home" | "member" | "concerts" | "unknown"} MotionPage */
/** @typedef {Element | Iterable<Element> | ArrayLike<Element> | string | null | undefined} ElementTargets */

/** Anime.js version bundled in scripts/motion/vendor. */
export const ANIME_VERSION = version;

/** Media queries every motion scope reacts to (scope refreshes when one flips). */
export const MEDIA_QUERIES = Object.freeze({
  reduceMotion: "(prefers-reduced-motion: reduce)",
  mobile: "(max-width: 768px)",
  coarse: "(pointer: coarse)",
  hover: "(hover: hover) and (pointer: fine)"
});

/** Classes on <html> that describe the motion state (see scripts/motion-preflight.js). */
export const HTML_CLASS = Object.freeze({
  /** Motion allowed; pre-hide CSS for pending entrances is active. Set by preflight. */
  ok: "motion-ok",
  /** Core finished booting every module. */
  ready: "motion-ready",
  /** User prefers reduced motion. */
  reduce: "motion-reduce",
  /** Circuit breaker tripped (or disabled manually): static site behavior. */
  off: "motion-off",
  /** Preflight timed out before the core booted; content was revealed statically. */
  failsafe: "motion-failsafe"
});

/** Attribute marking an element whose entrance is pending ("") or finished ("done"). */
export const ENTER_ATTR = "data-motion-enter";
export const ENTER_DONE = "done";

/** Inline properties Anime.js writes for our GPU-friendly animations. */
const MOTION_INLINE_PROPS = ["opacity", "transform", "translate", "scale", "rotate", "will-change"];

/** @param {unknown} value @returns {value is Element} */
const isElement = (value) => typeof Element !== "undefined" && value instanceof Element;

/**
 * Normalize targets (element, list, selector) into an array of Elements.
 * @param {ElementTargets} targets
 * @param {ParentNode | null} [root]
 * @returns {Element[]}
 */
export function toElements(targets, root = globalThis.document ?? null) {
  if (!targets) return [];
  if (typeof targets === "string") return root ? Array.from(root.querySelectorAll(targets)) : [];
  if (isElement(targets)) return [targets];
  return Array.from(/** @type {ArrayLike<Element>} */ (targets)).filter(isElement);
}

/**
 * Whether the user asked the OS/browser to minimize motion.
 * @param {Pick<Window, "matchMedia"> | null | undefined} [win]
 */
export function prefersReducedMotion(win = globalThis.window) {
  try {
    return Boolean(win?.matchMedia?.(MEDIA_QUERIES.reduceMotion)?.matches);
  } catch {
    return false;
  }
}

/**
 * Identify which page of the magazine is running.
 * @param {Document | null | undefined} [doc]
 * @returns {MotionPage}
 */
export function detectPage(doc = globalThis.document) {
  if (!doc) return "unknown";
  const body = doc.body;
  if (body?.classList.contains("member-page")) return "member";
  if (body?.classList.contains("concert-page")) return "concerts";
  if (doc.getElementById("cover")) return "home";
  return "unknown";
}

/**
 * Mark elements as pending: while `html.motion-ok` is set, CSS keeps them at
 * opacity 0 until their entrance runs. No-op for already settled elements.
 * @param {ElementTargets} targets
 */
export function markPending(targets) {
  for (const el of toElements(targets)) {
    if (el.getAttribute(ENTER_ATTR) !== ENTER_DONE) el.setAttribute(ENTER_ATTR, "");
  }
}

/**
 * Put elements in their final, visible state: mark the entrance done and drop
 * the inline motion styles (opacity/transform) written by Anime.js.
 * @param {ElementTargets} targets
 * @param {{ clearInline?: boolean }} [options]
 */
export function settle(targets, { clearInline = true } = {}) {
  for (const el of toElements(targets)) {
    el.setAttribute(ENTER_ATTR, ENTER_DONE);
    if (!clearInline) continue;
    const style = /** @type {ElementCSSInlineStyle} */ (/** @type {unknown} */ (el)).style;
    if (style) for (const prop of MOTION_INLINE_PROPS) style.removeProperty(prop);
  }
}

/**
 * Elements whose entrance is still pending.
 * @param {ParentNode | null} [root]
 * @returns {Element[]}
 */
export function pendingElements(root = globalThis.document ?? null) {
  return root ? Array.from(root.querySelectorAll(`[${ENTER_ATTR}]:not([${ENTER_ATTR}="${ENTER_DONE}"])`)) : [];
}

/* --------------------------------------------------------------------------
   Engine idle tracking
   -------------------------------------------------------------------------- */

/**
 * @typedef {Object} EngineChild
 * @property {boolean} paused
 * @property {boolean} completed
 * @property {number} iterationCount
 * @property {EngineChild | null} _next
 * @property {(muteCallbacks?: boolean) => unknown} complete
 */

/** @returns {EngineChild | null} */
const firstEngineChild = () => /** @type {{ _head?: EngineChild | null }} */ (/** @type {unknown} */ (engine))._head ?? null;

/** True when no finite Anime.js animation/timeline is currently running. */
export function isEngineIdle() {
  for (let child = firstEngineChild(); child; child = child._next) {
    if (!child.paused && !child.completed && child.iterationCount !== Infinity) return false;
  }
  return true;
}

/**
 * Resolve once the engine has been idle for two consecutive checks.
 * @param {{ timeout?: number }} [options]
 * @returns {Promise<boolean>} true when idle, false on timeout
 */
export function whenIdle({ timeout = 5000 } = {}) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    let quiet = 0;
    const check = () => {
      quiet = isEngineIdle() ? quiet + 1 : 0;
      if (quiet >= 2) return resolve(true);
      if (Date.now() - startedAt > timeout) return resolve(false);
      setTimeout(check, 16);
    };
    setTimeout(check, 0);
  });
}

/** Jump every running finite animation to its end state (tests/guardrails). */
export function completeRunningAnimations() {
  /** @type {EngineChild[]} */
  const running = [];
  for (let child = firstEngineChild(); child; child = child._next) {
    if (!child.paused && !child.completed && child.iterationCount !== Infinity) running.push(child);
  }
  for (const child of running) {
    try { child.complete(); } catch { /* already reverted */ }
  }
  return running.length;
}

/* --------------------------------------------------------------------------
   Module registry, context & circuit breaker
   -------------------------------------------------------------------------- */

/**
 * @typedef {Object} EnterOptions
 * @property {number} [y] start offset on the Y axis in px (default DISTANCE.md; 0 disables)
 * @property {number} [x] start offset on the X axis in px
 * @property {number} [scale] start scale (e.g. SCALE.enter)
 * @property {number} [duration] default DURATION.base
 * @property {number | FunctionValue} [delay] number or stagger()
 * @property {EasingParam} [ease] default EASE.editorial
 * @property {() => void} [onComplete]
 */

/**
 * @typedef {Object} MotionContext
 * @property {string} name module name
 * @property {MotionPage} page current page
 * @property {Document} doc
 * @property {Window} win
 * @property {Scope} scope Anime.js scope of this module (setup runs inside scope.execute)
 * @property {boolean} reduced prefers-reduced-motion is active → no decorative motion
 * @property {boolean} entrances hidden-start entrances may run (false when reduced, disabled or revealed by the preflight failsafe)
 * @property {boolean} mobile (max-width: 768px)
 * @property {boolean} coarse (pointer: coarse) — touch-first device
 * @property {boolean} hover (hover: hover) and (pointer: fine) — real hover available
 * @property {boolean} firstRun true on the first setup of this page view, false on re-runs after media-query changes
 * @property {(target: EventTarget | null | undefined, type: string, handler: (event: any) => void, options?: AddEventListenerOptions | boolean) => () => void} on add a listener removed on cleanup (handler errors trip the circuit breaker)
 * @property {(target: Node | null | undefined, options: MutationObserverInit, callback: MutationCallback) => () => void} observe MutationObserver disconnected on cleanup
 * @property {(cleanup: () => void) => void} onCleanup register any other teardown
 * @property {<T extends JSAnimation | Timeline | Timer>(tickable: T) => T} transient track a runtime animation so cleanup reverts it (not stored in the scope)
 * @property {(targets: ElementTargets, options?: EnterOptions) => JSAnimation | null} enter standard fade + rise entrance ending in settle()
 * @property {(targets: ElementTargets) => void} settle
 * @property {(targets: ElementTargets) => void} markPending
 */

/**
 * @typedef {Object} MotionModule
 * @property {string} name
 * @property {MotionPage[]} [pages] pages the module runs on (default: all)
 * @property {(ctx: MotionContext) => void | (() => void)} setup
 */

/**
 * Identity helper that types a motion module definition.
 * @param {MotionModule} definition
 * @returns {MotionModule}
 */
export function defineMotionModule(definition) {
  return definition;
}

/** @type {{ name: string, scope: Scope }[]} */
const registry = [];
/** @type {Set<Set<JSAnimation | Timeline | Timer>>} */
const transientGroups = new Set();
let disabled = false;
let booted = false;

/** Whether the circuit breaker tripped (or motion was disabled manually). */
export function isMotionDisabled() {
  return disabled;
}

/**
 * Revert a set of runtime animations, ignoring ones already finished.
 * @param {Set<JSAnimation | Timeline | Timer>} group
 */
function revertGroup(group) {
  for (const tickable of group) {
    try { tickable.revert(); } catch { /* already reverted */ }
  }
  group.clear();
}

/**
 * Trip the circuit breaker: revert every scope and runtime animation, reveal
 * all pending content and fall back to the static (CSS-only) site.
 * @param {string} reason
 * @param {unknown} [error]
 */
export function disableMotion(reason, error) {
  if (disabled) return;
  disabled = true;
  const doc = globalThis.document;
  const html = doc?.documentElement;
  html?.classList.remove(HTML_CLASS.ok);
  html?.classList.add(HTML_CLASS.off);
  for (const { scope } of registry.splice(0)) {
    try { scope.revert(); } catch { /* keep reverting the rest */ }
  }
  for (const group of transientGroups) revertGroup(group);
  transientGroups.clear();
  if (doc) settle(pendingElements(doc));
  console.warn(`[ATELIER motion] disabled: ${reason}`, error ?? "");
}

/**
 * @param {MotionModule} mod
 * @param {Document} doc
 * @param {Window} win
 * @param {MotionPage} page
 */
function runModule(mod, doc, win, page) {
  const html = doc.documentElement;
  const scope = createScope({
    mediaQueries: { ...MEDIA_QUERIES },
    defaults: { ease: EASE.editorial, duration: DURATION.base }
  });
  let runs = 0;

  scope.add((self) => {
    const current = /** @type {Scope} */ (self);
    /** @type {(() => void)[]} */
    const cleanups = [];
    /** @type {Set<JSAnimation | Timeline | Timer>} */
    const transients = new Set();
    transientGroups.add(transients);
    const matches = current.matches;
    const reduced = Boolean(matches.reduceMotion);
    const entrances = !disabled && !reduced && html.classList.contains(HTML_CLASS.ok);

    /** @type {(where: string, err: unknown) => void} */
    const fail = (where, err) => queueMicrotask(() => disableMotion(`module "${mod.name}" failed in ${where}`, err));

    /** @type {MotionContext["transient"]} */
    const transient = (tickable) => {
      for (const t of transients) {
        const state = /** @type {{ completed?: boolean, cancelled?: boolean }} */ (t);
        if (state.completed || state.cancelled) transients.delete(t);
      }
      transients.add(tickable);
      return tickable;
    };

    /** @type {MotionContext} */
    const ctx = {
      name: mod.name,
      page,
      doc,
      win,
      scope: current,
      reduced,
      entrances,
      mobile: Boolean(matches.mobile),
      coarse: Boolean(matches.coarse),
      hover: Boolean(matches.hover),
      firstRun: runs === 0,
      on(target, type, handler, options) {
        if (!target) return () => {};
        /** @param {Event} event */
        const wrapped = (event) => {
          try { handler(event); } catch (err) { fail(`${type} handler`, err); }
        };
        target.addEventListener(type, wrapped, options);
        const off = () => target.removeEventListener(type, wrapped, options);
        cleanups.push(off);
        return off;
      },
      observe(target, options, callback) {
        if (!target || typeof MutationObserver === "undefined") return () => {};
        const observer = new MutationObserver((records, obs) => {
          try { callback(records, obs); } catch (err) { fail("mutation observer", err); }
        });
        observer.observe(target, options);
        const stop = () => observer.disconnect();
        cleanups.push(stop);
        return stop;
      },
      onCleanup(cleanup) {
        cleanups.push(cleanup);
      },
      transient,
      enter(targets, options = {}) {
        const els = toElements(targets, doc);
        if (!els.length) return null;
        if (!entrances || disabled) {
          settle(els);
          options.onComplete?.();
          return null;
        }
        /** @type {AnimationParams} */
        const params = {
          opacity: [0, 1],
          duration: options.duration ?? DURATION.base,
          ease: options.ease ?? EASE.editorial,
          onComplete: () => {
            settle(els);
            options.onComplete?.();
          }
        };
        if (options.delay !== undefined) params.delay = options.delay;
        // translateX/Y (not the x/y shorthands): on SVG targets Anime.js would
        // animate the x/y *attributes* instead of a GPU transform.
        const y = options.y ?? DISTANCE.md;
        if (y) params.translateY = [y, 0];
        if (options.x) params.translateX = [options.x, 0];
        if (options.scale !== undefined && options.scale !== 1) params.scale = [options.scale, 1];
        return transient(animate(els, params));
      },
      settle: (targets) => settle(toElements(targets, doc)),
      markPending: (targets) => {
        if (entrances && !disabled) markPending(toElements(targets, doc));
      }
    };

    try {
      const result = mod.setup(ctx);
      if (typeof result === "function") cleanups.push(result);
    } catch (err) {
      fail("setup", err);
    }
    runs += 1;

    return () => {
      revertGroup(transients);
      transientGroups.delete(transients);
      for (let i = cleanups.length - 1; i >= 0; i -= 1) {
        try { cleanups[i](); } catch { /* continue tearing down */ }
      }
      cleanups.length = 0;
    };
  });

  registry.push({ name: mod.name, scope });
}

/**
 * Reflect the live reduced-motion preference on <html>. Pre-hide CSS can only
 * be switched off at runtime (never re-armed), so content never disappears.
 * @param {Document} doc
 * @param {Window} win
 */
function syncReducedMotionClass(doc, win) {
  const html = doc.documentElement;
  if (prefersReducedMotion(win)) {
    html.classList.remove(HTML_CLASS.ok);
    html.classList.add(HTML_CLASS.reduce);
    settle(pendingElements(doc));
  } else {
    html.classList.remove(HTML_CLASS.reduce);
  }
}

/**
 * @param {MotionModule[]} modules
 * @param {Document} doc
 * @param {Window} win
 */
function startMotion(modules, doc, win) {
  const html = doc.documentElement;
  const page = detectPage(doc);
  engine.defaults.ease = EASE.editorial;
  engine.defaults.duration = DURATION.base;
  engine.pauseOnDocumentHidden = true;

  if (html.classList.contains(HTML_CLASS.failsafe)) html.classList.remove(HTML_CLASS.ok);
  syncReducedMotionClass(doc, win);
  const reduceQuery = win.matchMedia?.(MEDIA_QUERIES.reduceMotion);
  reduceQuery?.addEventListener?.("change", () => syncReducedMotionClass(doc, win));

  // Safety net: an uncaught error thrown from a motion module disables motion.
  win.addEventListener("error", (event) => {
    if (String(event.filename || "").includes("/scripts/motion/")) disableMotion("uncaught runtime error", event.error);
  });

  for (const mod of modules) {
    if (disabled) break;
    if (mod.pages && !mod.pages.includes(page)) continue;
    runModule(mod, doc, win, page);
  }

  html.classList.add(HTML_CLASS.ready);
  exposeDebugApi(modules, doc, win);
}

/**
 * Publish window.ATELIER_MOTION for diagnostics, guardrails and E2E tests.
 * @param {MotionModule[]} modules
 * @param {Document} doc
 * @param {Window} win
 */
function exposeDebugApi(modules, doc, win) {
  const api = Object.freeze({
    version: ANIME_VERSION,
    modules: Object.freeze(modules.map((m) => m.name)),
    get page() { return detectPage(doc); },
    get enabled() { return !disabled && doc.documentElement.classList.contains(HTML_CLASS.ok); },
    get reduced() { return prefersReducedMotion(win); },
    get disabled() { return disabled; },
    isIdle: isEngineIdle,
    whenIdle,
    /** Finish running animations instantly; returns how many were completed. */
    settleRunning: completeRunningAnimations,
    /** Reveal every pending element (failsafe helper). */
    revealAll: () => settle(pendingElements(doc)),
    pending: () => pendingElements(doc),
    /** @param {string} [reason] */
    disable: (reason = "disabled via ATELIER_MOTION.disable()") => disableMotion(reason)
  });
  /** @type {Window & { ATELIER_MOTION?: typeof api }} */ (win).ATELIER_MOTION = api;
}

/**
 * Boot every motion module once the page's own scripts have rendered (they
 * all listen for DOMContentLoaded on `document`). The entry is an async
 * module script, so it may run just before or after that event: before it,
 * the core listens on `window`, which runs after every `document` listener
 * whatever the registration order (the event bubbles from the document to the
 * window) — so even an entry moved ahead of the classic scripts enhances fully
 * rendered markup; after it, the core starts at once.
 * @param {MotionModule[]} modules
 * @param {{ doc?: Document, win?: Window }} [env]
 */
export function bootMotion(modules, env = {}) {
  const doc = env.doc ?? globalThis.document;
  const win = env.win ?? globalThis.window;
  if (!doc || !win || booted) return;
  booted = true;
  const start = () => {
    try {
      startMotion(modules, doc, win);
    } catch (err) {
      disableMotion("boot failed", err);
      doc.documentElement.classList.add(HTML_CLASS.ready);
    }
  };
  if (domContentLoadedFired(doc, win)) {
    start();
    return;
  }
  let started = false;
  const startOnce = () => {
    if (started) return;
    started = true;
    start();
  };
  win.addEventListener("DOMContentLoaded", startOnce, { once: true });
  // Fallback for engines without navigation timing that already fired DOMContentLoaded.
  win.addEventListener("load", startOnce, { once: true });
}

/**
 * Whether DOMContentLoaded has already been dispatched. readyState alone can't
 * tell: after parsing the document is "interactive" before DOMContentLoaded
 * fires (HTML spec: deferred scripts run in between, and an async module can
 * execute in that gap too), i.e. possibly before the legacy renderers.
 * @param {Pick<Document, "readyState">} doc
 * @param {{ performance?: { getEntriesByType?: (type: string) => PerformanceEntryList } }} win
 * @returns {boolean}
 */
export function domContentLoadedFired(doc, win) {
  if (doc.readyState === "complete") return true;
  if (doc.readyState === "loading") return false;
  const entries = win.performance?.getEntriesByType?.("navigation");
  const nav = /** @type {PerformanceNavigationTiming | undefined} */ (entries?.[0]);
  return Boolean(nav && nav.domContentLoadedEventStart > 0);
}
