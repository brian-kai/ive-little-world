/* ==========================================================================
   ATELIER IVE — Mobile UX Interaction Controller
   Pure Testable Helpers + Mobile Drawer, Swipe Modals, Tab Centering & Radio UX
   ========================================================================== */

(function () {
  "use strict";

  const MOBILE_BREAKPOINT_PX = 768;
  const DEFAULT_SWIPE_MIN_DISTANCE = 48;
  const DEFAULT_SWIPE_MAX_ELAPSED_MS = 700;
  const DEFAULT_SWIPE_HORIZONTAL_BIAS = 1.4;
  const DEFAULT_BACK_TO_TOP_MIN_PX = 480;
  const DEFAULT_BACK_TO_TOP_VIEWPORT_FALLBACK = 800;
  const DEFAULT_BACK_TO_TOP_RATIO = 0.85;
  const DEFAULT_SECTION_THRESHOLD = 140;

  /* --------------------------------------------------------------------------
     Pure / Testable Logic Functions
     -------------------------------------------------------------------------- */

  function detectHorizontalSwipe(
    startX,
    startY,
    endX,
    endY,
    elapsedMs,
    options = {}
  ) {
    if (
      !Number.isFinite(startX) ||
      !Number.isFinite(startY) ||
      !Number.isFinite(endX) ||
      !Number.isFinite(endY) ||
      !Number.isFinite(elapsedMs)
    ) {
      return null;
    }

    const opts = options && typeof options === "object" ? options : {};
    const minDistance =
      Number.isFinite(opts.minDistance) && opts.minDistance > 0
        ? opts.minDistance
        : DEFAULT_SWIPE_MIN_DISTANCE;
    const maxElapsedMs =
      Number.isFinite(opts.maxElapsedMs) && opts.maxElapsedMs >= 0
        ? opts.maxElapsedMs
        : DEFAULT_SWIPE_MAX_ELAPSED_MS;
    const horizontalBias =
      Number.isFinite(opts.horizontalBias) && opts.horizontalBias >= 0
        ? opts.horizontalBias
        : DEFAULT_SWIPE_HORIZONTAL_BIAS;

    if (elapsedMs < 0 || elapsedMs > maxElapsedMs) {
      return null;
    }

    const dx = endX - startX;
    const dy = endY - startY;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    if (absDx < minDistance) {
      return null;
    }

    if (absDx < absDy * horizontalBias) {
      return null;
    }

    if (dx <= -minDistance) return "left";
    if (dx >= minDistance) return "right";
    return null;
  }

  function shouldShowBackToTop(scrollY, viewportHeight) {
    if (!Number.isFinite(scrollY) || scrollY < 0) {
      return false;
    }
    const safeViewport =
      Number.isFinite(viewportHeight) && viewportHeight > 0
        ? viewportHeight
        : DEFAULT_BACK_TO_TOP_VIEWPORT_FALLBACK;
    const threshold = Math.max(
      DEFAULT_BACK_TO_TOP_MIN_PX,
      safeViewport * DEFAULT_BACK_TO_TOP_RATIO
    );
    return scrollY >= threshold;
  }

  function getActiveSectionId(
    sectionPositions,
    threshold = DEFAULT_SECTION_THRESHOLD
  ) {
    if (!Array.isArray(sectionPositions) || sectionPositions.length === 0) {
      return "";
    }

    const cutoff = Number.isFinite(threshold)
      ? threshold
      : DEFAULT_SECTION_THRESHOLD;
    let firstValidHash = "";
    let activeHash = "";

    for (let i = 0; i < sectionPositions.length; i += 1) {
      const item = sectionPositions[i];
      if (
        !item ||
        typeof item.id !== "string" ||
        !item.id.trim() ||
        !Number.isFinite(item.top)
      ) {
        continue;
      }

      const trimmed = item.id.trim();
      const hash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;

      if (!firstValidHash) {
        firstValidHash = hash;
      }
      if (item.top <= cutoff) {
        activeHash = hash;
      }
    }

    return activeHash || firstValidHash;
  }

  function isAnyModalOpen(doc) {
    const targetDoc =
      doc !== undefined
        ? doc
        : typeof document !== "undefined"
          ? document
          : null;

    if (!targetDoc || typeof targetDoc.getElementById !== "function") {
      return false;
    }

    const memberModal = targetDoc.getElementById("member-modal");
    const stageModal = targetDoc.getElementById("stage-modal");

    const memberOpen = Boolean(
      memberModal &&
        memberModal.classList &&
        typeof memberModal.classList.contains === "function" &&
        memberModal.classList.contains("is-open")
    );
    const stageOpen = Boolean(
      stageModal &&
        stageModal.classList &&
        typeof stageModal.classList.contains === "function" &&
        stageModal.classList.contains("is-open")
    );

    return memberOpen || stageOpen;
  }

  /* --------------------------------------------------------------------------
     DOM Helpers
     -------------------------------------------------------------------------- */

  function prefersReducedMotion() {
    return Boolean(
      typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function scrollIntoViewSafely(element, options) {
    if (!element || typeof element.scrollIntoView !== "function") return;
    try {
      element.scrollIntoView(options);
    } catch {
      // Ignore unsupported scrollIntoView options in legacy browsers
    }
  }

  function getAtelierApi() {
    if (typeof window === "undefined") return null;
    return window.ATELIER_API && typeof window.ATELIER_API === "object"
      ? window.ATELIER_API
      : null;
  }

  function bindSwipeContainer(container, onLeft, onRight) {
    if (!container || typeof container.addEventListener !== "function") {
      return;
    }

    let swipeStart = null;

    container.addEventListener(
      "touchstart",
      (e) => {
        if (!e || !e.touches || e.touches.length !== 1) {
          swipeStart = null;
          return;
        }

        const target = e.target;
        if (
          target &&
          typeof target.closest === "function" &&
          target.closest("input, textarea, select, [data-no-swipe]")
        ) {
          swipeStart = null;
          return;
        }

        const touch = e.touches[0];
        if (!touch) {
          swipeStart = null;
          return;
        }

        swipeStart = {
          x: touch.clientX,
          y: touch.clientY,
          t: Date.now()
        };
      },
      { passive: true }
    );

    container.addEventListener(
      "touchcancel",
      () => {
        swipeStart = null;
      },
      { passive: true }
    );

    container.addEventListener(
      "touchend",
      (e) => {
        if (!swipeStart || !e || !e.changedTouches || e.changedTouches.length === 0) {
          swipeStart = null;
          return;
        }

        const touch = e.changedTouches[0];
        const elapsedMs = Date.now() - swipeStart.t;
        const direction = touch
          ? detectHorizontalSwipe(
              swipeStart.x,
              swipeStart.y,
              touch.clientX,
              touch.clientY,
              elapsedMs
            )
          : null;

        swipeStart = null;

        if (direction === "left" && typeof onLeft === "function") {
          onLeft();
        } else if (direction === "right" && typeof onRight === "function") {
          onRight();
        }
      },
      { passive: true }
    );
  }

  function closeRadioDrawer() {
    const api = getAtelierApi();
    if (api && typeof api.setRadioExpanded === "function") {
      api.setRadioExpanded(false);
      return;
    }

    if (typeof document !== "undefined") {
      const closeBtn = document.getElementById("radio-close-btn");
      if (closeBtn && typeof closeBtn.click === "function") {
        closeBtn.click();
      }
    }
  }

  /* --------------------------------------------------------------------------
     Mobile UX Controller
     -------------------------------------------------------------------------- */

  function initMobileUx() {
    if (typeof document === "undefined") {
      return null;
    }

    const docEl = document.documentElement;
    if (docEl && docEl.dataset && docEl.dataset.mobileUxBound === "true") {
      return null;
    }
    if (docEl && docEl.dataset) {
      docEl.dataset.mobileUxBound = "true";
    }

    const toggle = document.getElementById("mobile-menu-toggle");
    const mobileNav = document.getElementById("mobile-nav");
    const backdrop = document.getElementById("mobile-nav-backdrop");
    const oracleBtn = document.getElementById("mobile-nav-oracle-btn");
    const quizBtn = document.getElementById("mobile-nav-quiz-btn");
    const backToTopBtn = document.getElementById("mobile-back-to-top");

    let isDrawerOpen = Boolean(
      mobileNav &&
        mobileNav.classList &&
        mobileNav.classList.contains("is-open")
    );
    let oracleTimerId = null;

    function setDrawerOpen(open) {
      const nextOpen = Boolean(open);
      isDrawerOpen = nextOpen;

      if (mobileNav) {
        if (mobileNav.classList) {
          mobileNav.classList.toggle("is-open", nextOpen);
        }
        mobileNav.setAttribute("aria-hidden", nextOpen ? "false" : "true");
      }

      if (backdrop && backdrop.classList) {
        backdrop.classList.toggle("is-open", nextOpen);
      }

      if (toggle) {
        toggle.setAttribute("aria-expanded", nextOpen ? "true" : "false");
        toggle.setAttribute(
          "aria-label",
          nextOpen ? "關閉導覽選單" : "展開導覽選單"
        );
        toggle.textContent = nextOpen ? "✕" : "☰";
      }

      if (document.body && document.body.style) {
        if (nextOpen) {
          document.body.style.overflow = "hidden";
        } else if (!isAnyModalOpen(document)) {
          document.body.style.overflow = "";
        }
      }
    }

    if (mobileNav && !mobileNav.hasAttribute("aria-hidden")) {
      mobileNav.setAttribute("aria-hidden", isDrawerOpen ? "false" : "true");
    }

    if (toggle) {
      toggle.addEventListener("click", () => {
        setDrawerOpen(!isDrawerOpen);
      });
    }

    if (backdrop) {
      backdrop.addEventListener("click", () => {
        setDrawerOpen(false);
      });
    }

    const mobileLinks = Array.from(
      document.querySelectorAll(".mobile-nav__link")
    );
    const trackedSections = [];
    const seenSectionIds = new Set();

    mobileLinks.forEach((link) => {
      const href = link.getAttribute("href") || "";
      if (!href.startsWith("#") || href.length < 2) return;
      const sectionId = href.slice(1);
      if (seenSectionIds.has(sectionId)) return;
      const sectionEl = document.getElementById(sectionId);
      if (sectionEl) {
        seenSectionIds.add(sectionId);
        trackedSections.push(sectionEl);
      }
    });

    if (mobileNav) {
      mobileNav.addEventListener("click", (e) => {
        const target = e.target;
        const link =
          target && typeof target.closest === "function"
            ? target.closest(".mobile-nav__link")
            : target &&
                target.classList &&
                target.classList.contains("mobile-nav__link")
              ? target
              : null;
        if (link) {
          setDrawerOpen(false);
        }
      });
    } else if (mobileLinks.length > 0) {
      mobileLinks.forEach((link) => {
        link.addEventListener("click", () => {
          setDrawerOpen(false);
        });
      });
    }

    if (oracleBtn) {
      oracleBtn.addEventListener("click", () => {
        setDrawerOpen(false);
        const api = getAtelierApi();
        if (api && typeof api.switchSanctuaryTab === "function") {
          api.switchSanctuaryTab("oracle");
        }
        const sanctuary = document.getElementById("sanctuary");
        if (sanctuary) {
          scrollIntoViewSafely(sanctuary, {
            behavior: prefersReducedMotion() ? "auto" : "smooth",
            block: "start"
          });
        }
        if (oracleTimerId !== null) {
          clearTimeout(oracleTimerId);
        }
        oracleTimerId = setTimeout(() => {
          oracleTimerId = null;
          const currentApi = getAtelierApi();
          if (currentApi && typeof currentApi.drawOracleCard === "function") {
            currentApi.drawOracleCard(true);
          }
        }, 320);
      });
    }

    if (quizBtn) {
      quizBtn.addEventListener("click", () => {
        setDrawerOpen(false);
        const api = getAtelierApi();
        if (api && typeof api.switchSanctuaryTab === "function") {
          api.switchSanctuaryTab("quiz");
        }
        const sanctuary = document.getElementById("sanctuary");
        if (sanctuary) {
          scrollIntoViewSafely(sanctuary, {
            behavior: prefersReducedMotion() ? "auto" : "smooth",
            block: "start"
          });
        }
      });
    }

    function syncActiveMobileLinks() {
      if (mobileLinks.length === 0 || trackedSections.length === 0) return;
      const positions = trackedSections.map((sec) => ({
        id: sec.id,
        top:
          typeof sec.getBoundingClientRect === "function"
            ? sec.getBoundingClientRect().top
            : 0
      }));
      const activeId = getActiveSectionId(positions, DEFAULT_SECTION_THRESHOLD);
      mobileLinks.forEach((link) => {
        const active = link.getAttribute("href") === activeId;
        if (link.classList) {
          link.classList.toggle("is-active", active);
        }
        if (active) {
          link.setAttribute("aria-current", "location");
        } else {
          link.removeAttribute("aria-current");
        }
      });
    }

    // B. Horizontal Touch Swipe Navigation on Modals
    bindSwipeContainer(
      document.querySelector("#member-modal .dossier"),
      () => {
        const nextBtn = document.getElementById("dossier-next-btn");
        if (nextBtn && typeof nextBtn.click === "function") nextBtn.click();
      },
      () => {
        const prevBtn = document.getElementById("dossier-prev-btn");
        if (prevBtn && typeof prevBtn.click === "function") prevBtn.click();
      }
    );

    bindSwipeContainer(
      document.querySelector("#stage-modal .stage-playbill"),
      () => {
        const nextBtn = document.getElementById("stage-modal-next-btn");
        if (nextBtn && typeof nextBtn.click === "function") nextBtn.click();
      },
      () => {
        const prevBtn = document.getElementById("stage-modal-prev-btn");
        if (prevBtn && typeof prevBtn.click === "function") prevBtn.click();
      }
    );

    // C. Mobile Horizontal Tab Auto-Centering
    const tabContainers = document.querySelectorAll(
      ".muses__filters, .salon__tabs, .stage-gallery__tabs, .sanctuary__nav"
    );
    tabContainers.forEach((container) => {
      container.addEventListener("click", (e) => {
        if (
          typeof window === "undefined" ||
          window.innerWidth > MOBILE_BREAKPOINT_PX
        ) {
          return;
        }
        const target = e.target;
        const tab =
          target && typeof target.closest === "function"
            ? target.closest('button[role="tab"]')
            : null;
        if (
          !tab ||
          (typeof container.contains === "function" && !container.contains(tab))
        ) {
          return;
        }
        scrollIntoViewSafely(tab, {
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          inline: "center",
          block: "nearest"
        });
      });
    });

    // D. Salon Mobile Turntable Auto-Scroll
    const eraIndex = document.getElementById("era-index");
    if (eraIndex) {
      eraIndex.addEventListener("click", (e) => {
        if (
          typeof window === "undefined" ||
          window.innerWidth > MOBILE_BREAKPOINT_PX
        ) {
          return;
        }
        const target = e.target;
        const row =
          target && typeof target.closest === "function"
            ? target.closest(".era-row")
            : null;
        if (!row) return;

        const turntableCard = document.querySelector(".turntable-card");
        if (
          turntableCard &&
          typeof turntableCard.getBoundingClientRect === "function" &&
          turntableCard.getBoundingClientRect().top < 40
        ) {
          scrollIntoViewSafely(turntableCard, {
            behavior: prefersReducedMotion() ? "auto" : "smooth",
            block: "start"
          });
        }
      });
    }

    // E. Escape Key & Outside Tap Close for Mobile Drawer and ATELIER RADIO
    document.addEventListener("keydown", (e) => {
      if (!e || e.key !== "Escape") return;

      if (isAnyModalOpen(document)) {
        return;
      }

      const navOpen =
        isDrawerOpen ||
        Boolean(
          mobileNav &&
            mobileNav.classList &&
            mobileNav.classList.contains("is-open")
        );
      if (navOpen) {
        if (typeof e.preventDefault === "function") e.preventDefault();
        setDrawerOpen(false);
        if (toggle && typeof toggle.focus === "function") {
          toggle.focus();
        }
        return;
      }

      const radio = document.getElementById("atelier-radio");
      if (
        radio &&
        radio.classList &&
        radio.classList.contains("is-expanded")
      ) {
        if (typeof e.preventDefault === "function") e.preventDefault();
        closeRadioDrawer();
      }
    });

    document.addEventListener("click", (e) => {
      const radio = document.getElementById("atelier-radio");
      if (
        !radio ||
        !radio.classList ||
        !radio.classList.contains("is-expanded")
      ) {
        return;
      }

      const target = e ? e.target : null;
      if (target) {
        if (typeof target.closest === "function") {
          if (
            target.closest("#atelier-radio") ||
            target.closest("#masthead-bgm-btn")
          ) {
            return;
          }
        } else if (
          target === radio ||
          (typeof radio.contains === "function" && radio.contains(target))
        ) {
          return;
        }
      }

      closeRadioDrawer();
    });

    // F. Floating Mobile Back-to-Top Pill & Viewport Sync
    function syncBackToTop() {
      if (!backToTopBtn) return;
      const scrollY =
        typeof window !== "undefined"
          ? window.scrollY ?? window.pageYOffset ?? docEl?.scrollTop ?? 0
          : 0;
      const viewportHeight =
        typeof window !== "undefined" ? window.innerHeight : 800;
      backToTopBtn.hidden = !shouldShowBackToTop(scrollY, viewportHeight);
    }

    if (backToTopBtn) {
      backToTopBtn.addEventListener("click", () => {
        if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
          const behavior = prefersReducedMotion() ? "auto" : "smooth";
          try {
            window.scrollTo({ top: 0, behavior });
          } catch {
            window.scrollTo(0, 0);
          }
        }
      });
    }

    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener(
        "scroll",
        () => {
          syncActiveMobileLinks();
          syncBackToTop();
        },
        { passive: true }
      );

      window.addEventListener(
        "resize",
        () => {
          if (window.innerWidth > MOBILE_BREAKPOINT_PX) {
            const navOpen =
              isDrawerOpen ||
              Boolean(
                mobileNav &&
                  mobileNav.classList &&
                  mobileNav.classList.contains("is-open")
              );
            if (navOpen) {
              setDrawerOpen(false);
            }
          }
          syncActiveMobileLinks();
          syncBackToTop();
        },
        { passive: true }
      );
    }

    syncActiveMobileLinks();
    syncBackToTop();

    return {
      setDrawerOpen,
      syncActiveMobileLinks,
      syncBackToTop
    };
  }

  /* --------------------------------------------------------------------------
     Auto-Boot (Browser Only) & Exports
     -------------------------------------------------------------------------- */

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initMobileUx);
    } else {
      initMobileUx();
    }
  }

  const exportedApi = {
    detectHorizontalSwipe,
    shouldShowBackToTop,
    getActiveSectionId,
    isAnyModalOpen,
    initMobileUx
  };

  if (typeof window !== "undefined") {
    window.ATELIER_MOBILE = exportedApi;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exportedApi;
  }
})();
