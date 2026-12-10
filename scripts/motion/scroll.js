// @ts-check
/* ==========================================================================
   ATELIER IVE — Motion module: scroll
   Scroll-linked motion — section reveals, timelines and restrained parallax
   (owner: Scroll & Overlays agent).
   --------------------------------------------------------------------------
   1. Reveals: every legacy `.reveal` element (index), section headers/intros
      (member, concerts) and member milestones start pending and fade + rise
      in once their top edge crosses the SCROLL.enter line. One Anime.js
      ScrollObserver per target (they all share Anime's single scroll
      container, offsets are cached on refresh → no layout reads per frame).
      Targets entering on the same frame are revealed as one capped stagger;
      targets already above the viewport (deep links, scroll restoration,
      fast jumps) settle instantly. Settled `.reveal` elements also receive
      the legacy `.is-visible` class. The catalog toolbar (and any SVG
      target) fades without rising — see FADE_ONLY.
   2. Timelines: `#chronicle-list` and `#member-milestones-list` get a gold
      progress hairline (decorative, aria-hidden) whose scaleY is scrubbed by
      onScroll({ sync: true }); milestones re-arm when a member switch
      re-renders the list.
   3. Parallax (fine pointer desktop only): the salon record sleeve and the
      member MINIVE emblem drift a few pixels against the scroll.
   Content rendered by the page scripts after boot (chronicle, milestones,
   MINIVE plate…) is picked up through a MutationObserver on <main>.
   ========================================================================== */

import { ENTER_ATTR, ENTER_DONE, defineMotionModule } from "./core.js";
import { animate, onScroll } from "./vendor/anime.esm.min.js";
import { DISTANCE, DURATION, EASE, LIMITS, PARALLAX, SCROLL, STAGGER, cappedStaggerStep } from "./tokens.js";

/** @typedef {import("./vendor/anime.esm.min.js").ScrollObserver} ScrollObserver */
/** @typedef {import("./vendor/anime.esm.min.js").JSAnimation} JSAnimation */
/** @typedef {import("./vendor/anime.esm.min.js").FunctionValue} FunctionValue */
/** @typedef {import("./core.js").MotionPage} MotionPage */

/* --------------------------------------------------------------------------
   Pure helpers (DOM-free, unit tested)
   -------------------------------------------------------------------------- */

/**
 * Leave threshold that can never be reached: once a reveal observer has seen
 * its enter line it stays "in view", so jumping past an element (anchor links,
 * restored scroll) still fires onEnter instead of silently skipping it.
 */
export const NEVER_LEAVE_PX = -1e9;

/** Legacy class the original IntersectionObserver adds to revealed elements. */
export const LEGACY_VISIBLE_CLASS = "is-visible";

/** Class of the decorative timeline progress hairline. */
export const TIMELINE_RULE_CLASS = "motion-timeline-rule";

/** Section-level reveal targets per page (headers, intros, toolbars). */
export const SECTION_TARGETS = Object.freeze({
  home: Object.freeze([".reveal"]),
  member: Object.freeze([
    "#member-story .section-header > *",
    "#member-music .section-header > *",
    "#member-music > .container > h3.kicker",
    "#member-minive .section-header > *",
    "#member-letters .section-header > *"
  ]),
  concerts: Object.freeze([
    "#concert-upload-section .concert-upload__header-bar > *",
    ".concert-vault__catalog .concert-toolbar > *"
  ]),
  unknown: Object.freeze([".reveal"])
});

/**
 * Reveal targets that fade in place instead of rising. The catalog toolbar
 * holds the search field, sort menu and filter pills, which are measured and
 * tapped right after being scrolled to; a translate still in flight would skew
 * their boxes. SVG nodes always fade too: the shared rise animates `y`, which
 * on SVG elements is a geometry attribute rather than a transform.
 */
export const FADE_ONLY = Object.freeze([".concert-toolbar > *"]);

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * @param {Pick<Element, "namespaceURI" | "matches">} el
 * @returns {boolean} true when the element should reveal with opacity only
 */
export function fadesOnly(el) {
  return el.namespaceURI === SVG_NS || FADE_ONLY.some((selector) => el.matches(selector));
}

/** Timeline lists and the items revealed one by one inside them. */
export const TIMELINES = Object.freeze([
  Object.freeze({ list: "#chronicle-list", item: ".chronicle__item" }),
  Object.freeze({ list: "#member-milestones-list", item: ".member-milestone" })
]);

