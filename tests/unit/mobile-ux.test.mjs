import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const require = createRequire(import.meta.url);

const mobileUx = require("../../scripts/mobile-ux.js");

const {
  detectHorizontalSwipe,
  shouldShowBackToTop,
  getActiveSectionId,
  isAnyModalOpen,
  initMobileUx
} = mobileUx;

function createClassList(initial = []) {
  const set = new Set(initial);
  return {
    add(...names) {
      names.forEach((n) => set.add(n));
    },
    remove(...names) {
      names.forEach((n) => set.delete(n));
    },
    contains(name) {
      return set.has(name);
    },
    toggle(name, force) {
      if (force === undefined) {
        if (set.has(name)) {
          set.delete(name);
          return false;
        }
        set.add(name);
        return true;
      }
      if (force) {
        set.add(name);
        return true;
      }
      set.delete(name);
      return false;
    }
  };
}

function createMockElement({
  id = "",
  classes = [],
  attrs = {},
  selectorMatches = [],
  rect = { top: 0 },
  containsFn = null
} = {}) {
  const listeners = new Map();
  const attrMap = new Map(Object.entries(attrs));
  if (id) attrMap.set("id", id);

  const el = {
    id,
    classList: createClassList(classes),
    dataset: {},
    style: {},
    hidden: false,
    textContent: "",
    focused: false,
    clickCount: 0,
    scrollCalls: [],
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(type, event = {}) {
      const evt = {
        target: el,
        preventDefaultCalled: false,
        preventDefault() {
          this.preventDefaultCalled = true;
        },
        ...event
      };
      const handlers = listeners.get(type) || [];
      handlers.forEach((fn) => fn(evt));
      return evt;
    },
    setAttribute(k, v) {
      attrMap.set(k, String(v));
    },
    getAttribute(k) {
      return attrMap.has(k) ? attrMap.get(k) : null;
    },
    hasAttribute(k) {
      return attrMap.has(k);
    },
    removeAttribute(k) {
      attrMap.delete(k);
    },
    focus() {
      el.focused = true;
    },
    click() {
      el.clickCount += 1;
      el.dispatchEvent("click", { target: el });
    },
    scrollIntoView(opts) {
      el.scrollCalls.push(opts && typeof opts === "object" ? { ...opts } : opts);
    },
    getBoundingClientRect() {
      return typeof rect === "function" ? rect() : rect;
    },
    closest(selector) {
      const tokens = selector.split(",").map((s) => s.trim());
      for (const token of tokens) {
        if (selectorMatches.includes(token)) return el;
        if (token.startsWith("#") && id && `#${id}` === token) return el;
        if (token.startsWith(".") && el.classList.contains(token.slice(1))) return el;
      }
      return null;
    },
    contains(other) {
      if (typeof containsFn === "function") return containsFn(other);
      return other === el;
    }
  };
  return el;
}

test("detectHorizontalSwipe recognizes valid left and right swipes", () => {
  assert.equal(detectHorizontalSwipe(240, 300, 140, 310, 220), "left");
  assert.equal(detectHorizontalSwipe(100, 300, 210, 290, 180), "right");
  // Exact boundaries: distance === 48, elapsed === 0 and 700
  assert.equal(detectHorizontalSwipe(100, 200, 52, 200, 0), "left");
  assert.equal(detectHorizontalSwipe(100, 200, 148, 200, 700), "right");
  // Diagonal still satisfying horizontal bias: |dx| = 70 >= 50 * 1.4 = 70
  assert.equal(detectHorizontalSwipe(100, 200, 170, 250, 300), "right");
});

