// @ts-check
/* ==========================================================================
   ATELIER IVE — Motion module: overlays
   Modals, drawers, panel switches, step paging and toasts
   (owner: Scroll & Overlays agent).
   --------------------------------------------------------------------------
   The page scripts stay in charge of every state change: they toggle classes
   / `hidden` / innerHTML synchronously, move focus and lock scrolling. This
   module only decorates those changes, observed through MutationObservers:
   - Modals (#member-modal, #stage-modal, #concert-player-modal): spring panel
     entrance + capped stagger of inner blocks, direction-aware crossfade on
     prev/next, short exit while the legacy CSS fades the backdrop.
   - Drawers (#mobile-nav, ATELIER RADIO): staggered items on open.
   - Panels: sanctuary tabs, salon era switch, concert upload source tabs,
     soul quiz paging (direction-aware) and oracle text after the card flip.
   - Toast: spring pop.
   Incoming content only, explicit [from, to], inline styles cleaned at the
   end; outgoing content is never kept and focus is never moved.
   ========================================================================== */

import { defineMotionModule } from "./core.js";
import { animate, cleanInlineStyles, spring, stagger } from "./vendor/anime.esm.min.js";
import { DISTANCE, DURATION, EASE, LIMITS, SCALE, SPRING, STAGGER, cappedStaggerStep } from "./tokens.js";

/** @typedef {import("./core.js").MotionContext} MotionContext */
/** @typedef {import("./vendor/anime.esm.min.js").JSAnimation} JSAnimation */
/** @typedef {import("./vendor/anime.esm.min.js").AnimationParams} AnimationParams */
/** @typedef {import("./vendor/anime.esm.min.js").Spring} Spring */
/** @typedef {import("./vendor/anime.esm.min.js").FunctionValue} FunctionValue */
/** @typedef {import("./tokens.js").SpringPreset} SpringPreset */

/**
 * @typedef {Object} StaggerBudget
 * @property {number} total longest the whole group may take (ms)
 * @property {number} duration desired duration of one item (ms)
 * @property {number} step desired delay between items (ms)
 * @property {number} [start] delay before the first item (ms)
 */

/**
 * @typedef {Object} ModalConfig
 * @property {string} root element toggled with `is-open`
 * @property {string} panel dialog panel (spring entrance / exit)
 * @property {string[]} hosts containers whose children are the staggered blocks
 * @property {string[]} lead extra blocks animated on open only
 * @property {string} keep blocks left still on prev/next (they hold the nav buttons)
 * @property {string[]} content containers re-rendered on prev/next
 * @property {boolean} scale whether the desktop entrance may scale (bottom sheets / measured dialogs never do)
 * @property {boolean} rise whether the panel and lead blocks may translate (measured dialogs fade in place)
 */

/* --------------------------------------------------------------------------
   Pure helpers (DOM-free, unit tested)
   -------------------------------------------------------------------------- */

export const OPEN_CLASS = "is-open";

/** A content swap counts as user initiated within this window after a gesture. */
export const INTENT_WINDOW_MS = LIMITS.maxEntranceMs;
/** Prev/next clicks and arrow keys re-render synchronously; older intents are stale. */
export const NAV_WINDOW_MS = DURATION.base;

/** Drawer items: one stagger within a modal-length budget. */
export const DRAWER_TIMING = Object.freeze({ total: DURATION.slow, duration: DURATION.base, step: STAGGER.tight });
/** Panel switches / paging: incoming content only, done within DURATION.base. */
export const PANEL_TIMING = Object.freeze({ total: DURATION.base, duration: DURATION.base - STAGGER.loose, step: STAGGER.tight });
/** Modal blocks after the panel starts rising, done within DURATION.slow. */
export const MODAL_BLOCK_TIMING = Object.freeze({ total: DURATION.slow, duration: DURATION.base, step: STAGGER.tight, start: STAGGER.tight });
/** Oracle back-face text waits until the CSS flip has turned the card past 90°. */
export const ORACLE_TIMING = Object.freeze({ total: DURATION.slow, duration: DURATION.base, step: STAGGER.tight, start: DURATION.instant });

