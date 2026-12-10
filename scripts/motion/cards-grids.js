// @ts-check
/* ==========================================================================
   ATELIER IVE — Cards motion: staggered entrances of grid & list items
   --------------------------------------------------------------------------
   Only the CHILD items of grids/lists are animated (containers, sections and
   `.reveal` wrappers belong to the scroll module).

   Per grid:
   - first population (static markup at setup, or the app's first render seen
     by a MutationObserver before the first paint):
       below the fold → items pending until the grid crosses SCROLL.enter
       (Anime.js onScroll + a passive scroll safety net), in view → staggered
       entrance now, above / hidden → left visible.
   - re-renders (filters, sorting, member switches, uploads, load more): only
     items whose key was not in the previous render animate, quickly, and only
     while the grid intersects the viewport; nothing else is ever re-hidden.
   - an item that replaces a still-entering twin (async refresh) continues
     from the twin's current state instead of popping in.
   ========================================================================== */

import { animate, cleanInlineStyles, onScroll, stagger } from "./vendor/anime.esm.min.js";
import { ENTER_ATTR, ENTER_DONE } from "./core.js";
import { DISTANCE, DURATION, EASE, SCALE, SCROLL, STAGGER } from "./tokens.js";
import {
  GRID_SPECS, classifyBox, directChildSelector, gridColumns, intersectsViewport,
  newItemFlags, readInlineMotion, shouldAnimateBatch, staggerPlan, textKey
} from "./cards-helpers.js";

/** @typedef {import("./core.js").MotionContext} MotionContext */
/** @typedef {import("./cards-helpers.js").GridSpec} GridSpec */
/** @typedef {import("./vendor/anime.esm.min.js").AnimationParams} AnimationParams */
/** @typedef {import("./vendor/anime.esm.min.js").JSAnimation} JSAnimation */
/** @typedef {{ next: (fn: () => void) => void }} FrameQueue */
/** @typedef {{ opacity: number, y: number, scale: number }} InlineMotion */

/**
 * @typedef {Object} FeedbackBridge
 * @property {(els: readonly Element[]) => void} drop release hover/press springs before an entrance
 * @property {(prevItems: readonly Element[], prevKeys: readonly string[], items: readonly Element[], keys: readonly string[]) => void} adopt keep a hovered card lifted across a same-key re-render
 */

/**
 * @typedef {Object} Grid
 * @property {Readonly<GridSpec>} spec
 * @property {HTMLElement} container
 * @property {string} childSelector
 * @property {"empty" | "armed" | "live"} phase
 * @property {Element[]} items items of the last committed render
 * @property {string[]} keys keys of the last committed render
 */

/** First appearance: base rhythm, full rise. */
const FIRST = Object.freeze({ step: STAGGER.base, y: DISTANCE.md, duration: DURATION.base });
/** Re-render of a grid already on screen: tighter and subtler. */
const AGAIN = Object.freeze({ step: STAGGER.tight, y: DISTANCE.sm, duration: DURATION.base });

/** @param {Element} el */
const isPending = (el) => el.getAttribute(ENTER_ATTR) === "";

/**
 * @param {MotionContext} ctx
 * @param {FeedbackBridge | null} feedback
 * @param {FrameQueue} frames
 * @returns {Grid[]}
 */
