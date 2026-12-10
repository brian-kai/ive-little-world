// @ts-check
/* ==========================================================================
   ATELIER IVE — Motion helper: hero plan (pure, DOM-free)
   --------------------------------------------------------------------------
   Declarative first-screen choreography for every page, consumed by
   scripts/motion/hero.js and unit-tested in Node:

   - Beats sit on a CADENCE grid (STAGGER.base) and overlap, so the h1 starts
     at TITLE_AT and the whole sequence ends well inside LIMITS.maxEntranceMs.
   - Gold hairline ornaments (crop marks, index rule) draw in one gesture over
     DURATION.draw while the plate settles over the same span.
   - `hide` beats start hidden: CSS pre-hides their static nodes until
     `motion-ready` (styles/motion.css [hero]) and setup marks them pending.
   - The LCP images are never hidden — only their transform moves (`media`).
   - LCP text (LCP_TEXT) is never hidden or moved either: it is shown from
     first paint and the entrance plays around it, so the motion layer adds no
     LCP delay (hiding it until the module boots cost 0.25–0.6 s).
   - Interactive elements (buttons, links) only fade; their row container
     carries the rise, so hover/press transforms owned by the cards module
     never fight the entrance. The masthead (sticky UI) only fades.
   - The member facts grid fades in as one block (its hairline gaps are the
     grid's own background, which would show through translucent cells); the
     text inside the cells carries the stagger.
   - Stagger steps are capped per beat so a group can never overrun the budget.
   ========================================================================== */

import { spring } from "./vendor/anime.esm.min.js";
import { DISTANCE, DURATION, LIMITS, SCALE, SPRING, STAGGER, cappedStaggerStep } from "./tokens.js";

/** @typedef {"home" | "member" | "concerts"} HeroPage */
/** @typedef {"editorial" | "out" | "inOut" | "seal"} BeatEase */

/**
 * Start values of a beat; every property settles to its identity value
 * (opacity 1, x/y 0, scale/scaleX 1, rotate 0).
 * @typedef {Object} BeatFrom
 * @property {number} [opacity]
 * @property {number} [x]
 * @property {number} [y]
 * @property {number} [scale]
 * @property {number} [scaleX]
 * @property {number} [rotate]
 */

/**
 * @typedef {Object} Beat
 * @property {string} id
 * @property {string} selector absolute CSS selector
 * @property {number} at timeline position (ms)
 * @property {number} duration ms (for "seal": the spring's settling duration)
 * @property {BeatEase} ease
 * @property {BeatFrom} from
 * @property {number} [step] stagger step between siblings (capped per beat)
 * @property {boolean} [hide] starts hidden (CSS pre-hide + markPending)
 * @property {boolean} [draw] SVG ornament: fade the <svg> in, then draw its paths
 * @property {boolean} [media] LCP image: transform only, never hidden
 * @property {boolean} [rendered] (re)created by the page script on render → query after render
 * @property {boolean} [absent] not in the static HTML (exists only after render)
 */

/** Beat grid: every entrance beat starts on a multiple of this step. */
export const CADENCE = STAGGER.base;
/** The h1 starts here (≤ 150 ms after the sequence starts), unless it is LCP text. */
export const TITLE_AT = 2 * CADENCE;
/** LCP plates settle from a gentle zoom: the mirror image of SCALE.enter (1.04). */
export const PLATE_ZOOM = 2 - SCALE.enter;
/** Seal pop: grows through twice the pop amplitude (0.76 → 1, spring overshoot ≈ 1.03). */
export const SEAL_SCALE_FROM = 1 - 2 * (SCALE.pop - 1);
/** Seal pop: quarter-dial turn (degrees) unwound by the spring. */
export const SEAL_TURN_DEG = DISTANCE.md;
/** Settling time of the entrance seal spring (bouncy preset compressed to fit the budget). */
export const SEAL_SETTLE_MS = DURATION.hero;
/** Budget of the member-switch refresh transition. */
export const REFRESH_BUDGET_MS = DURATION.slow;
/** Settling time of the refresh seal spring. */
export const REFRESH_SEAL_SETTLE_MS = REFRESH_BUDGET_MS - CADENCE;
/** Spring settling may exceed its stretch target by one solver tolerance (20 ms). */
export const SPRING_TOLERANCE_MS = 20;

/** Attribute on the hero root while a hero timeline drives it ("intro" | "refresh"). */
export const HERO_ATTR = "data-motion-hero";
/** Attribute marking decorative hero SVG ornaments ("crop" | "seal" | "rule"). */
export const ORNAMENT_ATTR = "data-motion-hero-ornament";