/** @type {readonly ModalConfig[]} */
export const MODALS = Object.freeze([
  Object.freeze({
    root: "#member-modal",
    panel: ".dossier",
    hosts: ["#dossier-visual", "#dossier-body"],
    lead: [],
    keep: ".dossier__footer",
    content: ["#dossier-body"],
    scale: true,
    rise: true
  }),
  Object.freeze({
    root: "#stage-modal",
    panel: ".stage-playbill",
    hosts: ["#stage-modal-visual", "#stage-modal-body"],
    lead: [],
    keep: ".stage-playbill__actions",
    content: ["#stage-modal-body"],
    scale: true,
    rise: true
  }),
  Object.freeze({
    root: "#concert-player-modal",
    panel: ".concert-player__dialog",
    hosts: [".concert-player__screen", ".concert-player__sidebar"],
    lead: [".concert-player__topbar"],
    keep: ".concert-player__actions",
    content: ["#concert-player-title"],
    // The player's 44px close button (in the top bar) is measured and tapped
    // right after opening: the panel and top bar fade in place, only the
    // screen and sidebar blocks rise. Never scales.
    scale: false,
    rise: false
  })
]);

const PREV_SELECTOR = "#dossier-prev-btn, #stage-modal-prev-btn, #concert-player-prev";
const NEXT_SELECTOR = "#dossier-next-btn, #stage-modal-next-btn, #concert-player-next";
/** @type {Readonly<Record<string, number>>} */
const KEY_DIRECTION = Object.freeze({ ArrowLeft: -1, ArrowRight: 1 });

/** Quiz step used for the result spread (always "after" every question). */
export const RESULT_STEP = Number.POSITIVE_INFINITY;

/**
 * Fit a staggered group into a time budget so that
 * `start + (count - 1) * step + duration <= total`.
 * @param {number} count
 * @param {StaggerBudget} budget
 */
export function fitStagger(count, { total, duration, step, start = 0 }) {
  const n = Math.max(1, Math.floor(Number(count)) || 1);
  const lead = Math.max(0, Math.min(start, total));
  const length = Math.max(0, Math.min(duration, total - lead));
  const room = Math.max(0, total - lead - length);
  return { start: lead, step: cappedStaggerStep(n, step, room), duration: length };
}

/**
 * Direction of travel between two steps: 1 forward, -1 back, 0 unknown/same.
 * @param {number | null} previous
 * @param {number | null} next
 */
export function stepDirection(previous, next) {
  if (previous === null || next === null || Number.isNaN(previous) || Number.isNaN(next) || previous === next) return 0;
  return next > previous ? 1 : -1;
}

/**
 * First integer in a step label ("QUESTION 02 / 06" → 2).
 * @param {string | null | undefined} text
 * @returns {number | null}
 */
export function parseStepLabel(text) {
  const match = /\d+/.exec(String(text ?? ""));
  return match ? Number(match[0]) : null;
}

/**
 * Keyboard navigation direction for modal paging.
 * @param {string} key
 */
export function keyDirection(key) {
  return KEY_DIRECTION[key] ?? 0;
}

/**
 * A private spring (never the cached token instance) re-tuned so that it
 * settles within `maxMs` while keeping its preset bounce and shape.
 * @param {SpringPreset} preset
 * @param {number} maxMs
 * @returns {Spring}
 */
export function springWithin(preset, maxMs) {
  const params = SPRING[preset];
  const ease = spring({ duration: params.duration, bounce: params.bounce });
  let target = maxMs;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    ease.stretch(target);
    const over = ease.settlingDuration - maxMs;
    if (over <= 0) break;
    target -= over;
  }
  return ease;
}

