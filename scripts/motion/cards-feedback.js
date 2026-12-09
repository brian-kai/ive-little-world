// @ts-check
/* ==========================================================================
   ATELIER IVE — Cards motion: hover lift, press & tab pop micro-interactions
   --------------------------------------------------------------------------
   Fine-pointer devices only (`ctx.hover`): touch keeps the legacy CSS :active
   rules (they live in `(hover: none)` blocks), so each device class has
   exactly one mechanism. Delegated, passive capture listeners drive one lazy
   createAnimatable() per element with token springs; once an element is back
   at rest its animatable is reverted, which removes every inline transform.
   Focus order, focus rings, ARIA and the app's own handlers are untouched.
   ========================================================================== */

import { createAnimatable, createTimer } from "./vendor/anime.esm.min.js";
import { ENTER_ATTR } from "./core.js";
import { DURATION, EASE, springEase } from "./tokens.js";
import {
  CARD_SELECTOR, FEEDBACK, NEVER_SELECTOR, PRESS_SELECTOR, TAB_KEY_ATTRS, TAB_SELECTOR, feedbackTarget
} from "./cards-helpers.js";

/** @typedef {import("./core.js").MotionContext} MotionContext */
/** @typedef {import("./cards-grids.js").FrameQueue} FrameQueue */
/** @typedef {import("./cards-grids.js").FeedbackBridge} FeedbackBridge */
/** @typedef {import("./vendor/anime.esm.min.js").Timer} Timer */
/** @typedef {ReturnType<typeof createAnimatable>} AnimatableObject */

/**
 * @typedef {Object} FeedbackRecord
 * @property {AnimatableObject} anim
 * @property {boolean} hover
 * @property {boolean} press
 * @property {Timer | null} timer
 */

/** Pending or entering elements (and their descendants) never get feedback. */
const BUSY_SELECTOR = `[${ENTER_ATTR}=""], ${NEVER_SELECTOR}`;

/** @param {EventTarget | null} target @param {string} selector */
const closestTo = (target, selector) => (target instanceof Element ? target.closest(selector) : null);

/** Identity leftovers (e.g. `scale(1)`) are dropped once an element is back at rest. */
const IDENTITY_TRANSFORM = /^(?:\s*(?:translate[XYZ]?\(\s*0(?:px)?\s*\)|scale\(\s*1\s*\)|rotate\(\s*0(?:deg)?\s*\))\s*)+$/;

/** @param {Element} el */
const isActiveTab = (el) => el.classList.contains("is-active")
  || el.getAttribute("aria-selected") === "true"
  || el.getAttribute("aria-pressed") === "true"
  || el.getAttribute("aria-current") === "page";

/**
 * @param {MotionContext} ctx
 * @param {FrameQueue} frames
 * @returns {FeedbackBridge | null}
 */