/** Hero root per page (the element that receives HERO_ATTR). */
export const HERO_ROOTS = Object.freeze({
  home: "#cover",
  member: "#member-hero",
  concerts: ".concert-vault__hero"
});

/** Crop-mark geometry (CSS px, outside the frame's border box). */
export const CROP_MARK = Object.freeze({ gap: 4, reach: 16 });

const HOME = HERO_ROOTS.home;
const MEMBER = HERO_ROOTS.member;
const CONCERTS = HERO_ROOTS.concerts;
const PORTRAIT = "#member-portrait-figure";

/**
 * Largest Contentful Paint text per page: the block measured as the LCP
 * element on at least one viewport (home: the lead paragraph at 375 px,
 * member: the hero quote at 375 px, concerts: the h1 at 1440 and 375 px; the
 * other LCP elements are the plates, see `media`). Entrances never hide or
 * move these nodes — no beat targets them and CSS never pre-hides them —
 * because LCP only counts a node once it paints with non-zero opacity.
 */
export const LCP_TEXT = Object.freeze({
  home: Object.freeze([`${HOME} .hero__lead`]),
  member: Object.freeze(["#member-hero-quote"]),
  concerts: Object.freeze([`${CONCERTS} [data-concert-intro-title]`])
});

/** @param {Beat} spec @returns {Readonly<Beat>} */
const defineBeat = (spec) => Object.freeze({ ...spec, from: Object.freeze({ ...spec.from }) });

