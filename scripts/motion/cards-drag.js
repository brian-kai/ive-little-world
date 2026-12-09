// @ts-check
/* ==========================================================================
   ATELIER IVE — Cards motion: draggable DIVE pass sticker
   --------------------------------------------------------------------------
   The pass preview (#dive-pass-preview) can be tugged like a sticker on a
   tether: it follows the pointer with resistance (Anime.js rubber band on a
   zero-size container), tilts slightly with its horizontal velocity and
   springs back to its exact origin on release.

   - Fine pointer + hover devices only, never on mobile/coarse/reduced motion.
   - Created lazily on the first pointer contact, so the hidden pass panel
     (display: none until its tab opens) is never measured while hidden.
   - The app rewrites the pass className on every edit, so state lives in a
     data attribute. The PNG export draws from data, not from the element.
   ========================================================================== */

import { createAnimatable, createDraggable, createTimer, spring } from "./vendor/anime.esm.min.js";
import { DURATION, EASE, SPRING } from "./tokens.js";
import { tiltFor } from "./cards-helpers.js";

/** @typedef {import("./core.js").MotionContext} MotionContext */
/** @typedef {import("./vendor/anime.esm.min.js").Draggable} Draggable */
/** @typedef {import("./vendor/anime.esm.min.js").Timer} Timer */

export const DRAG_ATTR = "data-motion-drag";
/** Tidy retries (each DURATION.fast + DURATION.instant) before leaving a settled sticker alone. */
const TIDY_ATTEMPTS = Math.ceil(DURATION.hero / DURATION.fast);

/** @param {MotionContext} ctx */
export function setupPassDrag(ctx) {
  if (ctx.page !== "home" || !ctx.hover || ctx.coarse || ctx.mobile || ctx.reduced) return;
  const pass = ctx.doc.getElementById("dive-pass-preview");
  if (!(pass instanceof HTMLElement)) return;

  /** @type {Draggable | null} */
  let drag = null;
  /** @type {ReturnType<typeof createAnimatable> | null} */
  let tilt = null;
  /** @type {Timer | null} */
  let tidy = null;

  /** Release springs of the sticker still running. */
  const releasing = () => Boolean(drag) && Object.values(drag?.animate.animations ?? {}).some((a) => !a.paused && !a.completed);

  /**
   * Drop the identity transform once the sticker is home and straight.
   * (Anime's onSettle can fire before the release spring has fully settled.)
   * @param {number} [attempt]
   */
  const scheduleTidy = (attempt = 0) => {
    tidy?.cancel();
    tidy = ctx.transient(createTimer({
      duration: DURATION.fast + DURATION.instant,
      onComplete: () => {
        tidy = null;
        if (!drag || drag.grabbed) return;
        if ((drag.x || drag.y || releasing()) && attempt < TIDY_ATTEMPTS) {
          scheduleTidy(attempt + 1);
          return;
        }
        if (!drag.x && !drag.y) pass.style.removeProperty("transform");
      }
    }));
  };

  /** @param {Draggable} d */
  const restoreStacking = (d) => {
    const styles = /** @type {{ targetStyles?: { revert(): unknown } | null }} */ (/** @type {unknown} */ (d));
    styles.targetStyles?.revert();
    styles.targetStyles = null;
  };

  /** @param {PointerEvent} e */
  const arm = (e) => {
    if (drag || e.pointerType === "touch" || !(e.target instanceof Node) || !pass.contains(e.target)) return;
    if (pass.style.transform || pass.style.opacity) return; // another module is animating it
    drag = createDraggable(pass, {
      container: [0, 0, 0, 0],
      // Dedicated spring: the Draggable writes the release velocity into it.
      releaseEase: spring({ duration: SPRING.release.duration, bounce: SPRING.release.bounce }),
      cursor: false,
      onGrab: () => {
        tidy?.cancel();
        tidy = null;
        pass.setAttribute(DRAG_ATTR, "grabbing");
      },
      onUpdate: (d) => {
        tilt?.rotate(tiltFor(d.deltaX), DURATION.fast, EASE.outSoft);
      },
      onRelease: () => pass.setAttribute(DRAG_ATTR, "ready"),
      onSettle: (d) => {
        if (d.grabbed) return;
        restoreStacking(d);
        tilt?.rotate(0, DURATION.fast, EASE.outSoft);
        scheduleTidy();
      }
    });
    tilt = createAnimatable(pass, { rotate: 0 });
    pass.setAttribute(DRAG_ATTR, "ready");
    pass.style.removeProperty("transform");
  };

  const capture = { passive: true, capture: true };
  ctx.on(ctx.doc, "pointerover", arm, capture);
  ctx.on(ctx.doc, "pointerdown", arm, capture);
  ctx.onCleanup(() => {
    tilt?.revert();
    drag?.revert();
    tilt = null;
    drag = null;
    pass.style.removeProperty("transform");
    pass.removeAttribute(DRAG_ATTR);
  });
}
