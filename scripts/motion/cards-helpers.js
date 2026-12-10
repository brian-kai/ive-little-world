// @ts-check
/* ==========================================================================
   ATELIER IVE — Cards motion helpers (pure, DOM-free, Node-testable)
   --------------------------------------------------------------------------
   Selector lists, grid specs and the small pieces of arithmetic the cards
   module relies on: stagger budgets, grid columns, re-render diffs and
   viewport classification. Nothing here touches the DOM.
   ========================================================================== */

import { DISTANCE, LIMITS, SCALE, SCROLL, STAGGER } from "./tokens.js";

/**
 * @typedef {Object} GridSpec
 * @property {string} id
 * @property {"home" | "member" | "concerts"} page
 * @property {string} container selector of the grid/list container
 * @property {string} items selector list of the container's direct-child items
 * @property {string} [key] attribute identifying an item across re-renders (text fallback)
 * @property {boolean} [card] card-like items (entrance also scales in)
 * @property {boolean} [subtree] items persist and only their content changes
 * @property {string} [transient] placeholder children (skeletons) that are never animated
 */

/** Grids and lists whose CHILD items this module animates (containers belong to their sections). */
/** @type {GridSpec[]} */
const SPECS = [
  { id: "muses", page: "home", container: "#muses-grid", items: ".muse-card", key: "data-member-id", card: true },
  { id: "eras", page: "home", container: "#era-index", items: ".era-row", key: "data-era-id" },
  { id: "stage-metrics", page: "home", container: "#stage-gallery-metrics", items: ".stage-metric" },
  { id: "stages", page: "home", container: "#stage-gallery-grid", items: ".stage-card, .stage-gallery__empty", key: "data-stage-id", card: true },
  {
    id: "letters", page: "home", container: "#letters-wall-grid", items: ".letter-note[data-letter-id], .letters-wall__empty",
    key: "data-letter-id", card: true, transient: ".letter-note--skeleton"
  },
  { id: "member-style", page: "member", container: "#member-style-notes", items: ".member-style-item" },
  { id: "member-credits", page: "member", container: "#member-credits-list", items: ".member-credit-row" },
  { id: "member-stages", page: "member", container: "#member-stages-grid", items: ".member-stage-card", card: true },
  { id: "member-notes", page: "member", container: "#member-atelier-notes", items: ".atelier-note-item" },
  { id: "member-letters", page: "member", container: "#member-letters-list", items: ".member-letter-card", key: "data-letter-id", card: true },
  {
    id: "member-adjacent", page: "member", container: ".member-adjacent__grid", items: ".member-adjacent-card",
    key: "data-member-id", card: true, subtree: true
  },
  { id: "member-directory", page: "member", container: "#member-directory-strip", items: ".member-directory-pill", key: "data-member-id" },
  { id: "concerts", page: "concerts", container: "#concert-grid", items: ".concert-card", key: "data-concert-id", card: true }
];
export const GRID_SPECS = Object.freeze(SPECS.map((spec) => Object.freeze(spec)));

/** Never animated by this module (legacy CSS owns their transforms). */
export const NEVER_SELECTOR = ".oracle-card, .vinyl-disc";

/** Cards that lift on hover (fine pointer only). Full-width hairline rows are left alone. */
export const CARD_SELECTOR = [
  ".muse-card", ".stage-card", ".concert-card", ".letter-note[data-letter-id]",
  ".member-stage-card", ".member-letter-card", ".member-adjacent-card"
].join(", ");

/**
 * Buttons whose legacy CSS hover lift (`transform: translateY(-1px)`) the [cards]
 * CSS neutralizes on fine pointers; the feedback module springs that lift
 * instead. Same selectors as the `:hover { transform: none }` rule in
 * styles/motion.css (a unit test keeps both lists in step).
 */
export const HOVER_BUTTON_SELECTOR = [
  ".btn-primary", ".btn-outline", ".stage-vault-teaser__btn",
  "button#member-bias-btn", "a#member-write-letter-cta", "button#member-chord-btn",
  "button#member-next-quote-btn", "button#member-letter-submit"
].join(", ");

/** Buttons, tabs and chips with press feedback (fine pointer only; touch keeps the legacy :active rules). */
export const PRESS_SELECTOR = [
  ".btn-primary", ".btn-outline", ".btn-editorial-sm", ".btn-bgm-header", ".btn-salon",
  ".filter-tab", ".salon-tab", ".sanctuary-tab", ".stage-filter-tab", ".stage-saved-toggle",
  ".stage-card__open-btn", ".stage-card__save-btn", ".stage-vault-teaser__btn",
  ".concert-filter-btn", ".concert-card__play-btn", ".muse-card__profile-link",
  ".letters-refresh-btn", ".heart-btn", ".mobile-nav__muse-pill",
  ".member-switcher__pill", ".member-directory-pill", ".member-credit-link",
  ".member-letters__scope button", ".member-solo-actions a", ".member-solo-actions button",
  "#member-bias-btn", "#member-write-letter-cta", "#member-chord-btn", "#member-next-quote-btn", "#member-letter-submit"
].join(", ");

