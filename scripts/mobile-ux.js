/* ==========================================================================
   ATELIER IVE — Mobile UX Interaction Controller
   ========================================================================== */

(function () {
  "use strict";

  const MOBILE_BREAKPOINT_PX = 768;
  const DEFAULT_SECTION_THRESHOLD = 140;

  function detectHorizontalSwipe(startX, startY, endX, endY, elapsedMs, options = {}) {
    if (!Number.isFinite(startX) || !Number.isFinite(startY) || !Number.isFinite(endX) || !Number.isFinite(endY) || !Number.isFinite(elapsedMs)) return null;
    const opts = options && typeof options === "object" ? options : {};
    const minDist = Number.isFinite(opts.minDistance) && opts.minDistance > 0 ? opts.minDistance : 48;
    const maxMs = Number.isFinite(opts.maxElapsedMs) && opts.maxElapsedMs >= 0 ? opts.maxElapsedMs : 700;
    const bias = Number.isFinite(opts.horizontalBias) && opts.horizontalBias >= 0 ? opts.horizontalBias : 1.4;
    if (elapsedMs < 0 || elapsedMs > maxMs) return null;
    const dx = endX - startX;
    if (Math.abs(dx) < minDist || Math.abs(dx) < Math.abs(endY - startY) * bias) return null;
    return dx <= -minDist ? "left" : dx >= minDist ? "right" : null;
  }

  function shouldShowBackToTop(scrollY, viewportHeight) {
    if (!Number.isFinite(scrollY) || scrollY < 0) return false;
    const vp = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 800;
    return scrollY >= Math.max(480, vp * 0.85);
  }

  function getActiveSectionId(sectionPositions, threshold = DEFAULT_SECTION_THRESHOLD) {
    if (!Array.isArray(sectionPositions) || sectionPositions.length === 0) return "";
    const cutoff = Number.isFinite(threshold) ? threshold : DEFAULT_SECTION_THRESHOLD;
    let firstValid = "", active = "";
    for (const item of sectionPositions) {
      if (!item || typeof item.id !== "string" || !item.id.trim() || !Number.isFinite(item.top)) continue;
      const hash = item.id.trim().startsWith("#") ? item.id.trim() : `#${item.id.trim()}`;
      if (!firstValid) firstValid = hash;
      if (item.top <= cutoff) active = hash;
    }
    return active || firstValid;
  }

  function isAnyModalOpen(doc) {
    const targetDoc = doc !== undefined ? doc : typeof document !== "undefined" ? document : null;
    if (!targetDoc || typeof targetDoc.getElementById !== "function") return false;
    return ["member-modal", "stage-modal"].some((id) => targetDoc.getElementById(id)?.classList?.contains("is-open"));
  }

  const prefersReducedMotion = () => Boolean(typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const scrollSafely = (el, opts) => { try { el?.scrollIntoView?.(opts); } catch {} };
  const getApi = () => (typeof window !== "undefined" && window.ATELIER_API && typeof window.ATELIER_API === "object" ? window.ATELIER_API : null);

  function bindSwipeContainer(container, onLeft, onRight) {
    if (!container || typeof container.addEventListener !== "function") return;
    let start = null;
    container.addEventListener("touchstart", (e) => {
      if (!e?.touches || e.touches.length !== 1 || e.target?.closest?.("input, textarea, select, [data-no-swipe]") || !e.touches[0]) {
        start = null; return;
      }
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
    }, { passive: true });
    container.addEventListener("touchcancel", () => { start = null; }, { passive: true });
    container.addEventListener("touchend", (e) => {
      const touch = start && e?.changedTouches?.[0];
      const dir = touch ? detectHorizontalSwipe(start.x, start.y, touch.clientX, touch.clientY, Date.now() - start.t) : null;
      start = null;
      if (dir === "left") onLeft?.();
      else if (dir === "right") onRight?.();
    }, { passive: true });
  }

  function closeRadioDrawer() {
    const api = getApi();
    if (api && typeof api.setRadioExpanded === "function") api.setRadioExpanded(false);
    else if (typeof document !== "undefined") document.getElementById("radio-close-btn")?.click?.();
  }

  function initMobileUx() {
    if (typeof document === "undefined") return null;
    const docEl = document.documentElement;
    if (docEl?.dataset?.mobileUxBound === "true") return null;
    if (docEl?.dataset) docEl.dataset.mobileUxBound = "true";

    const byId = (id) => document.getElementById(id);
    const [toggle, mobileNav, backdrop, oracleBtn, quizBtn, backToTopBtn] =
      ["mobile-menu-toggle", "mobile-nav", "mobile-nav-backdrop", "mobile-nav-oracle-btn", "mobile-nav-quiz-btn", "mobile-back-to-top"].map(byId);

    let isDrawerOpen = Boolean(mobileNav?.classList?.contains("is-open"));
    let oracleTimerId = null;

    function setDrawerOpen(open) {
      isDrawerOpen = Boolean(open);
      if (mobileNav) { mobileNav.classList?.toggle("is-open", isDrawerOpen); mobileNav.setAttribute("aria-hidden", isDrawerOpen ? "false" : "true"); }
      backdrop?.classList?.toggle("is-open", isDrawerOpen);
      if (toggle) {
        toggle.setAttribute("aria-expanded", isDrawerOpen ? "true" : "false");
        toggle.setAttribute("aria-label", isDrawerOpen ? "關閉導覽選單" : "展開導覽選單");
        toggle.textContent = isDrawerOpen ? "✕" : "☰";
      }
      if (document.body?.style) {
        if (isDrawerOpen) document.body.style.overflow = "hidden";
        else if (!isAnyModalOpen(document)) document.body.style.overflow = "";
      }
    }

    if (mobileNav && !mobileNav.hasAttribute("aria-hidden")) mobileNav.setAttribute("aria-hidden", isDrawerOpen ? "false" : "true");
    toggle?.addEventListener("click", () => setDrawerOpen(!isDrawerOpen));
    backdrop?.addEventListener("click", () => setDrawerOpen(false));

    const mobileLinks = Array.from(document.querySelectorAll(".mobile-nav__link"));
    const trackedSections = [], seenIds = new Set();
    mobileLinks.forEach((link) => {
      const href = link.getAttribute("href") || "";
      if (!href.startsWith("#") || href.length < 2) return;
      const id = href.slice(1);
      if (seenIds.has(id)) return;
      const el = byId(id);
      if (el) { seenIds.add(id); trackedSections.push(el); }
    });

    if (mobileNav) {
      mobileNav.addEventListener("click", (e) => {
        const hit = e.target?.closest ? e.target.closest(".mobile-nav__link") : e.target?.classList?.contains("mobile-nav__link") ? e.target : null;
        if (hit) setDrawerOpen(false);
      });
    } else mobileLinks.forEach((l) => l.addEventListener("click", () => setDrawerOpen(false)));

    const bindSanctuaryAction = (btn, tab, cb) => btn?.addEventListener("click", () => {
      setDrawerOpen(false);
      getApi()?.switchSanctuaryTab?.(tab);
      scrollSafely(byId("sanctuary"), { behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
      cb?.();
    });
    bindSanctuaryAction(oracleBtn, "oracle", () => {
      if (oracleTimerId !== null) clearTimeout(oracleTimerId);
      oracleTimerId = setTimeout(() => { oracleTimerId = null; getApi()?.drawOracleCard?.(true); }, 320);
    });
    bindSanctuaryAction(quizBtn, "quiz");

    function syncActiveMobileLinks() {
      if (!mobileLinks.length || !trackedSections.length) return;
      const activeId = getActiveSectionId(trackedSections.map((s) => ({ id: s.id, top: s.getBoundingClientRect?.().top || 0 })), DEFAULT_SECTION_THRESHOLD);
      mobileLinks.forEach((link) => {
        const active = link.getAttribute("href") === activeId;
        link.classList?.toggle("is-active", active);
        active ? link.setAttribute("aria-current", "location") : link.removeAttribute("aria-current");
      });
    }

    bindSwipeContainer(document.querySelector("#member-modal .dossier"), () => byId("dossier-next-btn")?.click?.(), () => byId("dossier-prev-btn")?.click?.());
    bindSwipeContainer(document.querySelector("#stage-modal .stage-playbill"), () => byId("stage-modal-next-btn")?.click?.(), () => byId("stage-modal-prev-btn")?.click?.());

    document.querySelectorAll(".muses__filters, .salon__tabs, .stage-gallery__tabs, .sanctuary__nav").forEach((c) => c.addEventListener("click", (e) => {
      if (typeof window === "undefined" || window.innerWidth > MOBILE_BREAKPOINT_PX) return;
      const tab = e.target?.closest?.('button[role="tab"]');
      if (tab && (!c.contains || c.contains(tab))) scrollSafely(tab, { behavior: prefersReducedMotion() ? "auto" : "smooth", inline: "center", block: "nearest" });
    }));

    byId("era-index")?.addEventListener("click", (e) => {
      if (typeof window === "undefined" || window.innerWidth > MOBILE_BREAKPOINT_PX || !e.target?.closest?.(".era-row")) return;
      const tt = document.querySelector(".turntable-card");
      if (tt && (tt.getBoundingClientRect?.().top || 0) < 40) scrollSafely(tt, { behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
    });

    document.addEventListener("keydown", (e) => {
      if (!e || e.key !== "Escape" || isAnyModalOpen(document)) return;
      if (isDrawerOpen || mobileNav?.classList?.contains("is-open")) {
        e.preventDefault?.(); setDrawerOpen(false); toggle?.focus?.(); return;
      }
      if (byId("atelier-radio")?.classList?.contains("is-expanded")) { e.preventDefault?.(); closeRadioDrawer(); }
    });

    document.addEventListener("click", (e) => {
      const radio = byId("atelier-radio");
      if (!radio?.classList?.contains("is-expanded")) return;
      const t = e?.target;
      if (t && (t.closest ? (t.closest("#atelier-radio") || t.closest("#masthead-bgm-btn")) : (t === radio || radio.contains?.(t)))) return;
      closeRadioDrawer();
    });

    function syncBackToTop() {
      if (!backToTopBtn) return;
      const sy = typeof window !== "undefined" ? (window.scrollY ?? window.pageYOffset ?? docEl?.scrollTop ?? 0) : 0;
      backToTopBtn.hidden = !shouldShowBackToTop(sy, typeof window !== "undefined" ? window.innerHeight : 800);
    }

    backToTopBtn?.addEventListener("click", () => {
      if (typeof window === "undefined" || typeof window.scrollTo !== "function") return;
      try { window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" }); } catch { window.scrollTo(0, 0); }
    });

    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("scroll", () => { syncActiveMobileLinks(); syncBackToTop(); }, { passive: true });
      window.addEventListener("resize", () => {
        if (window.innerWidth > MOBILE_BREAKPOINT_PX && (isDrawerOpen || mobileNav?.classList?.contains("is-open"))) setDrawerOpen(false);
        syncActiveMobileLinks(); syncBackToTop();
      }, { passive: true });
    }

    syncActiveMobileLinks(); syncBackToTop();
    return { setDrawerOpen, syncActiveMobileLinks, syncBackToTop };
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initMobileUx);
    else initMobileUx();
  }

  const exportedApi = { detectHorizontalSwipe, shouldShowBackToTop, getActiveSectionId, isAnyModalOpen, initMobileUx };
  if (typeof window !== "undefined") window.ATELIER_MOBILE = exportedApi;
  if (typeof module !== "undefined" && module.exports) module.exports = exportedApi;
})();