test("detectHorizontalSwipe rejects short drags, slow drags, vertical scrolling, and invalid inputs", () => {
  // Short drags (< 48px)
  assert.equal(detectHorizontalSwipe(100, 200, 53, 200, 200), null);
  assert.equal(detectHorizontalSwipe(100, 200, 147, 200, 200), null);

  // Elapsed out of bounds (< 0 or > 700ms)
  assert.equal(detectHorizontalSwipe(200, 200, 100, 200, -1), null);
  assert.equal(detectHorizontalSwipe(200, 200, 100, 200, 701), null);

  // Vertical scrolling dominates (|dx| = 60 < |dy| * 1.4 = 70)
  assert.equal(detectHorizontalSwipe(100, 200, 160, 250, 250), null);
  assert.equal(detectHorizontalSwipe(200, 200, 120, 320, 250), null);

  // Custom options
  assert.equal(
    detectHorizontalSwipe(100, 200, 130, 200, 900, {
      minDistance: 30,
      maxElapsedMs: 1000
    }),
    "right"
  );
  assert.equal(
    detectHorizontalSwipe(100, 200, 160, 230, 200, { horizontalBias: 2.5 }),
    null
  );
  // Null options safely fall back to defaults
  assert.equal(detectHorizontalSwipe(200, 200, 100, 200, 250, null), "left");

  // Non-finite / non-numeric inputs
  assert.equal(detectHorizontalSwipe(NaN, 0, 100, 0, 200), null);
  assert.equal(detectHorizontalSwipe(0, Infinity, 100, 0, 200), null);
  assert.equal(detectHorizontalSwipe(0, 0, "100", 0, 200), null);
  assert.equal(detectHorizontalSwipe(0, 0, 100, 0, undefined), null);
  assert.equal(detectHorizontalSwipe(null, 0, 100, 0, 200), null);
});

test("shouldShowBackToTop evaluates scroll threshold and guards invalid inputs", () => {
  // 844 * 0.85 = 717.4
  assert.equal(shouldShowBackToTop(0, 844), false);
  assert.equal(shouldShowBackToTop(717, 844), false);
  assert.equal(shouldShowBackToTop(718, 844), true);

  // Short viewport clamps to min 480px
  assert.equal(shouldShowBackToTop(479, 400), false);
  assert.equal(shouldShowBackToTop(480, 400), true);

  // Tall viewport uses 85%
  assert.equal(shouldShowBackToTop(849, 1000), false);
  assert.equal(shouldShowBackToTop(850, 1000), true);

  // Invalid viewportHeight falls back to 800 (800 * 0.85 = 680)
  assert.equal(shouldShowBackToTop(679, undefined), false);
  assert.equal(shouldShowBackToTop(680, undefined), true);
  assert.equal(shouldShowBackToTop(680, 0), true);
  assert.equal(shouldShowBackToTop(680, -300), true);
  assert.equal(shouldShowBackToTop(679, NaN), false);

  // Invalid or negative scrollY returns false
  assert.equal(shouldShowBackToTop(-10, 844), false);
  assert.equal(shouldShowBackToTop(NaN, 844), false);
  assert.equal(shouldShowBackToTop(Infinity, 844), false);
  assert.equal(shouldShowBackToTop("900", 844), false);
  assert.equal(shouldShowBackToTop(null, 844), false);
  assert.equal(shouldShowBackToTop(undefined, 844), false);
});

test("getActiveSectionId resolves active anchor hash and handles edge cases", () => {
  assert.equal(getActiveSectionId([]), "");
  assert.equal(getActiveSectionId(null), "");
  assert.equal(getActiveSectionId(undefined), "");
  assert.equal(getActiveSectionId([null, { id: "", top: 10 }, { id: "cover", top: NaN }]), "");

  const sections = [
    { id: "cover", top: -450 },
    { id: "muses", top: -120 },
    { id: "salon", top: 140 },
    { id: "chronicle", top: 680 },
    { id: "sanctuary", top: 1400 }
  ];
  assert.equal(getActiveSectionId(sections), "#salon");
  assert.equal(getActiveSectionId(sections, 139), "#muses");
  assert.equal(getActiveSectionId(sections, 700), "#chronicle");

  // None <= threshold -> falls back to first valid section
  assert.equal(
    getActiveSectionId([
      { id: "cover", top: 220 },
      { id: "muses", top: 820 }
    ]),
    "#cover"
  );

  // Tolerates malformed items mixed with valid items
  assert.equal(
    getActiveSectionId([
      null,
      { id: "cover", top: -50 },
      { id: "bad", top: Infinity },
      { id: "muses", top: 100 }
    ]),
    "#muses"
  );
});

test("isAnyModalOpen checks #member-modal and #stage-modal safely", () => {
  const makeDoc = (memberOpen, stageOpen) => ({
    getElementById(id) {
      if (id === "member-modal") {
        return { classList: createClassList(memberOpen ? ["modal-backdrop", "is-open"] : ["modal-backdrop"]) };
      }
      if (id === "stage-modal") {
        return { classList: createClassList(stageOpen ? ["modal-backdrop", "is-open"] : ["modal-backdrop"]) };
      }
      return null;
    }
  });

  assert.equal(isAnyModalOpen(makeDoc(false, false)), false);
  assert.equal(isAnyModalOpen(makeDoc(true, false)), true);
  assert.equal(isAnyModalOpen(makeDoc(false, true)), true);
  assert.equal(isAnyModalOpen(makeDoc(true, true)), true);

  assert.equal(isAnyModalOpen({ getElementById: () => null }), false);
  assert.equal(isAnyModalOpen({ getElementById: () => ({}) }), false);
  assert.equal(isAnyModalOpen({}), false);
  assert.equal(isAnyModalOpen(null), false);
  assert.equal(isAnyModalOpen(undefined), false);
});

