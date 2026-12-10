/* ==========================================================================
   ATELIER IVE — Motion preflight (classic script, render-blocking, < 1 KB)
   --------------------------------------------------------------------------
   Runs in <head> before first paint (inline scripts are blocked by the CSP):
   - prefers-reduced-motion: reduce → `motion-reduce`, no pre-hidden content.
   - Browsers with ES module support → `motion-ok`, which arms the pre-hide CSS
     in styles/motion.css so entrance targets do not flash before Anime.js
     animates them in.
   - Failsafe: if the motion core has not booted (`motion-ready`) within
     FAILSAFE_MS (slow network, blocked module, runtime error), `motion-ok` is
     removed and `motion-failsafe` added, so nothing can stay hidden.
   ========================================================================== */
(function () {
  "use strict";

  var FAILSAFE_MS = 4000;
  var html = document.documentElement;

  try {
    var reduce = Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (reduce) {
      html.classList.add("motion-reduce");
      return;
    }
    var supportsModules = typeof HTMLScriptElement !== "undefined" && "noModule" in HTMLScriptElement.prototype;
    if (!supportsModules) return;

    html.classList.add("motion-ok");
    window.setTimeout(function () {
      if (html.classList.contains("motion-ready") || !html.classList.contains("motion-ok")) return;
      html.classList.remove("motion-ok");
      html.classList.add("motion-failsafe");
    }, FAILSAFE_MS);
  } catch (err) {
    html.classList.remove("motion-ok");
  }
})();