export function setupFeedback(ctx, frames) {
  if (!ctx.hover || ctx.reduced) return null;
  const { doc } = ctx;
  /** @type {Map<Element, FeedbackRecord>} */
  const records = new Map();
  /** @type {Set<Element>} */
  const pressed = new Set();
  const pointer = { x: 0, y: 0, known: false };

  /** Another module (or an entrance) is writing this element's motion styles. @param {Element} el */
  const foreignMotion = (el) => el instanceof HTMLElement && !records.has(el) && Boolean(el.style.transform || el.style.opacity);
  /** @param {Element} el */
  const blocked = (el) => Boolean(el.closest(BUSY_SELECTOR)) || foreignMotion(el);

  /** @param {Element} el @param {FeedbackRecord} rec */
  function release(el, rec) {
    rec.timer?.cancel();
    rec.timer = null;
    rec.anim.revert();
    if (el instanceof HTMLElement && IDENTITY_TRANSFORM.test(el.style.transform)) el.style.removeProperty("transform");
    records.delete(el);
    pressed.delete(el);
  }

  /** @param {Element} el */
  function ensure(el) {
    const existing = records.get(el);
    if (existing) return existing;
    for (const [other, rec] of records) if (!other.isConnected) release(other, rec);
    /** @type {FeedbackRecord} */
    const rec = { anim: createAnimatable(el, { y: 0, scale: 0 }), hover: false, press: false, timer: null };
    records.set(el, rec);
    return rec;
  }

  /**
   * Spring towards the hover / press / rest target; revert once settled at rest.
   * @param {Element} el
   * @param {FeedbackRecord} rec
   * @param {"snappy" | "gentle"} preset
   */
  function drive(el, rec, preset) {
    rec.timer?.cancel();
    rec.timer = null;
    const target = feedbackTarget(rec);
    const ease = springEase(preset);
    const ms = ease.settlingDuration;
    rec.anim.y(target.y, ms, ease);
    rec.anim.scale(target.scale, ms, ease);
    if (target !== FEEDBACK.rest) return;
    rec.timer = ctx.transient(createTimer({
      duration: ms,
      onComplete: () => {
        rec.timer = null;
        if (records.get(el) === rec && !rec.hover && !rec.press) release(el, rec);
      }
    }));
  }

  /** Short scale pop on a tab that a click just activated. @param {Element} el */
  function pop(el) {
    const rec = ensure(el);
    rec.timer?.cancel();
    rec.anim.scale(FEEDBACK.popPeak, DURATION.instant, EASE.out);
    rec.timer = ctx.transient(createTimer({
      duration: DURATION.instant,
      onComplete: () => {
        rec.timer = null;
        if (records.get(el) === rec) drive(el, rec, "snappy");
      }
    }));
  }

  /** @param {PointerEvent} e */
  function track(e) {
    if (e.pointerType === "touch") return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.known = true;
  }

  /**
   * Cards can lose their pointerout (re-rendered under the pointer, or the page
   * scrolled them away): any pointerover elsewhere lowers them.
   * @param {EventTarget | null} target
   */
  function sweep(target) {
    for (const [el, rec] of records) {
      if (!rec.hover || (target instanceof Node && el.contains(target))) continue;
      rec.hover = false;
      if (el.isConnected) drive(el, rec, "gentle");
      else release(el, rec);
    }
  }

  /** @param {PointerEvent} e */
  function onOver(e) {
    track(e);
    if (e.pointerType === "touch") return;
    sweep(e.target);
    const card = closestTo(e.target, CARD_SELECTOR);
    if (!card || (e.relatedTarget instanceof Node && card.contains(e.relatedTarget)) || blocked(card)) return;
    const rec = ensure(card);
    if (rec.hover) return;
    rec.hover = true;
    drive(card, rec, "gentle");
  }

  /** @param {PointerEvent} e */
  function onOut(e) {
    if (e.pointerType === "touch") return;
    const card = closestTo(e.target, CARD_SELECTOR);
    if (!card || (e.relatedTarget instanceof Node && card.contains(e.relatedTarget))) return;
    const rec = records.get(card);
    if (!rec || !rec.hover) return;
    rec.hover = false;
    drive(card, rec, "gentle");
  }

  /** @param {PointerEvent} e */
  function onDown(e) {
    track(e);
    if (e.button !== 0) return;
    const el = closestTo(e.target, PRESS_SELECTOR);
    if (!el || blocked(el) || el.matches(":disabled, [aria-disabled='true']")) return;
    const rec = ensure(el);
    rec.press = true;
    pressed.add(el);
    drive(el, rec, "snappy");
  }

  function onUp() {
    for (const el of pressed) {
      const rec = records.get(el);
      if (!rec) continue;
      rec.press = false;
      drive(el, rec, "snappy");
    }
    pressed.clear();
  }

  /** @param {Element} tab */
  const identityOf = (tab) => {
    for (const attr of TAB_KEY_ATTRS) {
      const value = tab.getAttribute(attr);
      if (value) return { attr, value };
    }
    return null;
  };

  /** @param {MouseEvent} e */
  function onClick(e) {
    const tab = closestTo(e.target, TAB_SELECTOR);
    if (!tab) return;
    const wasActive = isActiveTab(tab);
    const identity = identityOf(tab);
    // The app's handlers run after this capture listener: look once they are done.
    frames.next(() => {
      const el = tab.isConnected
        ? tab
        : (identity && Array.from(doc.querySelectorAll(TAB_SELECTOR)).find((t) => t.getAttribute(identity.attr) === identity.value)) || null;
      if (!el || (el === tab && wasActive) || !isActiveTab(el) || blocked(el)) return;
      pop(el);
    });
  }

  /** @type {FeedbackBridge["drop"]} */
  function drop(els) {
    for (const el of els) {
      const rec = records.get(el);
      if (rec) release(el, rec);
    }
  }

  /** @type {FeedbackBridge["adopt"]} */
  function adopt(prevItems, prevKeys, items, keys) {
    prevItems.forEach((old, i) => {
      const rec = records.get(old);
      if (!rec || !rec.hover || old.isConnected) return;
      release(old, rec);
      const j = keys.indexOf(prevKeys[i]);
      const next = j >= 0 ? items[j] : null;
      if (!next || !pointer.known || !next.matches(CARD_SELECTOR) || blocked(next)) return;
      const hit = doc.elementFromPoint(pointer.x, pointer.y);
      if (!hit || !next.contains(hit)) return;
      const lifted = ensure(next);
      lifted.hover = true;
      lifted.anim.y(FEEDBACK.hover.y, 0);
      lifted.anim.scale(FEEDBACK.hover.scale, 0);
    });
  }

  const capture = { passive: true, capture: true };
  ctx.on(doc, "pointerover", onOver, capture);
  ctx.on(doc, "pointerout", onOut, capture);
  ctx.on(doc, "pointermove", track, capture);
  ctx.on(doc, "pointerdown", onDown, capture);
  ctx.on(doc, "pointerup", onUp, capture);
  ctx.on(doc, "pointercancel", onUp, capture);
  ctx.on(doc, "click", onClick, capture);
  ctx.on(ctx.win, "blur", onUp, { passive: true });
  ctx.onCleanup(() => {
    for (const rec of records.values()) {
      rec.timer = null;
      rec.anim.revert();
    }
    records.clear();
    pressed.clear();
  });

  return { drop, adopt };
}
