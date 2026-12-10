// @ts-check
/* ==========================================================================
   ATELIER IVE — Motion module: hero
   Hero & entrance timelines — first-screen choreography for every page (owner: Hero & Timeline agent).
   --------------------------------------------------------------------------
   - One createTimeline per page view with overlapping beats (hero-plan.js):
     masthead → eyebrow hairline → h1 (≤ 150 ms) → copy → actions → index,
     while the LCP plate settles from a gentle zoom (never hidden), gold crop
     marks draw around the frame and the seal pops on a bouncy spring.
   - Setup runs after the page scripts have rendered (the core boots after the
     DOMContentLoaded renderers) and before `motion-ready`, so the timeline
     takes over the CSS first-paint pre-hide synchronously, without a flash.
   - Member pages re-render the hero on client-side switches: a short refresh
     (≤ DURATION.slow) replays on the new nodes, never stacking.
   - Reduced motion / failsafe / circuit breaker: nothing hidden, nothing
     played; ornaments stay fully drawn and static.
   ========================================================================== */

import { createDrawable, createTimeline, stagger } from "./vendor/anime.esm.min.js";
import { ENTER_ATTR, defineMotionModule, settle, toElements } from "./core.js";
import { DURATION, EASE, LIMITS } from "./tokens.js";
import {
  HERO_ATTR, HERO_ROOTS, ORNAMENT_ATTR, REFRESH_BUDGET_MS,
  animatedCount, beatMovesTransform, cropMarkPaths, heroPlan, isHeroPage,
  sealSpring, staggerStepFor, switchPlan
} from "./hero-plan.js";

/** @typedef {import("./hero-plan.js").Beat} Beat */
/** @typedef {import("./core.js").MotionContext} MotionContext */
/** @typedef {import("./vendor/anime.esm.min.js").Timeline} Timeline */
/** @typedef {import("./vendor/anime.esm.min.js").AnimationParams} AnimationParams */
/** @typedef {import("./vendor/anime.esm.min.js").EasingParam} EasingParam */

const SVG_NS = "http://www.w3.org/2000/svg";
/** Identity (rest) value of every property a beat may animate. */
/** @type {Readonly<Record<string, number>>} */
const IDENTITY = Object.freeze({ opacity: 1, x: 0, y: 0, scale: 1, scaleX: 1, rotate: 0 });
/** Inline properties Anime.js writes for transform beats. */
const TRANSFORM_INLINE = Object.freeze(["transform", "translate", "scale", "rotate", "will-change"]);
/** Attributes createDrawable() leaves on a path (removed once the stroke is fully drawn). */
const DRAW_ATTRS = Object.freeze(["pathLength", "stroke-dasharray", "stroke-dashoffset", "draw"]);
const PORTRAIT_FRAME = "#member-portrait-figure .member-portrait__frame";

/**
 * @param {Beat} b
 * @returns {EasingParam}
 */
function easeOf(b) {
  if (b.ease === "seal") return sealSpring(b.duration);
  if (b.ease === "inOut") return EASE.inOut;
  if (b.ease === "out") return EASE.out;
  return EASE.editorial;
}

/**
 * @param {Iterable<Element>} els
 * @param {readonly string[]} props
 */
function clearInline(els, props) {
  for (const el of els) {
    const style = /** @type {ElementCSSInlineStyle} */ (/** @type {unknown} */ (el)).style;
    if (style) for (const prop of props) style.removeProperty(prop);
  }
}

/**
 * Restore static, fully drawn strokes (drop the createDrawable state).
 * @param {Element[]} paths
 */
function stripDrawState(paths) {
  for (const path of paths) for (const attr of DRAW_ATTRS) path.removeAttribute(attr);
  clearInline(paths, ["stroke-linecap"]);
}

/**
 * Restore every hero ornament inside `scope` to its static, fully drawn state.
 * @param {ParentNode | null | undefined} scope
 */
function resetDrawing(scope) {
  if (scope) stripDrawState(Array.from(scope.querySelectorAll(`[${ORNAMENT_ATTR}] path`)));
}

/**
 * Final state of a beat's targets: entrance done, no inline motion style left.
 * Opacity-only beats (buttons/links) leave the element's transform alone.
 * @param {Beat} b
 * @param {Element[]} els
 */
function finishBeat(b, els) {
  if (!els.length) return;
  const movesTransform = beatMovesTransform(b);
  if (b.hide) settle(els, { clearInline: movesTransform });
  /** @type {string[]} */
  const props = [];
  if (b.from.opacity !== undefined) props.push("opacity");
  if (movesTransform) props.push(...TRANSFORM_INLINE);
  if (!(b.hide && movesTransform)) clearInline(els, props);
  if (b.draw) for (const svg of els) stripDrawState(Array.from(svg.querySelectorAll("path")));
}

/**
 * Add one beat to the timeline with explicit [from, to] values.
 * @param {Timeline} tl
 * @param {Beat} b
 * @param {Element[]} els
 * @param {number} budget
 */