/** @type {Readonly<Record<HeroPage, ReadonlyArray<Readonly<Beat>>>>} */
const PLANS = Object.freeze({
  home: Object.freeze([
    defineBeat({ id: "masthead", selector: "#masthead .masthead__inner > *", at: 0, duration: DURATION.base, ease: "editorial", from: { opacity: 0 }, step: STAGGER.tight, hide: true }),
    defineBeat({ id: "eyebrowLine", selector: `${HOME} .hero__eyebrow-line`, at: 0, duration: DURATION.slow, ease: "editorial", from: { opacity: 0, scaleX: 0 }, hide: true }),
    defineBeat({ id: "image", selector: `${HOME} .hero__img-wrap img`, at: 0, duration: DURATION.draw, ease: "editorial", from: { scale: PLATE_ZOOM }, media: true }),
    defineBeat({ id: "kicker", selector: `${HOME} .hero__eyebrow .kicker`, at: CADENCE, duration: DURATION.base, ease: "editorial", from: { opacity: 0, y: DISTANCE.sm }, hide: true }),
    defineBeat({ id: "title", selector: `${HOME} .hero__title`, at: TITLE_AT, duration: DURATION.hero, ease: "editorial", from: { opacity: 0, y: DISTANCE.md }, hide: true }),
    defineBeat({ id: "crop", selector: `${HOME} [${ORNAMENT_ATTR}="crop"]`, at: 3 * CADENCE, duration: DURATION.draw, ease: "inOut", from: { opacity: 0 }, hide: true, draw: true }),
    defineBeat({ id: "titleAccent", selector: `${HOME} .hero__title-accent`, at: 5 * CADENCE, duration: DURATION.slow, ease: "editorial", from: { opacity: 0, y: DISTANCE.sm }, hide: true }),
    defineBeat({ id: "subtitle", selector: `${HOME} .hero__subtitle`, at: 6 * CADENCE, duration: DURATION.slow, ease: "editorial", from: { opacity: 0, y: DISTANCE.sm }, hide: true }),
    defineBeat({ id: "seal", selector: `${HOME} [${ORNAMENT_ATTR}="seal"]`, at: 7 * CADENCE, duration: SEAL_SETTLE_MS, ease: "seal", from: { opacity: 0, scale: SEAL_SCALE_FROM, rotate: -SEAL_TURN_DEG }, hide: true }),
    defineBeat({ id: "ctaRow", selector: `${HOME} .hero__cta`, at: 8 * CADENCE, duration: DURATION.slow, ease: "editorial", from: { y: DISTANCE.sm } }),
    defineBeat({ id: "cta", selector: `${HOME} .hero__cta > *`, at: 8 * CADENCE, duration: DURATION.base, ease: "editorial", from: { opacity: 0 }, step: STAGGER.base, hide: true }),
    defineBeat({ id: "plateMeta", selector: `${HOME} .hero__plate-meta`, at: 9 * CADENCE, duration: DURATION.base, ease: "editorial", from: { opacity: 0, y: DISTANCE.xs }, hide: true }),
    defineBeat({ id: "tocRow", selector: `${HOME} .hero__toc`, at: 10 * CADENCE, duration: DURATION.slow, ease: "editorial", from: { y: DISTANCE.xs } }),
    defineBeat({ id: "toc", selector: `${HOME} .hero__toc-item`, at: 10 * CADENCE, duration: DURATION.base, ease: "editorial", from: { opacity: 0 }, step: STAGGER.tight, hide: true }),
    defineBeat({ id: "tocRule", selector: `${HOME} [${ORNAMENT_ATTR}="rule"]`, at: 3 * CADENCE, duration: DURATION.draw, ease: "inOut", from: { opacity: 0 }, hide: true, draw: true })
  ]),
  member: Object.freeze([
    defineBeat({ id: "masthead", selector: "#member-masthead .member-masthead__inner > *", at: 0, duration: DURATION.base, ease: "editorial", from: { opacity: 0 }, step: STAGGER.tight, hide: true }),
    defineBeat({ id: "image", selector: `${PORTRAIT} .member-portrait__img`, at: 0, duration: DURATION.draw, ease: "editorial", from: { scale: PLATE_ZOOM }, media: true, rendered: true }),
    defineBeat({ id: "eyebrow", selector: "#member-eyebrow", at: CADENCE, duration: DURATION.base, ease: "editorial", from: { opacity: 0, y: DISTANCE.sm }, hide: true }),
    defineBeat({ id: "title", selector: "#member-name-en", at: TITLE_AT, duration: DURATION.hero, ease: "editorial", from: { opacity: 0, y: DISTANCE.md }, hide: true }),
    defineBeat({ id: "crop", selector: `${PORTRAIT} [${ORNAMENT_ATTR}="crop"]`, at: 3 * CADENCE, duration: DURATION.draw, ease: "inOut", from: { opacity: 0 }, hide: true, draw: true, rendered: true, absent: true }),
    defineBeat({ id: "native", selector: "#member-name-native", at: 5 * CADENCE, duration: DURATION.slow, ease: "editorial", from: { opacity: 0, y: DISTANCE.sm }, hide: true }),
    defineBeat({ id: "french", selector: "#member-french-title", at: 6 * CADENCE, duration: DURATION.slow, ease: "editorial", from: { opacity: 0, y: DISTANCE.sm }, hide: true }),
    defineBeat({ id: "seal", selector: "#member-portrait-seal", at: 7 * CADENCE, duration: SEAL_SETTLE_MS, ease: "seal", from: { opacity: 0, scale: SEAL_SCALE_FROM, rotate: -SEAL_TURN_DEG }, hide: true, rendered: true }),
    defineBeat({ id: "factsGrid", selector: "#member-facts-grid", at: 8 * CADENCE, duration: DURATION.base, ease: "editorial", from: { opacity: 0 }, hide: true }),
    defineBeat({ id: "facts", selector: "#member-facts-grid .member-fact > *", at: 8 * CADENCE, duration: DURATION.base, ease: "editorial", from: { opacity: 0, y: DISTANCE.xs }, step: STAGGER.tight, hide: true, rendered: true, absent: true }),
    defineBeat({ id: "actionsRow", selector: `${MEMBER} .member-hero__actions`, at: 9 * CADENCE, duration: DURATION.slow, ease: "editorial", from: { y: DISTANCE.sm } }),
    defineBeat({ id: "actions", selector: `${MEMBER} .member-hero__actions > *`, at: 9 * CADENCE, duration: DURATION.base, ease: "editorial", from: { opacity: 0 }, step: STAGGER.base, hide: true }),
    defineBeat({ id: "credit", selector: "#member-portrait-credit", at: 9 * CADENCE, duration: DURATION.base, ease: "editorial", from: { opacity: 0, y: DISTANCE.xs }, hide: true, rendered: true })
  ]),
  concerts: Object.freeze([
    defineBeat({ id: "masthead", selector: "#masthead .masthead__inner > *", at: 0, duration: DURATION.base, ease: "editorial", from: { opacity: 0 }, step: STAGGER.tight, hide: true }),
    defineBeat({ id: "eyebrowLine", selector: `${CONCERTS} .hero__eyebrow-line`, at: 0, duration: DURATION.slow, ease: "editorial", from: { opacity: 0, scaleX: 0 }, hide: true }),
    defineBeat({ id: "eyebrow", selector: `${CONCERTS} [data-concert-intro-eyebrow]`, at: CADENCE, duration: DURATION.base, ease: "editorial", from: { opacity: 0, y: DISTANCE.sm }, hide: true }),
    defineBeat({ id: "ledger", selector: `${CONCERTS} .concert-vault__ledger`, at: 3 * CADENCE, duration: DURATION.slow, ease: "editorial", from: { opacity: 0, y: DISTANCE.md }, hide: true }),
    defineBeat({ id: "lede", selector: `${CONCERTS} [data-concert-intro-lede]`, at: 6 * CADENCE, duration: DURATION.slow, ease: "editorial", from: { opacity: 0, y: DISTANCE.sm }, hide: true }),
    defineBeat({ id: "crop", selector: `${CONCERTS} [${ORNAMENT_ATTR}="crop"]`, at: 3 * CADENCE, duration: DURATION.draw, ease: "inOut", from: { opacity: 0 }, hide: true, draw: true }),
    defineBeat({ id: "actionsRow", selector: `${CONCERTS} .concert-vault__hero-actions`, at: 8 * CADENCE, duration: DURATION.slow, ease: "editorial", from: { y: DISTANCE.sm } }),
    defineBeat({ id: "actions", selector: `${CONCERTS} .concert-vault__hero-actions > *`, at: 8 * CADENCE, duration: DURATION.base, ease: "editorial", from: { opacity: 0 }, step: STAGGER.base, hide: true }),
    defineBeat({ id: "ledgerRows", selector: `${CONCERTS} .concert-vault__ledger-meta > div`, at: 8 * CADENCE, duration: DURATION.base, ease: "editorial", from: { opacity: 0, y: DISTANCE.xs }, step: STAGGER.base, hide: true })
  ])
});