/* --------------------------------------------------------------------------
   Module helpers
   -------------------------------------------------------------------------- */

/** @param {Element} el */
const isRendered = (el) => el.getClientRects().length > 0;

/**
 * Remember recent user gestures (capture phase, before the page scripts) so
 * renders caused by boot-time scripts are never animated, and record the
 * direction of prev/next navigation.
 * @param {MotionContext} ctx
 */
function trackIntent(ctx) {
  const now = () => ctx.win.performance.now();
  let lastAt = Number.NEGATIVE_INFINITY;
  /** @type {{ dir: number, at: number } | null} */
  let nav = null;
  const mark = () => {
    lastAt = now();
  };
  /** @param {Event} event */
  const onClick = (event) => {
    mark();
    const target = event.target instanceof Element ? event.target : null;
    const dir = target?.closest(PREV_SELECTOR) ? -1 : target?.closest(NEXT_SELECTOR) ? 1 : 0;
    if (dir) nav = { dir, at: now() };
  };
  /** @param {KeyboardEvent} event */
  const onKey = (event) => {
    mark();
    const dir = keyDirection(event.key);
    if (dir) nav = { dir, at: now() };
  };
  const capture = { capture: true, passive: true };
  ctx.on(ctx.doc, "pointerdown", mark, capture);
  ctx.on(ctx.doc, "touchstart", mark, capture);
  ctx.on(ctx.doc, "click", onClick, capture);
  ctx.on(ctx.doc, "keydown", onKey, capture);
  return {
    recent: () => now() - lastAt <= INTENT_WINDOW_MS,
    /** @returns {number | null} direction of a fresh prev/next request, consumed once */
    takeNav: () => {
      const pending = nav;
      nav = null;
      return pending && now() - pending.at <= NAV_WINDOW_MS ? pending.dir : null;
    }
  };
}

/** @typedef {ReturnType<typeof trackIntent>} Intent */

/**
 * Runtime animations of one widget. They are reverted newest-first, so each
 * revert restores exactly the inline state the previous one had written and
 * rapid toggles never stack or leave styles behind; finished ones clean their
 * inline styles and are forgotten. Cleanup also reverts them via ctx.transient.
 * @param {MotionContext} ctx
 */
function animationStack(ctx) {
  /** @type {JSAnimation[]} */
  const stack = [];
  /** @param {JSAnimation} anim */
  const forget = (anim) => {
    const index = stack.indexOf(anim);
    if (index >= 0) stack.splice(index, 1);
  };
  return {
    /**
     * @param {(done: (self: JSAnimation) => void) => JSAnimation} create receives the onComplete handler to use
     */
    push(create) {
      const anim = ctx.transient(create((self) => {
        forget(self);
        cleanInlineStyles(self);
      }));
      stack.push(anim);
      return anim;
    },
    /** @param {JSAnimation | null} anim revert one animation (callers only drop the newest on its targets) */
    drop(anim) {
      if (!anim) return;
      forget(anim);
      anim.revert();
    },
    pause() {
      for (const anim of stack) anim.pause();
    },
    clear() {
      for (let anim = stack.pop(); anim; anim = stack.pop()) anim.revert();
    },
    /**
     * Replace whatever runs with a new animation (single-slot widgets).
     * @param {(done: (self: JSAnimation) => void) => JSAnimation} create
     */
    set(create) {
      this.clear();
      return this.push(create);
    }
  };
}

/**
 * @param {MotionContext} ctx
 * @param {ModalConfig} cfg
 * @param {Intent} intent
 * @param {Spring} panelSpring
 */