function addBeat(tl, b, els, budget) {
  if (!els.length) return;
  if (b.draw) {
    tl.add(els, { opacity: [0, 1], duration: DURATION.fast, ease: EASE.out }, b.at);
    const paths = els.flatMap((svg) => Array.from(svg.querySelectorAll("path")));
    if (!paths.length) return;
    const step = staggerStepFor(b, paths.length, budget);
    // Created fully drawn ("0 1"), so a revert restores visible strokes.
    const drawables = createDrawable(paths, 0, 1);
    tl.add(drawables, { draw: ["0 0", "0 1"], duration: b.duration, ease: easeOf(b) }, step ? stagger(step, { start: b.at }) : b.at);
    return;
  }
  /** @type {AnimationParams} */
  const params = { duration: b.duration, ease: easeOf(b) };
  for (const [key, from] of Object.entries(b.from)) params[key] = [from, IDENTITY[key]];
  if (b.ease === "seal" && b.from.opacity !== undefined) {
    // The spring drives scale/rotate; opacity simply fades in.
    params.opacity = { from: b.from.opacity, to: IDENTITY.opacity, duration: DURATION.fast, ease: EASE.out };
  }
  const step = staggerStepFor(b, els.length, budget);
  tl.add(els, params, step ? stagger(step, { start: b.at }) : b.at);
}

/**
 * Build and play a plan as one timeline. Targets beyond LIMITS.maxStaggerItems
 * settle instantly; every target is settled when the timeline completes.
 * @param {MotionContext} ctx
 * @param {ReadonlyArray<Beat>} plan
 * @param {{ budget: number, onDone: () => void }} options
 * @returns {Timeline | null}
 */
function playPlan(ctx, plan, { budget, onDone }) {
  const groups = plan.map((b) => {
    const els = toElements(b.selector, ctx.doc);
    const n = animatedCount(els.length);
    return { b, animated: els.slice(0, n), rest: els.slice(n) };
  });
  for (const { b, animated, rest } of groups) {
    if (b.hide) ctx.markPending(animated);
    finishBeat(b, rest);
  }
  const finishAll = () => {
    for (const { b, animated } of groups) finishBeat(b, animated);
    onDone();
  };
  if (!groups.some((g) => g.animated.length)) {
    finishAll();
    return null;
  }
  const tl = ctx.transient(createTimeline({
    defaults: { ease: EASE.editorial, duration: DURATION.base },
    onComplete: finishAll
  }));
  for (const { b, animated } of groups) addBeat(tl, b, animated, budget);
  return tl;
}

/**
 * Settle whatever this module left pending (re-runs, interrupted entrances).
 * @param {MotionContext} ctx
 * @param {ReadonlyArray<Beat>} plan
 */
function settleRemaining(ctx, plan) {
  for (const b of plan) {
    if (!b.hide) continue;
    const pending = toElements(b.selector, ctx.doc).filter((el) => el.getAttribute(ENTER_ATTR) === "");
    finishBeat(b, pending);
  }
}

/**
 * Gold crop marks for a 1px-bordered frame (same markup as the static ornaments
 * in index.html / concerts.html). Decorative: aria-hidden, no text.
 * @param {Document} doc
 */
export function buildCropMarks(doc) {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "hero-ornament hero-ornament--crop");
  svg.setAttribute(ORNAMENT_ATTR, "crop");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const { x, y, d } of cropMarkPaths()) {
    const corner = doc.createElementNS(SVG_NS, "svg");
    corner.setAttribute("x", x);
    corner.setAttribute("y", y);
    corner.setAttribute("overflow", "visible");
    const path = doc.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    corner.appendChild(path);
    svg.appendChild(corner);
  }
  return svg;
}

export default defineMotionModule({
  name: "hero",
  pages: ["home", "member", "concerts"],
  setup(ctx) {
    const { doc, page } = ctx;
    if (!isHeroPage(page)) return;
    const root = doc.querySelector(HERO_ROOTS[page]);
    if (!root) return;

    /** @type {Timeline | null} */
    let entrance = null;
    /** @type {Timeline | null} */
    let refresh = null;
    /** @type {SVGSVGElement | null} */
    let portraitCrop = null;
    let memberId = doc.body?.dataset.memberId ?? "";

    /** Member portraits are re-rendered by member-page.js: (re)attach the crop marks. */
    const attachPortraitCrop = () => {
      if (page !== "member") return;
      const frame = doc.querySelector(PORTRAIT_FRAME);
      if (!frame) return;
      if (!portraitCrop) portraitCrop = buildCropMarks(doc);
      if (portraitCrop.parentNode !== frame) frame.appendChild(portraitCrop);
    };

    ctx.onCleanup(() => {
      root.removeAttribute(HERO_ATTR);
      resetDrawing(root);
      portraitCrop?.remove();
      portraitCrop = null;
    });

    attachPortraitCrop();
    if (ctx.entrances && ctx.firstRun) {
      // The core runs setup after the page scripts have rendered and before
      // `motion-ready` lifts the CSS first-paint pre-hide: the timeline takes
      // over exactly those nodes synchronously (marked pending, from-values
      // rendered on add) and keeps the LCP plate at its starting zoom.
      root.setAttribute(HERO_ATTR, "intro");
      entrance = playPlan(ctx, heroPlan(page), {
        budget: LIMITS.maxEntranceMs,
        onDone: () => {
          entrance = null;
          root.removeAttribute(HERO_ATTR);
        }
      });
    } else {
      // Re-run (media-query change) or entrances off: never re-hide, settle.
      settleRemaining(ctx, heroPlan(page));
    }

    if (page === "member" && doc.body) {
      ctx.observe(doc.body, { attributes: true, attributeFilter: ["data-member-id"] }, () => {
        attachPortraitCrop();
        const next = doc.body.dataset.memberId ?? "";
        if (next === memberId) return;
        memberId = next;
        if (!ctx.entrances) return;
        entrance?.complete();
        refresh?.revert();
        root.setAttribute(HERO_ATTR, "refresh");
        refresh = playPlan(ctx, switchPlan(), {
          budget: REFRESH_BUDGET_MS,
          onDone: () => {
            refresh = null;
            root.removeAttribute(HERO_ATTR);
          }
        });
      });
    }
  }
});