/**
 * Member-switch refresh (client-side navigation re-renders the hero): a short
 * page-turn that never hides content beyond its first frames.
 * @type {ReadonlyArray<Readonly<Beat>>}
 */
const SWITCH_PLAN = Object.freeze([
  defineBeat({ id: "text", selector: "#member-eyebrow, #member-name-en, #member-name-native, #member-french-title, #member-hero-quote", at: 0, duration: DURATION.base, ease: "editorial", from: { opacity: 0, y: DISTANCE.xs }, step: STAGGER.tight }),
  defineBeat({ id: "image", selector: `${PORTRAIT} .member-portrait__img`, at: 0, duration: REFRESH_BUDGET_MS, ease: "editorial", from: { scale: PLATE_ZOOM }, media: true, rendered: true }),
  defineBeat({ id: "facts", selector: "#member-facts-grid .member-fact > *", at: CADENCE, duration: DURATION.base, ease: "editorial", from: { opacity: 0, y: DISTANCE.xs }, step: STAGGER.tight, rendered: true }),
  defineBeat({ id: "seal", selector: "#member-portrait-seal", at: CADENCE, duration: REFRESH_SEAL_SETTLE_MS, ease: "seal", from: { opacity: 0, scale: SEAL_SCALE_FROM, rotate: -SEAL_TURN_DEG }, rendered: true }),
  defineBeat({ id: "credit", selector: "#member-portrait-credit", at: 2 * CADENCE, duration: DURATION.base, ease: "editorial", from: { opacity: 0 }, rendered: true })
]);

/** @param {unknown} page @returns {page is HeroPage} */
export const isHeroPage = (page) => page === "home" || page === "member" || page === "concerts";

/**
 * Entrance plan of a page. Empty when entrances may not run (reduced motion,
 * failsafe, circuit breaker) or for unknown pages.
 * @param {unknown} page
 * @param {{ entrances?: boolean }} [options]
 * @returns {ReadonlyArray<Readonly<Beat>>}
 */
export function heroPlan(page, { entrances = true } = {}) {
  if (!entrances || !isHeroPage(page)) return [];
  return PLANS[page];
}

/**
 * Member-switch refresh plan (empty when entrances may not run).
 * @param {{ entrances?: boolean }} [options]
 * @returns {ReadonlyArray<Readonly<Beat>>}
 */
export function switchPlan({ entrances = true } = {}) {
  return entrances ? SWITCH_PLAN : [];
}

/**
 * Selectors CSS pre-hides at first paint (static markup only). Must match the
 * `html.motion-ok:not(.motion-ready)` rule in styles/motion.css [hero].
 * @param {unknown} [page] one page, or every page when omitted
 * @returns {string[]}
 */