function watchModal(ctx, cfg, intent, panelSpring) {
  const root = ctx.doc.querySelector(cfg.root);
  const panel = root?.querySelector(cfg.panel);
  if (!root || !panel) return;
  const contentRoots = cfg.content.map((sel) => root.querySelector(sel)).filter((el) => el !== null);
  let open = root.classList.contains(OPEN_CLASS);
  const live = animationStack(ctx);
  /** @type {JSAnimation | null} */
  let blocksAnim = null;
  /** @type {JSAnimation | null} */
  let swapAnim = null;

  /** @param {boolean} withKept */
  const blocks = (withKept) => {
    /** @type {Element[]} */
    const out = [];
    for (const sel of cfg.hosts) {
      for (const child of root.querySelector(sel)?.children ?? []) {
        if (withKept || !child.matches(cfg.keep)) out.push(child);
      }
    }
    return out;
  };

  const stopAll = () => {
    live.clear();
    blocksAnim = null;
    swapAnim = null;
  };

  const playOpen = () => {
    stopAll();
    live.push((done) => {
      /** @type {AnimationParams} */
      const params = {
        opacity: { from: 0, to: 1, duration: DURATION.fast, ease: EASE.out },
        ease: panelSpring,
        onComplete: done
      };
      if (cfg.rise) params.translateY = [DISTANCE.md, 0];
      if (cfg.scale && !ctx.mobile) params.scale = [SCALE.enter, 1];
      return animate(panel, params);
    });
    const lead = cfg.lead.flatMap((sel) => Array.from(root.querySelectorAll(sel)));
    const hosted = blocks(true);
    const items = [...lead, ...hosted];
    if (!items.length) return;
    const plan = fitStagger(items.length, MODAL_BLOCK_TIMING);
    // One stagger across lead + hosted blocks, even when the lead only fades.
    /** @type {FunctionValue} */
    const delay = (target) => plan.start + Math.max(0, items.indexOf(/** @type {Element} */ (target))) * plan.step;
    const faders = cfg.rise ? [] : lead;
    const risers = cfg.rise ? items : hosted;
    if (faders.length) {
      live.push((done) => animate(faders, { opacity: [0, 1], duration: plan.duration, delay, ease: EASE.editorial, onComplete: done }));
    }
    if (!risers.length) return;
    blocksAnim = live.push((done) => animate(risers, {
      opacity: [0, 1],
      translateY: [DISTANCE.sm, 0],
      duration: plan.duration,
      delay,
      ease: EASE.editorial,
      onComplete: done
    }));
  };

  const playClose = () => {
    // Freeze whatever is still entering, then a short exit from the current
    // state while the legacy CSS fades the backdrop; once the exit ends every
    // animation is reverted newest-first, leaving no inline styles behind.
    live.pause();
    live.push(() => animate(panel, {
      ...(cfg.rise ? { translateY: DISTANCE.sm } : {}),
      opacity: 0,
      duration: DURATION.fast,
      ease: EASE.exit,
      onComplete: stopAll
    }));
  };

  /** @param {number} dir */
  const playSwap = (dir) => {
    live.drop(swapAnim);
    live.drop(blocksAnim);
    blocksAnim = null;
    swapAnim = null;
    const items = blocks(false);
    if (!items.length) return;
    const plan = fitStagger(items.length, PANEL_TIMING);
    swapAnim = live.push((done) => {
      /** @type {AnimationParams} */
      const params = { opacity: [0, 1], duration: plan.duration, delay: stagger(plan.step), ease: EASE.editorial, onComplete: done };
      if (dir) params.translateX = [dir * DISTANCE.sm, 0];
      return animate(items, params);
    });
  };

  ctx.observe(root, { attributes: true, attributeFilter: ["class"], childList: true, subtree: true }, (records) => {
    const nowOpen = root.classList.contains(OPEN_CLASS);
    if (nowOpen !== open) {
      open = nowOpen;
      if (nowOpen) playOpen();
      else playClose();
      return;
    }
    if (!open) return;
    const swapped = records.some((r) => r.type === "childList" && contentRoots.includes(/** @type {Element} */ (r.target)));
    if (!swapped) return;
    const dir = intent.takeNav();
    if (dir !== null) playSwap(dir);
  });
}

