// @ts-check
/* ==========================================================================
   ATELIER IVE — Motion module: guards
   Performance & stability guardrails (owner: Perf & Guardrails agent).
   --------------------------------------------------------------------------
   Runs first on every page and never animates anything itself. Whatever the
   other motion modules do, content must never stay hidden:

   1. Stuck-content watchdog — a hidden-start element (pending
      `data-motion-enter`, or a legacy `.reveal` block that never received
      `.is-visible`) that is rendered and already past every legitimate enter
      threshold (top above 85% of the viewport — SCROLL.enter is 88% — or
      anywhere in view once the page cannot scroll any further) is settled
      after GRACE_MS. Per-element "first eligible" timestamps make sure
      running entrances are never cut short; zero-size boxes (inactive tab
      panels), [hidden]/[inert] subtrees and closed overlays are ignored
      until they are shown. Sweeps run after boot, at scroll/resize end, on
      hashchange, when the tab becomes visible again, on bfcache restores and
      on a slow timer while anything is pending. Each sweep batches every
      layout read before its first write.
   2. Instant reveal when entrances are not allowed (reduced motion,
      failsafe), before printing (`beforeprint` and print media) and, for
      everything already in view, on bfcache restores.
   3. will-change hygiene — inline will-change left on settled elements is
      dropped once the Anime.js engine is idle.
   4. Debug-only instrumentation (`?motion-debug` or
      `localStorage.atelierMotionDebug = "1"`): long tasks, concurrent
      animations and CLS via console.warn. It is loaded lazily, so normal page
      views neither download it nor print anything.
   ========================================================================== */

import {
  ENTER_ATTR,
  ENTER_DONE,
  completeRunningAnimations,
  defineMotionModule,
  isEngineIdle,
  settle
} from "./core.js";
import { DURATION, LIMITS } from "./tokens.js";

/** How long (ms) an eligible element may stay hidden before the watchdog settles it. */
export const GRACE_MS = LIMITS.maxEntranceMs + DURATION.slow;
/** Hard cap (ms) for entrances that are visibly in progress when their grace expires. */
export const MAX_GRACE_MS = 2 * GRACE_MS;
/** An element is past every enter threshold once its top is above this share of the viewport. */
export const ELIGIBLE_TOP_RATIO = 0.85;
/** Quiet time (ms) after the last scroll/resize event that counts as "scroll end". */
export const QUIET_MS = 140;
/** Re-check cadence (ms) while something is pending but nothing is due yet. */
export const IDLE_SWEEP_MS = 1000;
/** Delay (ms) before sweeping after a module marks new pending elements. */
export const MUTATION_SWEEP_MS = 250;
/** Attribute recording that (and why) the guards had to settle an element. */
export const RESCUED_ATTR = "data-motion-rescued";
/** `?motion-debug` query parameter / localStorage key enabling the debug instrumentation. */
export const DEBUG_PARAM = "motion-debug";
export const DEBUG_STORAGE_KEY = "atelierMotionDebug";

const REVEAL_CLASS = "reveal";
const REVEAL_VISIBLE_CLASS = "is-visible";
const PENDING_SELECTOR = `[${ENTER_ATTR}]:not([${ENTER_ATTR}="${ENTER_DONE}"])`;
const CANDIDATE_SELECTOR = `${PENDING_SELECTOR}, .${REVEAL_CLASS}:not(.${REVEAL_VISIBLE_CLASS})`;
const STALE_WILL_CHANGE_SELECTOR = `[${ENTER_ATTR}="${ENTER_DONE}"][style*="will-change"]`;
const DEBUG_TAG = "[ATELIER motion][guards]";
const PASSIVE = Object.freeze({ passive: true });

/* --------------------------------------------------------------------------
   Pure helpers (unit-tested in tests/unit/motion-guards.test.mjs)
   -------------------------------------------------------------------------- */

/** @typedef {{ top: number, width: number, height: number }} RectLike */

/**
 * @template T
 * @typedef {Object} SweepItem
 * @property {T} el
 * @property {RectLike} rect bounding client rect measured during the read phase
 * @property {boolean} [animating] an entrance is visibly in progress (0 < inline opacity < 1)
 */

/**
 * Whether a hidden-start element is past every legitimate enter threshold:
 * rendered (non-zero box) with its top above ELIGIBLE_TOP_RATIO of the
 * viewport (which includes lying entirely above it) or, once the page cannot
 * scroll any further, with its top anywhere inside the viewport.
 * @param {RectLike | null | undefined} rect
 * @param {number} viewportHeight
 * @param {{ atScrollEnd?: boolean }} [options]
 */