export function preHideSelectors(page) {
  const pages = page === undefined ? /** @type {HeroPage[]} */ (Object.keys(PLANS)) : isHeroPage(page) ? [page] : [];
  const out = new Set();
  for (const p of pages) for (const b of PLANS[p]) if (b.hide && !b.absent) out.add(b.selector);
  return [...out];
}

/** Transform properties a beat may animate (everything but opacity). */
export const TRANSFORM_KEYS = Object.freeze(["x", "y", "scale", "scaleX", "rotate"]);

/**
 * Whether the beat animates transforms (its targets' transform is owned by the
 * hero while it runs) or only opacity.
 * @param {Pick<Beat, "from">} b
 */
export const beatMovesTransform = (b) => Object.keys(b.from).some((key) => TRANSFORM_KEYS.includes(key));

/**
 * Number of siblings of a beat that get animated (the rest settle instantly).
 * @param {number} count
 */
export const animatedCount = (count) => Math.max(0, Math.min(Math.floor(Number(count) || 0), LIMITS.maxStaggerItems));

/**
 * Stagger step for `count` siblings, capped so the beat ends within `budget`
 * and its spread stays within STAGGER.maxTotal.
 * @param {Pick<Beat, "at" | "duration" | "step">} b
 * @param {number} count
 * @param {number} [budget]
 */
export function staggerStepFor(b, count, budget = LIMITS.maxEntranceMs) {
  const n = animatedCount(count);
  if (!b.step || n <= 1) return 0;
  const room = Math.max(0, budget - b.at - b.duration);
  return cappedStaggerStep(n, b.step, Math.min(STAGGER.maxTotal, room));
}

/**
 * When a beat ends for `count` siblings.
 * @param {Pick<Beat, "at" | "duration" | "step">} b
 * @param {number} count
 * @param {number} [budget]
 */
export function beatEnd(b, count, budget = LIMITS.maxEntranceMs) {
  const n = animatedCount(count);
  if (!n) return 0;
  return b.at + (n - 1) * staggerStepFor(b, n, budget) + b.duration;
}

/**
 * End of a whole plan. `counts` maps beat ids to sibling counts (default 1;
 * for `draw` beats: the number of drawn paths).
 * @param {ReadonlyArray<Pick<Beat, "id" | "at" | "duration" | "step">>} plan
 * @param {Record<string, number>} [counts]
 * @param {number} [budget]
 */
export function planEnd(plan, counts = {}, budget = LIMITS.maxEntranceMs) {
  let end = 0;
  for (const b of plan) end = Math.max(end, beatEnd(b, counts[b.id] ?? 1, budget));
  return end;
}

/** @type {Map<number, import("./vendor/anime.esm.min.js").Spring>} */
const sealSprings = new Map();

/**
 * Bouncy-preset spring compressed to settle within `settleMs` (cached). The
 * shared springEase("bouncy") instance is never mutated.
 * @param {number} settleMs
 */
export function sealSpring(settleMs) {
  let ease = sealSprings.get(settleMs);
  if (!ease) {
    ease = spring({ duration: SPRING.bouncy.duration, bounce: SPRING.bouncy.bounce }).stretch(settleMs);
    sealSprings.set(settleMs, ease);
  }
  return ease;
}

/**
 * Crop marks (print trim marks) for the four corners of a 1px-bordered frame.
 * Each corner is a nested <svg> positioned at x/y ("0" or "100%") whose path
 * draws two hairlines outward from the corner, aligned with the border.
 * @param {{ gap?: number, reach?: number }} [geometry]
 * @returns {{ corner: "tl" | "tr" | "br" | "bl", x: string, y: string, d: string }[]}
 */
export function cropMarkPaths({ gap = CROP_MARK.gap, reach = CROP_MARK.reach } = {}) {
  /** @type {{ corner: "tl" | "tr" | "br" | "bl", sx: number, sy: number }[]} */
  const corners = [
    { corner: "tl", sx: -1, sy: -1 },
    { corner: "tr", sx: 1, sy: -1 },
    { corner: "br", sx: 1, sy: 1 },
    { corner: "bl", sx: -1, sy: 1 }
  ];
  return corners.map(({ corner, sx, sy }) => {
    const edgeY = -sy * 0.5;
    const edgeX = -sx * 0.5;
    const d = `M${sx * gap} ${edgeY}H${sx * reach}M${edgeX} ${sy * gap}V${sy * reach}`;
    return { corner, x: sx < 0 ? "0" : "100%", y: sy < 0 ? "0" : "100%", d };
  });
}