test("initMobileUx safely returns null in Node non-browser environment", () => {
  assert.equal(initMobileUx(), null);
});

test("initMobileUx binds drawer, modal swipes, tab centering, turntable auto-scroll, radio close, and back-to-top in mock DOM", () => {
  const code = fs.readFileSync(path.join(repoRoot, "scripts/mobile-ux.js"), "utf8");

  const docListeners = new Map();
  const winListeners = new Map();
  const timers = [];
  const apiCalls = [];
  const scrollToCalls = [];

  const toggleEl = createMockElement({ id: "mobile-menu-toggle" });
  const mobileNavEl = createMockElement({ id: "mobile-nav" });
  const backdropEl = createMockElement({ id: "mobile-nav-backdrop" });
  const oracleBtnEl = createMockElement({ id: "mobile-nav-oracle-btn" });
  const quizBtnEl = createMockElement({ id: "mobile-nav-quiz-btn" });
  const backToTopEl = createMockElement({ id: "mobile-back-to-top" });
  backToTopEl.hidden = true;

  const linkCover = createMockElement({
    classes: ["mobile-nav__link"],
    attrs: { href: "#cover" }
  });
  const linkMuses = createMockElement({
    classes: ["mobile-nav__link"],
    attrs: { href: "#muses" }
  });
  const secCover = createMockElement({ id: "cover", rect: { top: -200 } });
  let musesTop = 300;
  const secMuses = createMockElement({ id: "muses", rect: () => ({ top: musesTop }) });
  const sanctuaryEl = createMockElement({ id: "sanctuary" });

  const memberModalEl = createMockElement({ id: "member-modal" });
  const stageModalEl = createMockElement({ id: "stage-modal" });
  const dossierEl = createMockElement({ classes: ["dossier"] });
  const playbillEl = createMockElement({ classes: ["stage-playbill"] });
  const dossierPrevBtn = createMockElement({ id: "dossier-prev-btn" });
  const dossierNextBtn = createMockElement({ id: "dossier-next-btn" });
  const stagePrevBtn = createMockElement({ id: "stage-modal-prev-btn" });
  const stageNextBtn = createMockElement({ id: "stage-modal-next-btn" });

  const musesTabBtn = createMockElement({
    selectorMatches: ['button[role="tab"]']
  });
  const musesFiltersEl = createMockElement({
    classes: ["muses__filters"],
    containsFn: (el) => el === musesTabBtn
  });

  const eraRowEl = createMockElement({
    classes: ["era-row"],
    selectorMatches: [".era-row"]
  });
  const eraIndexEl = createMockElement({ id: "era-index" });
  const turntableCardEl = createMockElement({
    classes: ["turntable-card"],
    rect: { top: -180 }
  });

  const radioEl = createMockElement({ id: "atelier-radio", classes: ["atelier-radio"] });
  const radioCloseBtn = createMockElement({ id: "radio-close-btn" });

  const byId = new Map([
    ["mobile-menu-toggle", toggleEl],
    ["mobile-nav", mobileNavEl],
    ["mobile-nav-backdrop", backdropEl],
    ["mobile-nav-oracle-btn", oracleBtnEl],
    ["mobile-nav-quiz-btn", quizBtnEl],
    ["mobile-back-to-top", backToTopEl],
    ["cover", secCover],
    ["muses", secMuses],
    ["sanctuary", sanctuaryEl],
    ["member-modal", memberModalEl],
    ["stage-modal", stageModalEl],
    ["dossier-prev-btn", dossierPrevBtn],
    ["dossier-next-btn", dossierNextBtn],
    ["stage-modal-prev-btn", stagePrevBtn],
    ["stage-modal-next-btn", stageNextBtn],
    ["era-index", eraIndexEl],
    ["atelier-radio", radioEl],
    ["radio-close-btn", radioCloseBtn]
  ]);

  const doc = {
    readyState: "complete",
    documentElement: { dataset: {} },
    body: { style: {} },
    getElementById(id) {
      return byId.get(id) || null;
    },
    querySelector(sel) {
      if (sel === "#member-modal .dossier") return dossierEl;
      if (sel === "#stage-modal .stage-playbill") return playbillEl;
      if (sel === ".turntable-card") return turntableCardEl;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === ".mobile-nav__link") return [linkCover, linkMuses];
      if (sel.includes(".muses__filters")) return [musesFiltersEl];
      return [];
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    }
  };

  function dispatchDoc(type, evt) {
    (docListeners.get(type) || []).forEach((fn) => fn(evt));
  }

  let currentTime = 1000;
  class FakeDate extends Date {
    static now() {
      return currentTime;
    }
  }

  let reducedMotion = false;
  const win = {
    innerWidth: 390,
    innerHeight: 844,
    scrollY: 0,
    matchMedia: () => ({ matches: reducedMotion }),
    scrollTo(opts) {
      scrollToCalls.push(opts && typeof opts === "object" ? { ...opts } : opts);
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    ATELIER_API: {
      switchSanctuaryTab(tab) {
        apiCalls.push(["switchSanctuaryTab", tab]);
      },
      drawOracleCard(force) {
        apiCalls.push(["drawOracleCard", force]);
      },
      setRadioExpanded(expanded) {
        apiCalls.push(["setRadioExpanded", expanded]);
        radioEl.classList.toggle("is-expanded", Boolean(expanded));
      }
    }
  };

  const sandbox = {
    window: win,
    document: doc,
    Date: FakeDate,
    setTimeout(fn, ms) {
      timers.push({ fn, ms });
      return timers.length;
    },
    clearTimeout() {}
  };

  vm.runInNewContext(code, sandbox, { filename: "scripts/mobile-ux.js" });

  // Double-binding guard
  assert.equal(doc.documentElement.dataset.mobileUxBound, "true");
  assert.equal(win.ATELIER_MOBILE.initMobileUx(), null);

  // Initial state: cover is active, back-to-top is hidden
  assert.equal(linkCover.classList.contains("is-active"), true);
  assert.equal(linkMuses.classList.contains("is-active"), false);
  assert.equal(backToTopEl.hidden, true);

  // Drawer open & close via toggle button
  toggleEl.dispatchEvent("click");
  assert.equal(mobileNavEl.classList.contains("is-open"), true);
  assert.equal(backdropEl.classList.contains("is-open"), true);
  assert.equal(mobileNavEl.getAttribute("aria-hidden"), "false");
  assert.equal(toggleEl.getAttribute("aria-expanded"), "true");
  assert.equal(toggleEl.getAttribute("aria-label"), "關閉導覽選單");
  assert.equal(toggleEl.textContent, "✕");
  assert.equal(doc.body.style.overflow, "hidden");

  // Closing drawer while modal is open must preserve body overflow lock
  memberModalEl.classList.add("is-open");
  backdropEl.dispatchEvent("click");
  assert.equal(mobileNavEl.classList.contains("is-open"), false);
  assert.equal(doc.body.style.overflow, "hidden");

  // Re-open & close with no modal open restores body overflow and Escape focuses toggle
  memberModalEl.classList.remove("is-open");
  toggleEl.dispatchEvent("click");
  assert.equal(mobileNavEl.classList.contains("is-open"), true);
  dispatchDoc("keydown", { key: "Escape", preventDefault() {} });
  assert.equal(mobileNavEl.classList.contains("is-open"), false);
  assert.equal(doc.body.style.overflow, "");
  assert.equal(toggleEl.focused, true);

  // Resize above 768 closes drawer
  toggleEl.dispatchEvent("click");
  assert.equal(mobileNavEl.classList.contains("is-open"), true);
  win.innerWidth = 1024;
  (winListeners.get("resize") || []).forEach((fn) => fn());
  assert.equal(mobileNavEl.classList.contains("is-open"), false);
  win.innerWidth = 390;

  // Oracle & Quiz drawer shortcuts
  oracleBtnEl.dispatchEvent("click");
  assert.deepEqual(apiCalls[0], ["switchSanctuaryTab", "oracle"]);
  assert.equal(sanctuaryEl.scrollCalls.length, 1);
  assert.equal(timers[0].ms, 320);
  timers[0].fn();
  assert.deepEqual(apiCalls[1], ["drawOracleCard", true]);

  quizBtnEl.dispatchEvent("click");
  assert.deepEqual(apiCalls[2], ["switchSanctuaryTab", "quiz"]);
  assert.equal(sanctuaryEl.scrollCalls.length, 2);

  // Swipe left/right on member & stage modals
  currentTime = 2000;
  dossierEl.dispatchEvent("touchstart", {
    target: dossierEl,
    touches: [{ clientX: 250, clientY: 300 }]
  });
  currentTime = 2180;
  dossierEl.dispatchEvent("touchend", {
    changedTouches: [{ clientX: 120, clientY: 310 }]
  });
  assert.equal(dossierNextBtn.clickCount, 1);

  currentTime = 3000;
  playbillEl.dispatchEvent("touchstart", {
    target: playbillEl,
    touches: [{ clientX: 100, clientY: 300 }]
  });
  currentTime = 3180;
  playbillEl.dispatchEvent("touchend", {
    changedTouches: [{ clientX: 210, clientY: 305 }]
  });
  assert.equal(stagePrevBtn.clickCount, 1);

  // Ignored swipe on input/no-swipe target
  const noSwipeEl = createMockElement({ selectorMatches: ["[data-no-swipe]"] });
  currentTime = 4000;
  dossierEl.dispatchEvent("touchstart", {
    target: noSwipeEl,
    touches: [{ clientX: 250, clientY: 300 }]
  });
  currentTime = 4150;
  dossierEl.dispatchEvent("touchend", {
    changedTouches: [{ clientX: 100, clientY: 300 }]
  });
  assert.equal(dossierNextBtn.clickCount, 1);

  // Clicking a .mobile-nav__link closes the drawer
  toggleEl.dispatchEvent("click");
  assert.equal(mobileNavEl.classList.contains("is-open"), true);
  mobileNavEl.dispatchEvent("click", { target: linkMuses });
  assert.equal(mobileNavEl.classList.contains("is-open"), false);

  // touchcancel cancels an in-progress swipe
  currentTime = 4200;
  dossierEl.dispatchEvent("touchstart", {
    target: dossierEl,
    touches: [{ clientX: 250, clientY: 300 }]
  });
  dossierEl.dispatchEvent("touchcancel");
  currentTime = 4300;
  dossierEl.dispatchEvent("touchend", {
    changedTouches: [{ clientX: 100, clientY: 300 }]
  });
  assert.equal(dossierNextBtn.clickCount, 1);

  // Tab centering on mobile
  musesFiltersEl.dispatchEvent("click", { target: musesTabBtn });
  assert.deepEqual(musesTabBtn.scrollCalls[0], {
    behavior: "smooth",
    inline: "center",
    block: "nearest"
  });

  // Salon turntable auto-scroll on mobile
  eraIndexEl.dispatchEvent("click", { target: eraRowEl });
  assert.deepEqual(turntableCardEl.scrollCalls[0], {
    behavior: "smooth",
    block: "start"
  });

  // Radio Escape & outside tap close (ignores when modal open on Escape, and ignores taps inside radio)
  radioEl.classList.add("is-expanded");
  stageModalEl.classList.add("is-open");
  dispatchDoc("keydown", { key: "Escape", preventDefault() {} });
  assert.equal(radioEl.classList.contains("is-expanded"), true);

  stageModalEl.classList.remove("is-open");
  dispatchDoc("click", { target: radioEl });
  assert.equal(radioEl.classList.contains("is-expanded"), true);

  dispatchDoc("keydown", { key: "Escape", preventDefault() {} });
  assert.equal(radioEl.classList.contains("is-expanded"), false);

  radioEl.classList.add("is-expanded");
  dispatchDoc("click", { target: secMuses });
  assert.equal(radioEl.classList.contains("is-expanded"), false);

  // Fallback to #radio-close-btn when ATELIER_API.setRadioExpanded is absent
  delete win.ATELIER_API.setRadioExpanded;
  radioEl.classList.add("is-expanded");
  dispatchDoc("click", { target: secMuses });
  assert.equal(radioCloseBtn.clickCount, 1);

  // Back-to-top visibility + scroll spy + click (including reduced motion)
  musesTop = 80;
  win.scrollY = 900;
  (winListeners.get("scroll") || []).forEach((fn) => fn());
  assert.equal(linkMuses.classList.contains("is-active"), true);
  assert.equal(backToTopEl.hidden, false);

  backToTopEl.dispatchEvent("click");
  assert.deepEqual(scrollToCalls[0], { top: 0, behavior: "smooth" });

  reducedMotion = true;
  backToTopEl.dispatchEvent("click");
  assert.deepEqual(scrollToCalls[1], { top: 0, behavior: "auto" });
});