export function isEligible(rect, viewportHeight, { atScrollEnd = false } = {}) {
  if (!rect || !(rect.width > 0) || !(rect.height > 0) || !Number.isFinite(rect.top)) return false;
  if (!(viewportHeight > 0)) return false;
  if (rect.top < viewportHeight * ELIGIBLE_TOP_RATIO) return true;
  return atScrollEnd && rect.top < viewportHeight;
}

/**
 * Whether an element first seen eligible at `firstSeen` has exhausted its grace period.
 * @param {number | null | undefined} firstSeen
 * @param {number} now
 * @param {number} [grace]
 */
export function isStuck(firstSeen, now, grace = GRACE_MS) {
  return typeof firstSeen === "number" && Number.isFinite(firstSeen) && now - firstSeen >= grace;
}

/**
 * Whether the document is scrolled to its end (nothing below can rise any further).
 * @param {number} scrollTop
 * @param {number} viewportHeight
 * @param {number} scrollHeight
 */
export function isAtScrollEnd(scrollTop, viewportHeight, scrollHeight) {
  if (![scrollTop, viewportHeight, scrollHeight].every(Number.isFinite)) return false;
  return scrollTop + viewportHeight >= scrollHeight - 2;
}

/**
 * Whether an inline opacity value shows an entrance that is visibly in progress.
 * @param {string | null | undefined} inlineOpacity
 */
export function isVisiblyAnimating(inlineOpacity) {
  if (!inlineOpacity) return false;
  const value = Number.parseFloat(inlineOpacity);
  return Number.isFinite(value) && value > 0.01 && value < 0.99;
}

/**
 * Plan one watchdog sweep: which eligible elements are due (to be settled now),
 * which keep their first-eligible timestamp, and when to look again.
 * Elements that are not eligible drop their timestamp, so the grace period
 * restarts whenever they become eligible again.
 * @template T
 * @param {SweepItem<T>[]} items
 * @param {ReadonlyMap<T, number>} firstSeen
 * @param {{ now: number, viewportHeight: number, atScrollEnd?: boolean, grace?: number, maxGrace?: number }} env
 * @returns {{ due: T[], tracked: Map<T, number>, nextCheckIn: number | null }}
 */
export function planSweep(items, firstSeen, env) {
  const grace = Math.max(0, env.grace ?? GRACE_MS);
  const maxGrace = Math.max(grace, env.maxGrace ?? MAX_GRACE_MS);
  /** @type {Map<T, number>} */
  const tracked = new Map();
  /** @type {T[]} */
  const due = [];
  let next = Infinity;
  for (const { el, rect, animating } of items) {
    if (!isEligible(rect, env.viewportHeight, { atScrollEnd: env.atScrollEnd })) continue;
    const seen = firstSeen.get(el) ?? env.now;
    const limit = animating ? maxGrace : grace;
    if (isStuck(seen, env.now, limit)) {
      due.push(el);
      continue;
    }
    tracked.set(el, seen);
    next = Math.min(next, seen + limit - env.now);
  }
  return { due, tracked, nextCheckIn: next === Infinity ? null : Math.max(0, next) };
}

/**
 * Shift first-eligible timestamps forward by a pause (time spent in a hidden
 * tab), so entrances that the engine paused meanwhile are not cut short.
 * @template T
 * @param {ReadonlyMap<T, number>} firstSeen
 * @param {number} pauseMs
 * @returns {Map<T, number>}
 */
export function shiftTimestamps(firstSeen, pauseMs) {
  const delta = Number.isFinite(pauseMs) && pauseMs > 0 ? pauseMs : 0;
  /** @type {Map<T, number>} */
  const shifted = new Map();
  for (const [el, seen] of firstSeen) shifted.set(el, seen + delta);
  return shifted;
}

/**
 * Debug switch: `?motion-debug` (any value but 0/false/off) or the stored value "1".
 * @param {string | null | undefined} search location.search
 * @param {string | null | undefined} stored localStorage[DEBUG_STORAGE_KEY]
 */
export function parseDebugFlag(search, stored) {
  if (stored === "1") return true;
  if (typeof search !== "string" || !search) return false;
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  if (!params.has(DEBUG_PARAM)) return false;
  const value = (params.get(DEBUG_PARAM) ?? "").trim().toLowerCase();
  return value !== "0" && value !== "false" && value !== "off";
}

/* --------------------------------------------------------------------------
   DOM helpers
   -------------------------------------------------------------------------- */

/**
 * Whether an element still waits for its entrance (pending or unrevealed `.reveal`).
 * @param {Element} el
 */
function isHiddenStart(el) {
  const state = el.getAttribute(ENTER_ATTR);
  if (state !== null && state !== ENTER_DONE) return true;
  return el.classList.contains(REVEAL_CLASS) && !el.classList.contains(REVEAL_VISIBLE_CLASS);
}

