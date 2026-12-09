// @ts-check
/* ==========================================================================
   ATELIER IVE — Motion Tokens
   --------------------------------------------------------------------------
   Single source of truth for every Anime.js animation on the site. Feature
   modules must take timing, easing, stagger, spring and distance values from
   here instead of hard-coding numbers, so the whole magazine keeps one rhythm:
   quick, editorial, never sluggish.

   Rules enforced by review and tests:
   - Animate GPU-friendly properties only: transform (x, y, scale, rotate),
     opacity, and SVG stroke-dashoffset (createDrawable `draw`).
   - Entrances fade + rise by at most DISTANCE.lg and finish within ~1.2s.
   - Total stagger spread for one group never exceeds STAGGER.maxTotal.
   ========================================================================== */

import { cubicBezier, spring } from "./vendor/anime.esm.min.js";

/** Durations in milliseconds. */
export const DURATION = Object.freeze({
  /** Press feedback, icon nudges. */
  instant: 120,
  /** Hover lifts, tab indicators, small toggles. */
  fast: 220,
  /** Default UI transition (cards, panels, list items). */
  base: 420,
  /** Section reveals, modal panels. */
  slow: 640,
  /** Hero headline / signature moments. */
  hero: 860,
  /** SVG hairline / badge drawing. */
  draw: 1100
});

/** Easings. `editorial` mirrors the CSS custom property --ease-editorial. */
export const EASE = Object.freeze({
  editorial: cubicBezier(0.22, 1, 0.36, 1),
  out: "outQuart",
  outSoft: "outCubic",
  inOut: "inOutQuart",
  exit: "inQuad",
  linear: "linear"
});

/** Stagger steps in milliseconds between siblings. */
export const STAGGER = Object.freeze({
  tight: 35,
  base: 60,
  loose: 90,
  /** Upper bound for the whole stagger spread of one group (first → last start). */
  maxTotal: 480
});

/** Translate distances in px for entrances / parallax. */
export const DISTANCE = Object.freeze({
  xs: 6,
  sm: 12,
  md: 24,
  lg: 40
});

/** Scale factors for micro-interactions. */
export const SCALE = Object.freeze({
  press: 0.97,
  hover: 1.02,
  pop: 1.12,
  enter: 0.96
});

/**
 * Spring presets using perceived duration (ms) + bounce (-1..1), SwiftUI style.
 * Use `springEase("snappy")` to get a ready Anime.js easing.
 */
export const SPRING = Object.freeze({
  /** Buttons / tabs: crisp, almost no overshoot. */
  snappy: Object.freeze({ duration: 320, bounce: 0.18 }),
  /** Card hover lift, panels settling. */
  gentle: Object.freeze({ duration: 520, bounce: 0.12 }),
  /** Hearts, stars, badges: playful pop. */
  bouncy: Object.freeze({ duration: 560, bounce: 0.45 }),
  /** Draggable release / snap-back. */
  release: Object.freeze({ duration: 680, bounce: 0.32 })
});

/** Parallax shift limits in px (kept restrained). */
export const PARALLAX = Object.freeze({
  maxShift: 36,
  mobileMaxShift: 14
});

/**
 * Viewport thresholds for Anime.js onScroll(). Syntax is "<container> <target>":
 * the observer enters when the container position meets the target position.
 */
export const SCROLL = Object.freeze({
  /** Reveal when the element's top edge reaches 88% of the viewport height. */
  enter: "88% top",
  /** Consider an element gone once its bottom edge passes the top of the viewport. */
  leave: "top bottom"
});

/** Hard caps that guard against sluggish choreography. */
export const LIMITS = Object.freeze({
  /** Longest any single entrance (duration + delay) may take. */
  maxEntranceMs: 1400,
  /** Max animated siblings in one staggered group before the rest appear instantly. */
  maxStaggerItems: 24
});

/** @typedef {keyof typeof SPRING} SpringPreset */

/** @type {Map<SpringPreset, import("./vendor/anime.esm.min.js").Spring>} */
const springCache = new Map();

/**
 * Anime.js spring easing for a named preset (instances are cached and reused).
 * @param {SpringPreset} preset
 */
export function springEase(preset) {
  let ease = springCache.get(preset);
  if (!ease) {
    const params = SPRING[preset];
    if (!params) throw new Error(`Unknown spring preset "${String(preset)}"`);
    ease = spring({ duration: params.duration, bounce: params.bounce });
    springCache.set(preset, ease);
  }
  return ease;
}

/**
 * Stagger step that keeps the whole group's spread within `maxTotal`.
 * @param {number} count number of siblings in the group
 * @param {number} [step] desired step between siblings
 * @param {number} [maxTotal] maximum spread between the first and last start
 * @returns {number}
 */
export function cappedStaggerStep(count, step = STAGGER.base, maxTotal = STAGGER.maxTotal) {
  const n = Math.floor(Number(count));
  const s = Math.max(0, Number(step) || 0);
  if (!Number.isFinite(n) || n <= 1) return s;
  return Math.min(s, Math.max(0, maxTotal) / (n - 1));
}

/**
 * Scale a duration down for reduced-motion contexts (0 = jump to the end state).
 * @param {number} ms
 * @param {boolean} reduced
 */
export function motionDuration(ms, reduced) {
  return reduced ? 0 : Math.max(0, ms);
}