/**
 * Container part of an Anime.js threshold ("88% top" → "88%").
 * @param {string} threshold
 */
export function thresholdContainer(threshold) {
  return String(threshold).trim().split(/\s+/)[0] || "100%";
}

/**
 * Viewport ratio of a percentage threshold ("88% top" → 0.88). Keywords map
 * to their edges; anything unparsable falls back to the bottom edge (1).
 * @param {string} threshold
 */
export function thresholdRatio(threshold) {
  const head = thresholdContainer(threshold);
  if (head === "top" || head === "start") return 0;
  if (head === "center") return 0.5;
  const match = /^(-?\d+(?:\.\d+)?)%$/.exec(head);
  if (!match) return 1;
  return Math.min(1, Math.max(0, Number(match[1]) / 100));
}

/**
 * Container offset (px from the viewport top) of the enter line for a target.
 * Normally `ratio * viewportHeight`; near the end of the page the line moves
 * down so that the reveal still happens before the reader runs out of scroll.
 * @param {number} targetTop target top in document coordinates
 * @param {number} viewportHeight
 * @param {number} maxScroll largest reachable scroll position
 * @param {number} ratio enter line as a fraction of the viewport height
 */
export function enterContainerPx(targetTop, viewportHeight, maxScroll, ratio) {
  const line = Math.max(0, ratio) * Math.max(0, viewportHeight);
  const reachable = targetTop - Math.max(0, maxScroll) + 1;
  return Math.max(line, reachable);
}

/**
 * Split one batch of entered targets: targets already above the viewport and
 * everything beyond the stagger cap settle instantly, the rest animate.
 * @template T
 * @param {{ el: T, above: boolean }[]} entries
 * @param {number} [cap]
 * @returns {{ animate: T[], instant: T[] }}
 */
export function planRevealBatch(entries, cap = LIMITS.maxStaggerItems) {
  /** @type {T[]} */
  const toAnimate = [];
  /** @type {T[]} */
  const instant = [];
  const limit = Math.max(0, Math.floor(cap));
  for (const entry of entries) {
    if (entry.above || toAnimate.length >= limit) instant.push(entry.el);
    else toAnimate.push(entry.el);
  }
  return { animate: toAnimate, instant };
}

/**
 * Reveal timing for a batch: one capped stagger that never exceeds the
 * entrance budget (duration + spread ≤ LIMITS.maxEntranceMs).
 * @param {number} count
 */
export function revealTiming(count) {
  const duration = DURATION.slow;
  const budget = Math.min(STAGGER.maxTotal, Math.max(0, LIMITS.maxEntranceMs - duration));
  return { duration, step: cappedStaggerStep(count, STAGGER.base, budget) };
}

/**
 * Symmetric parallax range in px, never wider than PARALLAX.maxShift overall.
 * @param {number} amplitude desired drift on each side of the rest position
 * @param {boolean} [mobile]
 */
export function parallaxRange(amplitude, mobile = false) {
  const cap = (mobile ? PARALLAX.mobileMaxShift : PARALLAX.maxShift) / 2;
  const shift = Math.min(Math.abs(Number(amplitude) || 0), cap);
  return /** @type {[number, number]} */ ([shift, -shift]);
}

/* --------------------------------------------------------------------------
   Module
   -------------------------------------------------------------------------- */

const SLEEVE_SHIFT = DISTANCE.sm;
const EMBLEM_SHIFT = DISTANCE.xs;
const ENTER_RATIO = thresholdRatio(SCROLL.enter);
const RULE_LINE = thresholdContainer(SCROLL.enter);

/** @param {Element} a @param {Element} b */
const byDocumentOrder = (a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1);