/**
 * Put a hidden-start element in its final visible state: pending entrances are
 * settled (inline motion styles dropped) and legacy `.reveal` blocks get
 * `.is-visible`.
 * @param {Element} el
 */
function revealElement(el) {
  const state = el.getAttribute(ENTER_ATTR);
  if (state !== null && state !== ENTER_DONE) settle(el);
  if (el.classList.contains(REVEAL_CLASS)) el.classList.add(REVEAL_VISIBLE_CLASS);
}

/**
 * Whether the element sits inside UI that is deliberately not shown right
 * now: a [hidden]/[inert] subtree, visibility:hidden, or a transparent
 * container such as a closed modal. Its own opacity is ignored (hidden-start
 * elements are transparent by design), and so are hidden-start ancestors,
 * which the same sweep settles. Read-only.
 * @param {Element} el
 * @param {Window} win
 */
function isConcealed(el, win) {
  if (el.closest("[hidden], [inert]")) return true;
  if (win.getComputedStyle(el).visibility !== "visible") return true;
  const root = el.ownerDocument.documentElement;
  for (let node = el.parentElement; node && node !== root; node = node.parentElement) {
    if (isHiddenStart(node)) continue;
    if (Number.parseFloat(win.getComputedStyle(node).opacity) < 0.01) return true;
  }
  return false;
}

/** @param {Element} el */
function describe(el) {
  const id = el.id ? `#${el.id}` : "";
  const classes = Array.from(el.classList).slice(0, 3).map((c) => `.${c}`).join("");
  return `${el.tagName.toLowerCase()}${id}${classes}`;
}

/** @param {Window} win */
function readDebugFlag(win) {
  /** @type {string | null} */
  let stored;
  try {
    stored = win.localStorage?.getItem(DEBUG_STORAGE_KEY) ?? null;
  } catch {
    stored = null;
  }
  return parseDebugFlag(win.location?.search, stored);
}

/* --------------------------------------------------------------------------
   Module
   -------------------------------------------------------------------------- */

