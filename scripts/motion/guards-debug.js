// @ts-check
/* ==========================================================================
   ATELIER IVE — Motion guards: debug-only performance instrumentation
   --------------------------------------------------------------------------
   Loaded lazily by guards.js (dynamic import) only when the page runs with
   `?motion-debug` or `localStorage.atelierMotionDebug = "1"`, so normal page
   views never download it. Everything it learns is reported with
   console.warn (the only console method the motion layer may use):

   - long tasks (PerformanceObserver "longtask") during the entrance window,
   - the peak number of concurrently running Anime.js animations,
   - cumulative layout shift (entries caused by recent input are ignored).

   A summary is printed when the entrance window closes and again when the
   page is hidden (guards.js forwards visibilitychange through its
   context-managed listener); `window.ATELIER_MOTION_DEBUG.snapshot()` returns
   the live numbers for devtools.
   ========================================================================== */

import { engine } from "./vendor/anime.esm.min.js";
import { DURATION, LIMITS } from "./tokens.js";

/** Length (ms) of the entrance window watched after boot. */
export const ENTRANCE_WINDOW_MS = LIMITS.maxEntranceMs + 2 * DURATION.hero;
/** Concurrent animation count worth a warning (one full stagger group). */
export const CONCURRENCY_WARN_AT = LIMITS.maxStaggerItems;

const TAG = "[ATELIER motion][debug]";

/**
 * @typedef {Object} EngineChild
 * @property {boolean} paused
 * @property {boolean} completed
 * @property {number} iterationCount
 * @property {EngineChild | null} _next
 */

/** Number of finite Anime.js animations/timelines running right now. */
export function countRunningAnimations() {
  let count = 0;
  let child = /** @type {{ _head?: EngineChild | null }} */ (/** @type {unknown} */ (engine))._head ?? null;
  for (; child; child = child._next) {
    if (!child.paused && !child.completed && child.iterationCount !== Infinity) count += 1;
  }
  return count;
}

/**
 * Sum layout-shift values the way CLS does (entries caused by input excluded).
 * @param {Iterable<{ value: number, hadRecentInput?: boolean }>} entries
 */
export function sumLayoutShift(entries) {
  let total = 0;
  for (const entry of entries) {
    if (!entry.hadRecentInput && Number.isFinite(entry.value)) total += entry.value;
  }
  return total;
}

/**
 * @typedef {Object} DebugHandle
 * @property {() => void} stop disconnect observers and cancel sampling
 * @property {(label: string) => void} report print the current numbers
 */

/**
 * Start the instrumentation. It registers no event listeners itself: guards.js
 * calls `report("page hidden")` from its own context-managed listener.
 * @param {{ win: Window, page: string, entranceWindow?: boolean }} env
 * @returns {DebugHandle}
 */
export function startDebugInstrumentation({ win, page, entranceWindow = true }) {
  /** @type {(() => void)[]} */
  const stops = [];
  /** @type {{ value: number, hadRecentInput?: boolean }[]} */
  const shifts = [];
  /** @type {{ start: number, duration: number }[]} */
  const longTasks = [];
  const startedAt = win.performance.now();
  let maxConcurrent = 0;
  let windowOpen = entranceWindow;

  const snapshot = () => ({
    page,
    cls: Number(sumLayoutShift(shifts).toFixed(4)),
    layoutShifts: shifts.filter((s) => !s.hadRecentInput).length,
    longTasks: longTasks.length,
    longTaskMs: Math.round(longTasks.reduce((sum, t) => sum + t.duration, 0)),
    maxConcurrentAnimations: maxConcurrent
  });

  /** @param {string} label */
  const report = (label) => {
    const s = snapshot();
    console.warn(`${TAG} ${label} on "${s.page}": CLS ${s.cls} (${s.layoutShifts} shifts), long tasks ${s.longTasks} (${s.longTaskMs} ms), peak concurrent animations ${s.maxConcurrentAnimations}`);
  };

  const PO = typeof PerformanceObserver === "function" ? PerformanceObserver : null;
  const supported = PO?.supportedEntryTypes ?? [];
  if (PO && supported.includes("layout-shift")) {
    const po = new PO((list) => {
      for (const entry of list.getEntries()) {
        const shift = /** @type {PerformanceEntry & { value: number, hadRecentInput?: boolean }} */ (entry);
        shifts.push({ value: shift.value, hadRecentInput: shift.hadRecentInput });
      }
    });
    po.observe({ type: "layout-shift", buffered: true });
    stops.push(() => po.disconnect());
  }
  if (PO && supported.includes("longtask") && entranceWindow) {
    const po = new PO((list) => {
      if (!windowOpen) return;
      for (const entry of list.getEntries()) {
        longTasks.push({ start: entry.startTime, duration: entry.duration });
        console.warn(`${TAG} long task ${Math.round(entry.duration)} ms at ${Math.round(entry.startTime)} ms`);
      }
    });
    po.observe({ type: "longtask", buffered: true });
    stops.push(() => po.disconnect());
  }

  // Sample the engine once per frame during the entrance window.
  let frame = 0;
  let warnedConcurrency = false;
  const sample = () => {
    const running = countRunningAnimations();
    maxConcurrent = Math.max(maxConcurrent, running);
    if (running > CONCURRENCY_WARN_AT && !warnedConcurrency) {
      warnedConcurrency = true;
      console.warn(`${TAG} ${running} animations running concurrently (> ${CONCURRENCY_WARN_AT})`);
    }
    if (win.performance.now() - startedAt < ENTRANCE_WINDOW_MS) {
      frame = win.requestAnimationFrame(sample);
      return;
    }
    frame = 0;
    windowOpen = false;
    report("entrance window");
  };
  if (entranceWindow) frame = win.requestAnimationFrame(sample);
  stops.push(() => { if (frame) win.cancelAnimationFrame(frame); });

  const debugApi = Object.freeze({ snapshot });
  /** @type {Window & { ATELIER_MOTION_DEBUG?: typeof debugApi }} */ (win).ATELIER_MOTION_DEBUG = debugApi;
  stops.push(() => { delete (/** @type {Window & { ATELIER_MOTION_DEBUG?: unknown }} */ (win)).ATELIER_MOTION_DEBUG; });

  return {
    stop() {
      for (let i = stops.length - 1; i >= 0; i -= 1) stops[i]();
      stops.length = 0;
    },
    report
  };
}