/**
 * Stagger a container's items each time a class turns on.
 * @param {MotionContext} ctx
 * @param {Element | null} el element whose class is toggled
 * @param {string} className
 * @param {() => Element[]} items
 * @param {number} rise start offset on Y (px)
 */
function staggerOnClass(ctx, el, className, items, rise) {
  if (!el) return;
  const anim = animationStack(ctx);
  let on = el.classList.contains(className);
  ctx.observe(el, { attributes: true, attributeFilter: ["class"] }, () => {
    const now = el.classList.contains(className);
    if (now === on) return;
    on = now;
    anim.clear();
    const targets = now ? items().slice(0, LIMITS.maxStaggerItems) : [];
    if (!targets.length) return;
    const plan = fitStagger(targets.length, DRAWER_TIMING);
    anim.set((done) => animate(targets, {
      opacity: [0, 1],
      translateY: [rise, 0],
      duration: plan.duration,
      delay: stagger(plan.step),
      ease: EASE.editorial,
      onComplete: done
    }));
  });
}

/**
 * Fade + slide incoming panel content.
 * @param {Element[]} targets
 * @param {number} dir 1 forward, -1 back, 0 plain rise
 * @param {StaggerBudget} timing
 * @param {(self: JSAnimation) => void} done onComplete handler from animationStack
 */
function incoming(targets, dir, timing, done) {
  const plan = fitStagger(targets.length, timing);
  /** @type {AnimationParams} */
  const params = {
    opacity: [0, 1],
    duration: plan.duration,
    delay: stagger(plan.step, { start: plan.start }),
    ease: EASE.editorial,
    onComplete: done
  };
  if (dir) params.translateX = [dir * DISTANCE.sm, 0];
  else params.translateY = [DISTANCE.sm, 0];
  return animate(targets, params);
}

/* --------------------------------------------------------------------------
   Module
   -------------------------------------------------------------------------- */