export function setupGrids(ctx, feedback, frames) {
  const { doc, win } = ctx;
  /** @type {Grid[]} */
  const grids = [];

  /** @param {Element} el */
  const boxOf = (el) => {
    if (!el.getClientRects().length) return { top: 0, bottom: 0, hidden: true };
    const rect = el.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom, hidden: false };
  };
  /** @param {Grid} grid */
  const place = (grid) => classifyBox(boxOf(grid.container), win.innerHeight);
  /** @param {Grid} grid @param {Element} el */
  const keyOf = (grid, el) => {
    const value = grid.spec.key ? el.getAttribute(grid.spec.key) : null;
    return value ? `key:${value}` : textKey(el.textContent);
  };
  /** @param {Grid} grid */
  const readItems = (grid) => Array.from(grid.container.querySelectorAll(grid.childSelector));
  /** @param {Grid} grid */
  const hasTransient = (grid) => Boolean(grid.spec.transient && grid.container.querySelector(grid.spec.transient));
  /** @param {readonly Element[]} els items whose bottom edge is still below the top of the viewport */
  const notAbove = (els) => {
    const bottoms = els.map((el) => el.getBoundingClientRect().bottom);
    const above = els.filter((_, i) => bottoms[i] <= 0);
    ctx.settle(above);
    return els.filter((_, i) => bottoms[i] > 0);
  };

  /**
   * Fade + rise a batch with a capped, grid-aware stagger (ends in settle()).
   * @param {Grid} grid
   * @param {Element[]} els
   * @param {{ step: number, y: number, duration: number }} rhythm
   */
  function play(grid, els, rhythm) {
    if (!els.length) return;
    feedback?.drop(els);
    for (const el of els) if (el.getAttribute(ENTER_ATTR) === ENTER_DONE) el.removeAttribute(ENTER_ATTR);
    ctx.markPending(els);
    const tops = els.map((el) => (el instanceof HTMLElement ? el.offsetTop : 0));
    const plan = staggerPlan(els.length, { cols: gridColumns(tops), step: rhythm.step, reduced: ctx.reduced });
    if (!plan) {
      ctx.settle(els);
      return;
    }
    ctx.settle(els.slice(plan.animated));
    const delay = plan.rows > 1
      ? stagger(plan.step, { grid: [plan.cols, plan.rows], from: "first" })
      : stagger(plan.step);
    /** @type {JSAnimation | null} */
    let entrance = null;
    entrance = ctx.enter(els.slice(0, plan.animated), {
      y: rhythm.y,
      scale: grid.spec.card ? SCALE.enter : undefined,
      duration: rhythm.duration,
      ease: EASE.editorial,
      delay,
      // settle() drops the inline styles; also drop the transform values Anime.js
      // cached on the items so later hover springs start from a clean slate.
      onComplete: () => {
        if (entrance) cleanInlineStyles(entrance);
      }
    });
  }

  /**
   * Continue an entrance on an element that replaced a still-entering twin.
   * @param {Grid} grid
   * @param {Element} el
   * @param {InlineMotion} from
   */
  function carryOn(grid, el, from) {
    ctx.markPending(el);
    /** @type {JSAnimation | null} */
    let anim = null;
    /** @type {AnimationParams} */
    const params = {
      opacity: [from.opacity, 1],
      y: [from.y, 0],
      duration: DURATION.base,
      ease: EASE.editorial,
      onComplete: () => {
        ctx.settle(el);
        if (anim) cleanInlineStyles(anim);
      }
    };
    if (grid.spec.card) params.scale = [from.scale, 1];
    anim = ctx.transient(animate(el, params));
  }

  /** @param {Grid} grid */
  function firstAppearance(grid) {
    const where = place(grid);
    if (where === "below") {
      ctx.markPending(grid.items);
      grid.phase = "armed";
      return;
    }
    grid.phase = "live";
    if (where === "in") play(grid, notAbove(grid.items), FIRST);
  }

  /** @param {Grid} grid */
  function reveal(grid) {
    if (grid.phase !== "armed") return;
    grid.phase = "live";
    const pending = grid.items.filter((el) => el.isConnected && isPending(el));
    if (!pending.length) return;
    if (place(grid) === "hidden") ctx.settle(pending);
    else play(grid, notAbove(pending), FIRST);
  }

  /** Safety net: armed grids that were skipped past, hidden or scrolled into view. */
  function check() {
    const armed = grids.filter((grid) => grid.phase === "armed");
    const places = armed.map(place);
    armed.forEach((grid, i) => {
      if (places[i] === "in") reveal(grid);
      else if (places[i] !== "below") {
        grid.phase = "live";
        ctx.settle(grid.items.filter(isPending));
      }
    });
  }

  let checkQueued = false;
  const scheduleCheck = () => {
    if (checkQueued || !grids.some((grid) => grid.phase === "armed")) return;
    checkQueued = true;
    frames.next(() => {
      checkQueued = false;
      check();
    });
  };

  /**
   * @param {Grid} grid
   * @param {readonly Element[]} prevItems
   * @param {readonly string[]} prevKeys
   * @param {readonly Element[]} items
   * @param {readonly string[]} keys
   * @param {readonly boolean[]} flags
   */
  function twinsOf(grid, prevItems, prevKeys, items, keys, flags) {
    /** @type {Map<string, InlineMotion>} */
    const entering = new Map();
    const start = { opacity: 0, y: DISTANCE.md, scale: grid.spec.card ? SCALE.enter : 1 };
    prevItems.forEach((old, i) => {
      if (old.isConnected || !isPending(old) || !(old instanceof HTMLElement)) return;
      entering.set(prevKeys[i], readInlineMotion(old.style.opacity, old.style.transform, start));
    });
    /** @type {Map<Element, InlineMotion>} */
    const twins = new Map();
    if (!entering.size) return twins;
    items.forEach((el, i) => {
      const from = entering.get(keys[i]);
      if (from && !flags[i] && el.getAttribute(ENTER_ATTR) === null) twins.set(el, from);
    });
    return twins;
  }

  /**
   * @param {Grid} grid
   * @param {readonly Element[]} prevItems
   * @param {readonly string[]} prevKeys
   */
  function applyRender(grid, prevItems, prevKeys) {
    const { items, keys } = grid;
    if (!ctx.entrances) {
      if (items.length) grid.phase = "live";
      return;
    }
    if (grid.phase === "empty") {
      if (items.length) firstAppearance(grid);
      return;
    }
    if (grid.phase === "armed") {
      ctx.markPending(items);
      scheduleCheck();
      return;
    }
    const flags = newItemFlags(prevKeys, keys);
    const twins = twinsOf(grid, prevItems, prevKeys, items, keys, flags);
    const fresh = items.filter((_, i) => flags[i]);
    if (!fresh.length && !twins.size) return;
    if (!intersectsViewport(boxOf(grid.container), win.innerHeight)) return;
    for (const [el, from] of twins) carryOn(grid, el, from);
    if (shouldAnimateBatch(fresh.length)) play(grid, notAbove(fresh), AGAIN);
  }

  /** @param {Grid} grid */
  function onRender(grid) {
    if (hasTransient(grid)) return;
    const prevItems = grid.items;
    const prevKeys = grid.keys;
    grid.items = readItems(grid);
    grid.keys = grid.items.map((el) => keyOf(grid, el));
    applyRender(grid, prevItems, prevKeys);
    feedback?.adopt(prevItems, prevKeys, grid.items, grid.keys);
  }

  /** Items already in the DOM at setup (static markup, late boot or a media-query re-run). @param {Grid} grid */
  function adoptExisting(grid) {
    if (hasTransient(grid)) return;
    const items = readItems(grid);
    if (!items.length) return;
    grid.items = items;
    grid.keys = items.map((el) => keyOf(grid, el));
    const pending = items.filter(isPending);
    if (!ctx.entrances) {
      ctx.settle(pending);
      grid.phase = "live";
      return;
    }
    const untouched = items.every((el) => el.getAttribute(ENTER_ATTR) === null);
    if (untouched) {
      if (ctx.firstRun) firstAppearance(grid);
      else grid.phase = "live";
      return;
    }
    // Re-run: never re-hide settled items; re-arm only items still pending below the fold.
    if (pending.length && place(grid) === "below") grid.phase = "armed";
    else {
      ctx.settle(pending);
      grid.phase = "live";
    }
  }

  for (const spec of GRID_SPECS) {
    if (spec.page !== ctx.page) continue;
    const container = doc.querySelector(spec.container);
    if (!(container instanceof HTMLElement)) continue;
    /** @type {Grid} */
    const grid = { spec, container, childSelector: directChildSelector(spec.items), phase: "empty", items: [], keys: [] };
    grids.push(grid);
    ctx.observe(container, { childList: true, subtree: Boolean(spec.subtree) }, () => onRender(grid));
    adoptExisting(grid);
    if (ctx.entrances) onScroll({ target: container, enter: SCROLL.enter, repeat: false, onEnter: () => reveal(grid) });
  }

  if (ctx.entrances && grids.length) {
    const passive = { passive: true };
    ctx.on(win, "scroll", check, passive);
    ctx.on(win, "resize", check, passive);
    // Tab panels and filters can reveal an armed grid without any scroll.
    for (const type of ["click", "change", "keyup"]) ctx.on(doc, type, scheduleCheck, { passive: true, capture: true });
  }
  return grids;
}