/** Tabs / filters / toggles that get a short spring pop when a click makes them active. */
export const TAB_SELECTOR = [
  ".filter-tab", ".salon-tab", ".sanctuary-tab", ".stage-filter-tab", ".stage-saved-toggle",
  ".concert-filter-btn", ".member-switcher__pill", ".member-letters__scope button"
].join(", ");

/** Attributes that identify a tab when the app re-renders it (e.g. the member switcher). */
export const TAB_KEY_ATTRS = Object.freeze([
  "data-filter", "data-era-filter", "data-sanctuary-tab", "data-stage-filter", "data-concert-filter", "data-member-id", "id"
]);

/**
 * Hover lift of the buttons in HOVER_BUTTON_SELECTOR, in px: parity with their
 * legacy CSS `:hover { transform: translateY(-1px) }` (styles/main.css,
 * styles/member-page.css), which the [cards] CSS hands over to the springs.
 */
export const BUTTON_LIFT_PX = 1;

/**
 * Which hover target an element gets: cards lift and grow, buttons only rise.
 * @typedef {"card" | "button"} FeedbackKind
 */

/** Feedback targets, derived from the motion tokens (button hover: legacy lift parity). */
export const FEEDBACK = Object.freeze({
  rest: Object.freeze({ y: 0, scale: 1 }),
  hover: Object.freeze({ y: -DISTANCE.xs, scale: SCALE.hover }),
  /** Buttons keep the legacy 1px hover lift, now sprung; no scale keeps their labels crisp. */
  buttonHover: Object.freeze({ y: -BUTTON_LIFT_PX, scale: 1 }),
  press: Object.freeze({ y: 0, scale: SCALE.press }),
  /** Tabs pop at half the badge pop amplitude: crisp, never cartoonish. */
  popPeak: 1 + (SCALE.pop - 1) / 2
});

/** Max tilt of the dragged DIVE pass, in degrees (half the smallest distance token). */
export const TILT_MAX_DEG = DISTANCE.xs / 2;

/**
 * Viewport ratio of an onScroll threshold such as SCROLL.enter ("88% top" → 0.88).
 * @param {unknown} threshold
 * @returns {number}
 */
export function parseEnterRatio(threshold) {
  const match = /^\s*(-?\d+(?:\.\d+)?)%/.exec(String(threshold ?? ""));
  if (!match) return 1;
  const ratio = Number(match[1]) / 100;
  return Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 1;
}

/** Ratio of the viewport height at which grid entrances start. */
export const ENTER_RATIO = parseEnterRatio(SCROLL.enter);

/**
 * `:scope > item` selector for a comma separated item list.
 * @param {string} items
 */
export function directChildSelector(items) {
  return items.split(",").map((part) => `:scope > ${part.trim()}`).join(", ");
}

/**
 * Number of columns of a grid, from the offsetTop of its items in DOM order.
 * @param {readonly number[]} tops
 * @param {number} [tolerance] px difference still considered the same row
 * @returns {number}
 */
export function gridColumns(tops, tolerance = 1) {
  if (!tops.length) return 0;
  const first = Number(tops[0]);
  let cols = 0;
  for (const top of tops) {
    if (!(Math.abs(Number(top) - first) <= tolerance)) break;
    cols += 1;
  }
  return Math.max(1, cols);
}

/**
 * Largest grid distance (in cells) between the first item and any of `count` items laid out in `cols` columns.
 * @param {number} count
 * @param {number} cols
 */
export function maxGridDistance(count, cols) {
  const n = Math.max(0, Math.floor(count));
  if (n <= 1) return 0;
  const c = Math.min(n, Math.max(1, Math.floor(cols) || 1));
  let max = 0;
  for (let i = 0; i < n; i += 1) {
    const x = i % c;
    const y = Math.floor(i / c);
    max = Math.max(max, Math.sqrt(x * x + y * y));
  }
  return max;
}

/**
 * @typedef {Object} StaggerPlan
 * @property {number} animated how many leading items animate (the rest settle instantly)
 * @property {number} cols
 * @property {number} rows
 * @property {number} step ms between neighbouring cells
 * @property {number} spread ms between the first and the last start (≤ maxTotal)
 */

/**
 * Stagger budget for one batch: capped item count and a step that keeps the
 * whole spread within STAGGER.maxTotal (grid-aware when cols > 1).
 * @param {number} count
 * @param {{ cols?: number, step?: number, maxTotal?: number, maxItems?: number, reduced?: boolean }} [options]
 * @returns {StaggerPlan | null} null when nothing should animate
 */