export default defineMotionModule({
  name: "overlays",
  setup(ctx) {
    // No decorative overlay motion under reduced motion, failsafe or after the
    // circuit breaker: the legacy CSS transitions remain in charge.
    if (!ctx.entrances) return;
    const { doc } = ctx;
    const intent = trackIntent(ctx);

    /* ---- Modals ---------------------------------------------------------- */
    const panelSpring = springWithin("gentle", DURATION.slow);
    for (const cfg of MODALS) watchModal(ctx, cfg, intent, panelSpring);

    /* ---- Drawers --------------------------------------------------------- */
    const mobileNav = doc.getElementById("mobile-nav");
    staggerOnClass(ctx, mobileNav, OPEN_CLASS, () => Array.from(mobileNav?.querySelectorAll(
      ":scope > .mobile-nav__list > li, :scope > .mobile-nav__muses, :scope > .mobile-nav__actions"
    ) ?? []), -DISTANCE.sm);
    staggerOnClass(ctx, doc.getElementById("atelier-radio"), "is-expanded",
      () => Array.from(doc.querySelectorAll("#radio-playlist > li")), DISTANCE.sm);

    /* ---- Sanctuary tabs -------------------------------------------------- */
    for (const panel of doc.querySelectorAll(".sanctuary-panel")) {
      const anim = animationStack(ctx);
      let active = panel.classList.contains("is-active");
      ctx.observe(panel, { attributes: true, attributeFilter: ["class"] }, () => {
        const now = panel.classList.contains("is-active");
        if (now === active) return;
        active = now;
        anim.clear();
        if (now && intent.recent()) anim.set((done) => incoming([panel], 0, { ...PANEL_TIMING, duration: DURATION.base }, done));
      });
    }

    /* ---- Salon era switch (never touches .vinyl-disc) -------------------- */
    const liner = doc.getElementById("liner-notes");
    if (liner) {
      const anim = animationStack(ctx);
      const eraTitle = () => liner.querySelector(".liner-notes__title")?.textContent ?? "";
      let title = eraTitle();
      ctx.observe(liner, { childList: true }, () => {
        const next = eraTitle();
        const changed = next !== title;
        title = next;
        anim.clear();
        if (!changed || !intent.recent() || !isRendered(liner)) return;
        const sleeve = Array.from(doc.querySelectorAll("#vinyl-sleeve > *"));
        anim.set((done) => incoming([...sleeve, ...liner.children], 0, PANEL_TIMING, done));
      });
    }

    /* ---- Concert upload: panel expand + source tabs ---------------------- */
    for (const id of ["concert-upload-panel", "concert-mode-file", "concert-mode-youtube"]) {
      const el = doc.getElementById(id);
      if (!el) continue;
      const anim = animationStack(ctx);
      let hidden = el.hasAttribute("hidden");
      ctx.observe(el, { attributes: true, attributeFilter: ["hidden"] }, () => {
        const now = el.hasAttribute("hidden");
        if (now === hidden) return;
        hidden = now;
        anim.clear();
        if (!now && intent.recent()) anim.set((done) => incoming([el], 0, { ...PANEL_TIMING, duration: DURATION.base }, done));
      });
    }

    /* ---- Soul quiz paging (direction-aware) ------------------------------ */
    const quiz = doc.getElementById("soul-quiz-root");
    if (quiz) {
      const anim = animationStack(ctx);
      const quizStep = () => (quiz.querySelector("#quiz-result-card")
        ? RESULT_STEP
        : parseStepLabel(quiz.querySelector("#quiz-progress-label")?.textContent));
      let step = quizStep();
      ctx.observe(quiz, { childList: true }, () => {
        const next = quizStep();
        const dir = stepDirection(step, next);
        step = next;
        anim.clear();
        if (!intent.recent() || !isRendered(quiz)) return;
        const blocks = Array.from(quiz.querySelectorAll(
          ".quiz-question-kicker, .quiz-question__title, .quiz-question__sub, .quiz-options, .quiz-result__certificate, .quiz-result__panel"
        ));
        if (blocks.length) anim.set((done) => incoming(blocks, dir, PANEL_TIMING, done));
      });
    }

    /* ---- Oracle: back-face text after the CSS flip ----------------------- */
    staggerOracle(ctx, doc.getElementById("oracle-card"));

    /* ---- Toast ----------------------------------------------------------- */
    const toast = doc.getElementById("atelier-toast");
    if (toast) {
      const anim = animationStack(ctx);
      const toastSpring = springWithin("snappy", DURATION.base);
      let visible = toast.classList.contains("is-visible");
      ctx.observe(toast, { attributes: true, attributeFilter: ["class"] }, () => {
        const now = toast.classList.contains("is-visible");
        if (now === visible) return;
        visible = now;
        anim.set((done) => (now
          ? animate(toast, { translateY: [DISTANCE.sm, 0], scale: [SCALE.enter, 1], ease: toastSpring, onComplete: done })
          : animate(toast, { translateY: [0, DISTANCE.sm], duration: DURATION.fast, ease: EASE.exit, onComplete: done })));
      });
    }
  }
});

/**
 * @param {MotionContext} ctx
 * @param {Element | null} card
 */
function staggerOracle(ctx, card) {
  if (!card) return;
  const anim = animationStack(ctx);
  let flipped = card.classList.contains("is-flipped");
  ctx.observe(card, { attributes: true, attributeFilter: ["class"] }, () => {
    const now = card.classList.contains("is-flipped");
    if (now === flipped) return;
    flipped = now;
    anim.clear();
    const text = now ? Array.from(card.querySelectorAll(".oracle-card__back > *")) : [];
    if (text.length) anim.set((done) => incoming(text, 0, ORACLE_TIMING, done));
  });
}