export default defineMotionModule({
  name: "scroll",
  setup(ctx) {
    // Reduced motion, preflight failsafe or circuit breaker: the legacy
    // IntersectionObserver + CSS keep handling `.reveal` on their own.
    if (!ctx.entrances) return;

    const { doc, win } = ctx;
    const main = doc.querySelector("main");
    const parallaxOn = !ctx.mobile && !ctx.coarse && !ctx.reduced;
    const itemSelector = TIMELINES.map((t) => `${t.list} > ${t.item}`).join(", ");
    let alive = true;

    /** @type {Map<Element, ScrollObserver>} */
    const watchers = new Map();
    /** @type {Map<Element, { rule: Element, anim: JSAnimation }>} */
    const rules = new Map();
    /** @type {Set<JSAnimation>} */
    const parallaxAnims = new Set();
    /** @type {JSAnimation | null} */
    let emblemAnim = null;
    /** @type {{ el: Element, above: boolean }[]} */
    let queue = [];
    let flushQueued = false;

    /** @param {Element[]} els */
    const markVisible = (els) => {
      for (const el of els) if (el.classList.contains("reveal")) el.classList.add(LEGACY_VISIBLE_CLASS);
    };

    /** @param {Element[]} els */
    const settleNow = (els) => {
      ctx.settle(els);
      markVisible(els);
    };

    const flush = () => {
      flushQueued = false;
      const batch = queue.filter((entry) => entry.el.isConnected);
      queue = [];
      if (!alive || !batch.length) return;
      const plan = planRevealBatch(batch);
      if (plan.instant.length) settleNow(plan.instant);
      if (!plan.animate.length) return;
      const ordered = plan.animate.sort(byDocumentOrder);
      const timing = revealTiming(ordered.length);
      // One stagger across the whole batch, even when it splits into risers
      // and fade-only targets.
      const rank = new Map(ordered.map((el, index) => [el, index]));
      /** @type {FunctionValue} */
      const delay = (target) => (rank.get(/** @type {Element} */ (target)) ?? 0) * timing.step;
      const risers = ordered.filter((el) => !fadesOnly(el));
      const faders = ordered.filter(fadesOnly);
      for (const [els, rise] of /** @type {const} */ ([[risers, DISTANCE.md], [faders, 0]])) {
        if (!els.length) continue;
        ctx.enter(els, {
          y: rise,
          duration: timing.duration,
          ease: EASE.editorial,
          delay,
          onComplete: () => markVisible(els)
        });
      }
    };

    /** @param {ScrollObserver} obs */
    const onEnter = (obs) => {
      const el = obs.target;
      watchers.delete(el);
      // Bottom edge above the viewport top → the reader jumped past it.
      const above = obs.offset + obs.coords[1] <= obs.scroll;
      obs.revert();
      queue.push({ el, above });
      if (!flushQueued) {
        flushQueued = true;
        queueMicrotask(flush);
      }
    };

    /** @param {ScrollObserver} obs */
    const enterLine = (obs) => {
      const container = obs.container;
      const scroller = doc.scrollingElement || doc.documentElement;
      const targetTop = obs.target.getBoundingClientRect().top + container.scrollY;
      const maxScroll = scroller.scrollHeight - win.innerHeight;
      return { container: enterContainerPx(targetTop, container.height, maxScroll, ENTER_RATIO), target: "top" };
    };

    /** @param {Element} el */
    const watch = (el) => {
      if (watchers.has(el)) return;
      watchers.set(el, onScroll({
        target: el,
        enter: enterLine,
        leave: { container: NEVER_LEAVE_PX, target: "bottom" },
        repeat: false,
        onEnter
      }));
    };

    /**
     * Pending targets either wait for their enter line or, on a setup re-run
     * (media query change), settle at once when already on screen.
     * @param {Element[]} els
     */
    const arm = (els) => {
      const fresh = els.filter((el) => el.getAttribute(ENTER_ATTR) !== ENTER_DONE && !watchers.has(el)
        // Never re-hide content the legacy observer already revealed.
        && !(el.classList.contains(LEGACY_VISIBLE_CLASS) && !el.hasAttribute(ENTER_ATTR)));
      if (!fresh.length) return;
      if (!ctx.firstRun) {
        const onScreen = fresh.filter((el) => el.getBoundingClientRect().top < win.innerHeight);
        if (onScreen.length) settleNow(onScreen);
        const later = fresh.filter((el) => !onScreen.includes(el));
        ctx.markPending(later);
        later.forEach(watch);
        return;
      }
      ctx.markPending(fresh);
      fresh.forEach(watch);
    };

    /** @param {Element} list */
    const disarmRule = (list) => {
      const current = rules.get(list);
      if (!current) return;
      rules.delete(list);
      current.anim.revert();
      current.rule.remove();
    };

    /**
     * Gold hairline scrubbed by the scroll position along a timeline.
     * @param {Element} list
     */
    const armRule = (list) => {
      disarmRule(list);
      const timeline = TIMELINES.find((t) => list.matches(t.list));
      if (!alive || !timeline || !list.querySelector(timeline.item)) return;
      const rule = doc.createElement(list.tagName === "OL" || list.tagName === "UL" ? "li" : "span");
      rule.className = TIMELINE_RULE_CLASS;
      rule.setAttribute("aria-hidden", "true");
      list.appendChild(rule);
      const anim = animate(rule, {
        scaleY: [0, 1],
        ease: EASE.linear,
        autoplay: onScroll({ target: list, enter: `${RULE_LINE} top`, leave: `${RULE_LINE} bottom`, sync: true })
      });
      rules.set(list, { rule, anim });
    };

    /**
     * @param {Element} el element that drifts
     * @param {Element} trigger stable element whose pass through the viewport drives the drift
     * @param {number} amplitude
     */
    const parallax = (el, trigger, amplitude) => animate(el, {
      translateY: parallaxRange(amplitude),
      ease: EASE.linear,
      autoplay: onScroll({ target: trigger, enter: "bottom top", leave: "top bottom", sync: true })
    });

    const armEmblem = () => {
      emblemAnim?.revert();
      emblemAnim = null;
      const svg = doc.querySelector("#member-minive-card .minive-plate__emblem svg");
      const box = svg?.parentElement;
      if (alive && parallaxOn && svg && box) emblemAnim = parallax(svg, box, EMBLEM_SHIFT);
    };

    /** @param {Node} node @param {Element[]} found */
    const collect = (node, found) => {
      if (!(node instanceof Element) || node.classList.contains(TIMELINE_RULE_CLASS)) return;
      if (node.matches(".reveal") || node.matches(itemSelector)) found.push(node);
      for (const el of node.querySelectorAll(".reveal")) found.push(el);
    };

    const pruneDetached = () => {
      for (const [el, obs] of watchers) {
        if (el.isConnected) continue;
        watchers.delete(el);
        obs.revert();
      }
      for (const list of [...rules.keys()]) if (!list.isConnected) disarmRule(list);
    };

    /* ---- Initial targets (static markup present at boot) ---------------- */
    const selectors = [...(SECTION_TARGETS[ctx.page] ?? SECTION_TARGETS.unknown), itemSelector];
    const initial = /** @type {Element[]} */ ([]);
    for (const selector of selectors) for (const el of doc.querySelectorAll(selector)) if (!initial.includes(el)) initial.push(el);
    arm(initial);
    for (const timeline of TIMELINES) {
      const list = doc.querySelector(timeline.list);
      if (list?.querySelector(timeline.item)) armRule(list);
    }

    if (parallaxOn) {
      const sleeve = doc.getElementById("vinyl-sleeve");
      const stage = sleeve?.parentElement;
      if (sleeve && stage) parallaxAnims.add(parallax(sleeve, stage, SLEEVE_SHIFT));
      armEmblem();
    }

    /* ---- Content rendered after boot ------------------------------------ */
    ctx.observe(main, { childList: true, subtree: true }, (records) => {
      /** @type {Element[]} */
      const found = [];
      /** @type {Set<Element>} */
      const lists = new Set();
      let removed = false;
      let emblem = false;
      for (const record of records) {
        if (record.removedNodes.length) removed = true;
        const target = /** @type {Element} */ (record.target);
        let addedContent = false;
        for (const node of record.addedNodes) {
          if (node instanceof Element && !node.classList.contains(TIMELINE_RULE_CLASS)) addedContent = true;
          collect(node, found);
        }
        if (addedContent && TIMELINES.some((t) => target.matches(t.list))) lists.add(target);
        if (addedContent && target.id === "member-minive-card") emblem = true;
      }
      if (removed) pruneDetached();
      if (found.length) arm(found);
      for (const list of lists) armRule(list);
      if (emblem && parallaxOn) armEmblem();
    });

    return () => {
      alive = false;
      queue = [];
      for (const obs of watchers.values()) obs.revert();
      watchers.clear();
      for (const list of [...rules.keys()]) disarmRule(list);
      for (const anim of parallaxAnims) anim.revert();
      parallaxAnims.clear();
      emblemAnim?.revert();
      emblemAnim = null;
    };
  }
});
