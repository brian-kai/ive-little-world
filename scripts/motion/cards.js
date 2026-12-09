// @ts-check
/* ==========================================================================
   ATELIER IVE — Motion module: cards (grids, cards & interactions)
   --------------------------------------------------------------------------
   - Staggered entrances of grid / list CHILD items on every page
     (cards-grids.js): first appearance on scroll, quick diffs on re-render.
   - Hover lift, press and tab pop springs for fine pointers
     (cards-feedback.js).
   - Draggable DIVE pass sticker with spring-back (cards-drag.js).
   Everything is progressive enhancement: with motion off, reduced or failed,
   the grids, buttons and pass behave exactly like the static site.
   ========================================================================== */

import { defineMotionModule } from "./core.js";
import { setupPassDrag } from "./cards-drag.js";
import { setupFeedback } from "./cards-feedback.js";
import { setupGrids } from "./cards-grids.js";

/** @typedef {import("./core.js").MotionContext} MotionContext */
/** @typedef {import("./cards-grids.js").FrameQueue} FrameQueue */

/**
 * requestAnimationFrame queue cancelled on cleanup (callbacks never outlive the run).
 * @param {MotionContext} ctx
 * @returns {FrameQueue}
 */
function createFrameQueue(ctx) {
  const { win } = ctx;
  /** @type {Set<number>} */
  const ids = new Set();
  let disposed = false;
  ctx.onCleanup(() => {
    disposed = true;
    for (const id of ids) win.cancelAnimationFrame(id);
    ids.clear();
  });
  return {
    next(fn) {
      if (disposed) return;
      const id = win.requestAnimationFrame(() => {
        ids.delete(id);
        if (!disposed) fn();
      });
      ids.add(id);
    }
  };
}

export default defineMotionModule({
  name: "cards",
  pages: ["home", "member", "concerts"],
  setup(ctx) {
    const frames = createFrameQueue(ctx);
    const feedback = setupFeedback(ctx, frames);
    setupGrids(ctx, feedback, frames);
    setupPassDrag(ctx);
  }
});