export default defineMotionModule({
  name: "guards",
  setup(ctx) {
    const { doc, win } = ctx;
    const debug = readDebugFlag(win);
    const now = () => win.performance.now();
    const observeRoot = doc.body ?? doc.documentElement;
    let disposed = false;
    ctx.onCleanup(() => { disposed = true; });

    if (debug) {
      /** @type {null | import("./guards-debug.js").DebugHandle} */
      let instrumentation = null;
      import("./guards-debug.js")
        .then(({ startDebugInstrumentation }) => {
          if (!disposed) instrumentation = startDebugInstrumentation({ win, page: ctx.page, entranceWindow: ctx.firstRun });
        })
        .catch((err) => console.warn(`${DEBUG_TAG} debug instrumentation unavailable`, err));
      ctx.on(doc, "visibilitychange", () => {
        if (doc.visibilityState === "hidden") instrumentation?.report("page hidden");
      });
      ctx.onCleanup(() => instrumentation?.stop());
    }

    /** Settle every pending element (core settle; `.reveal` handling stays legacy). */
    const settleAllPending = () => {
      for (const el of doc.querySelectorAll(PENDING_SELECTOR)) settle(el);
    };

    // Entrances not allowed (reduced motion, failsafe): nothing may stay hidden,
    // including elements a module marks pending later on.
    if (!ctx.entrances) {
      settleAllPending();
      ctx.observe(observeRoot, { subtree: true, attributes: true, attributeFilter: [ENTER_ATTR] }, settleAllPending);
      return;
    }

    /** @type {Map<Element, number>} first-eligible timestamps */
    let firstSeen = new Map();
    let timer = 0;
    let timerDueAt = Infinity;
    let frame = 0;
    let quietTimer = 0;
    let lastEventAt = 0;
    let hiddenAt = 0;

    /** @param {Element} el @param {string} reason */
    const rescue = (el, reason) => {
      revealElement(el);
      el.setAttribute(RESCUED_ATTR, reason);
      if (debug) console.warn(`${DEBUG_TAG} ${reason}: settled ${describe(el)} (still hidden after its grace period)`);
    };

    /** Drop inline will-change from settled elements once nothing is animating. */
    const dropStaleWillChange = () => {
      const stale = doc.querySelectorAll(STALE_WILL_CHANGE_SELECTOR);
      if (!stale.length) return;
      if (!isEngineIdle()) {
        schedule(IDLE_SWEEP_MS);
        return;
      }
      for (const el of stale) /** @type {ElementCSSInlineStyle} */ (/** @type {unknown} */ (el)).style.removeProperty("will-change");
    };

    /** @param {{ grace?: number }} [options] */
    const sweep = ({ grace } = {}) => {
      // Read phase: every layout read happens before the first DOM write.
      const docEl = doc.documentElement;
      const viewportHeight = win.innerHeight || docEl.clientHeight;
      const atScrollEnd = isAtScrollEnd(win.scrollY, viewportHeight, docEl.scrollHeight);
      const candidates = doc.querySelectorAll(CANDIDATE_SELECTOR);
      /** @type {SweepItem<Element>[]} */
      const items = [];
      for (const el of candidates) {
        const rect = el.getBoundingClientRect();
        if (!isEligible(rect, viewportHeight, { atScrollEnd }) || isConcealed(el, win)) continue;
        const inline = /** @type {ElementCSSInlineStyle} */ (/** @type {unknown} */ (el)).style;
        items.push({ el, rect, animating: isVisiblyAnimating(inline?.opacity) });
      }
      const plan = planSweep(items, firstSeen, { now: now(), viewportHeight, atScrollEnd, grace });
      firstSeen = plan.tracked;

      // Write phase.
      for (const el of plan.due) rescue(el, grace === 0 ? "pageshow" : "watchdog");
      dropStaleWillChange();

      if (plan.nextCheckIn !== null) schedule(plan.nextCheckIn + 16);
      else if (candidates.length > plan.due.length) schedule(IDLE_SWEEP_MS);
    };

    const requestSweep = () => {
      if (frame || disposed) return;
      frame = win.requestAnimationFrame(() => {
        frame = 0;
        if (!disposed) sweep();
      });
    };

    /** Run a sweep after `delay` ms unless one is already due sooner. @param {number} delay */
    function schedule(delay) {
      if (disposed) return;
      const dueAt = now() + delay;
      if (timer && timerDueAt <= dueAt) return;
      if (timer) win.clearTimeout(timer);
      timerDueAt = dueAt;
      timer = win.setTimeout(() => {
        timer = 0;
        timerDueAt = Infinity;
        requestSweep();
      }, Math.max(0, delay));
    }

    // Scroll / resize end: passive listeners, one timer per quiet period.
    const checkQuiet = () => {
      const idle = now() - lastEventAt;
      if (idle < QUIET_MS) {
        quietTimer = win.setTimeout(checkQuiet, QUIET_MS - idle);
        return;
      }
      quietTimer = 0;
      requestSweep();
    };
    const onScrollOrResize = () => {
      lastEventAt = now();
      if (!quietTimer) quietTimer = win.setTimeout(checkQuiet, QUIET_MS);
    };
    ctx.on(win, "scroll", onScrollOrResize, PASSIVE);
    ctx.on(win, "resize", onScrollOrResize, PASSIVE);
    ctx.on(win, "hashchange", requestSweep);

    // Hidden tab: the engine pauses its animations, so pause the grace clocks too.
    ctx.on(doc, "visibilitychange", () => {
      if (doc.hidden) {
        hiddenAt = now();
        return;
      }
      if (hiddenAt) firstSeen = shiftTimestamps(firstSeen, now() - hiddenAt);
      hiddenAt = 0;
      requestSweep();
    });

    // bfcache restore: no replays — finish whatever was running and show
    // everything already in view at once (below-the-fold reveals keep working).
    ctx.on(win, "pageshow", (event) => {
      if (!(/** @type {PageTransitionEvent} */ (event)).persisted) return;
      completeRunningAnimations();
      sweep({ grace: 0 });
    });

    // Printing: paper never shows half-finished entrances or unrevealed blocks.
    const revealForPrint = () => {
      completeRunningAnimations();
      for (const el of doc.querySelectorAll(CANDIDATE_SELECTOR)) revealElement(el);
    };
    ctx.on(win, "beforeprint", revealForPrint);
    const printQuery = win.matchMedia?.("print");
    if (printQuery) {
      ctx.on(printQuery, "change", (event) => {
        if (/** @type {MediaQueryListEvent} */ (event).matches) revealForPrint();
      });
    }

    // New pending elements (re-renders, tab panels, client-side member switches).
    ctx.observe(observeRoot, { subtree: true, attributes: true, attributeFilter: [ENTER_ATTR] }, () => schedule(MUTATION_SWEEP_MS));

    ctx.onCleanup(() => {
      if (timer) win.clearTimeout(timer);
      if (quietTimer) win.clearTimeout(quietTimer);
      if (frame) win.cancelAnimationFrame(frame);
      timer = 0;
      quietTimer = 0;
      frame = 0;
      firstSeen = new Map();
    });

    // First sweep right after boot: the other modules have marked their targets by then.
    schedule(0);
  }
});