export function staggerPlan(count, { cols, step = STAGGER.base, maxTotal = STAGGER.maxTotal, maxItems = LIMITS.maxStaggerItems, reduced = false } = {}) {
  const n = Math.min(Math.max(0, Math.floor(Number(count)) || 0), Math.max(0, Math.floor(maxItems)));
  if (reduced || n < 1) return null;
  const c = Math.min(n, Math.max(1, Math.floor(Number(cols ?? n)) || n));
  const rows = Math.ceil(n / c);
  const distance = maxGridDistance(n, c);
  const base = Math.max(0, Number(step) || 0);
  const capped = distance > 0 ? Math.min(base, Math.max(0, maxTotal) / distance) : base;
  const stepMs = Math.floor(capped * 1000) / 1000;
  return { animated: n, cols: c, rows, step: stepMs, spread: stepMs * distance };
}

/**
 * Whether a batch of new items is small enough to animate.
 * @param {number} count
 * @param {number} [max]
 */
export function shouldAnimateBatch(count, max = LIMITS.maxStaggerItems) {
  return count > 0 && count <= max;
}

/**
 * Flags for each next key: true when it was not part of the previous render (multiset diff).
 * @param {readonly string[]} prev
 * @param {readonly string[]} next
 * @returns {boolean[]}
 */
export function newItemFlags(prev, next) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const key of prev) counts.set(key, (counts.get(key) ?? 0) + 1);
  return next.map((key) => {
    const left = counts.get(key) ?? 0;
    if (left > 0) {
      counts.set(key, left - 1);
      return false;
    }
    return true;
  });
}

/**
 * Keys of the next render that were not present in the previous one.
 * @param {readonly string[]} prev
 * @param {readonly string[]} next
 */
export function newItemIds(prev, next) {
  const flags = newItemFlags(prev, next);
  return next.filter((_, i) => flags[i]);
}

/** @typedef {"hidden" | "above" | "in" | "below"} ViewportPlace */

/**
 * Where a box sits relative to the viewport entrance line.
 * @param {{ top: number, bottom: number, hidden?: boolean } | null | undefined} box
 * @param {number} viewportHeight
 * @param {number} [ratio]
 * @returns {ViewportPlace}
 */
export function classifyBox(box, viewportHeight, ratio = ENTER_RATIO) {
  if (!box || box.hidden) return "hidden";
  if (box.bottom <= 0) return "above";
  if (box.top < viewportHeight * ratio) return "in";
  return "below";
}

/**
 * Whether a box intersects the viewport (re-render animations only run there).
 * @param {{ top: number, bottom: number, hidden?: boolean } | null | undefined} box
 * @param {number} viewportHeight
 */
export function intersectsViewport(box, viewportHeight) {
  return Boolean(box && !box.hidden && box.top < viewportHeight && box.bottom > 0);
}

/**
 * Normalized key text for items without a key attribute.
 * @param {string | null | undefined} text
 */
export function textKey(text) {
  return `text:${String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 160)}`;
}

/**
 * Current entrance state written inline by Anime.js (used to continue an
 * entrance on an element that replaced a still-entering one).
 * @param {string} opacity inline opacity
 * @param {string} transform inline transform
 * @param {{ opacity: number, y: number, scale: number }} fallback values when nothing is inlined yet
 */
export function readInlineMotion(opacity, transform, fallback) {
  const o = Number.parseFloat(opacity);
  const ty = /translateY\(\s*(-?\d*\.?\d+(?:e-?\d+)?)px\s*\)/.exec(transform || "");
  const sc = /scale\(\s*(-?\d*\.?\d+(?:e-?\d+)?)\s*\)/.exec(transform || "");
  const clamp01 = (/** @type {number} */ v) => Math.min(1, Math.max(0, v));
  return {
    opacity: Number.isFinite(o) ? clamp01(o) : fallback.opacity,
    y: ty ? Number(ty[1]) : fallback.y,
    scale: sc ? Number(sc[1]) : fallback.scale
  };
}

/**
 * Feedback target for a hover/press state: press wins, then the hover lift of
 * the element's kind (cards by default), else rest.
 * @param {{ hover?: boolean, press?: boolean, kind?: FeedbackKind }} state
 */
export function feedbackTarget({ hover = false, press = false, kind = "card" } = {}) {
  if (press) return FEEDBACK.press;
  if (hover) return kind === "button" ? FEEDBACK.buttonHover : FEEDBACK.hover;
  return FEEDBACK.rest;
}

/**
 * Tilt (deg) of the dragged pass for a horizontal movement of `deltaX` px per frame.
 * @param {number} deltaX
 */
export function tiltFor(deltaX) {
  const n = Number(deltaX) / DISTANCE.xs;
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(-1, n)) * TILT_MAX_DEG;
}
