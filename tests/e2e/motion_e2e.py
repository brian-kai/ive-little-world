"""E2E guardrails for the Anime.js motion layer (scripts/motion/**).

Invoked from tests/e2e/test_site.py via ``run_motion_suite``. These are generic
contract checks that hold whatever the individual motion modules animate:

  a) no page/console errors; html.motion-ok + html.motion-ready; correct
     ATELIER_MOTION.page on /, /members/wonyoung (+ a client-side member
     switch) and /concerts at 1440x900 and 375x812 (touch);
  b) after scrolling every page end to end and waiting for the engine to idle,
     no pending entrance is left visible-but-hidden and no content element is
     transparent or keeps inline motion styles after its entrance settled;
  c) interruptions: ATELIER_MOTION.disable() mid-entrance, reduced motion
     switched on mid-entrance, a desktop -> mobile resize mid-entrance, a
     blocked motion entry module (preflight failsafe) and navigating away and
     back (plus a synthetic bfcache pageshow) never leave content hidden;
  d) prefers-reduced-motion from the start: nothing pending, nothing written;
  e) only GPU-friendly properties are written by motion (inline style and SVG
     attribute mutations are recorded from the very first byte; the legacy
     app's own writes are whitelisted per element);
  f) mobile: no non-passive touch/wheel listeners from the motion layer, no
     touch-action:none on html/body/main/section, touch scrolling works;
  g) CLS stays under budget (printed per page and viewport); member pages,
     whose hero shell in member.html mirrors the rendered hero, are held to a
     tighter one, with all six /members/<id> routes checked at desktop width
     and at 900x900, where the folio bar is close to its one-line limit, with
     member.html's static shell painted before member-page.js renders; the
     home page is also loaded at 1005 and 1010 px wide, where its folio bar
     is close to its one-line limit, with the clock set to D+3,000 and
     index.html's static day count painted before app.js writes the count;
  h) print media never shows pending or unrevealed content.

All waits are condition based (ATELIER_MOTION.whenIdle, wait_for_function).
"""

from __future__ import annotations

import re
import time
from typing import Callable

from playwright.sync_api import expect

DESKTOP = {"width": 1440, "height": 900}
TABLET = {"width": 900, "height": 900}
MOBILE = {"width": 375, "height": 812}
PAGES = [("/", "home"), ("/members/wonyoung", "member"), ("/concerts", "concerts")]
MEMBER_IDS = ["yujin", "gaeul", "rei", "wonyoung", "liz", "leeseo"]
CLS_BUDGET = 0.1
# The member hero shell (member.html) mirrors the hero member-page.js renders,
# so first paint -> render keeps CLS near 0. The largest remainder is ~0.006 at
# 1440x900 (/members/wonyoung: her name wraps onto a second line, which the
# shared shell cannot know before the page script runs).
MEMBER_CLS_BUDGET = 0.01
# How long the tablet member check holds back member-page.js, so member.html's
# static shell ("MONOGRAPH I", a fixed day count) always paints before the
# member renders: the worst case for shell -> render shifts, which a fast local
# load (render before first paint) would otherwise hide. At 900 px the folio bar
# used to wrap only once MONOGRAPH III/IV/VI was written (CLS 0.65). The home
# folio check holds back app.js the same way. Known exception, documented in
# README.md: from 784 to 791 px this worst case reaches 0.010-0.014 for rei,
# wonyoung and leeseo (the shell quote loses a line when Noto Serif TC loads,
# and their quotes are longer than the shell's).
SHELL_FIRST_DELAY_S = 0.3
# Home folio check: index.html paints a fixed day count ("D+1830 WITH DIVE"),
# then app.js writes the day's count. Near the bar's one-line limit the bar used
# to change between one and two lines on that update, at widths that depend on
# the date. D+3,000 is the widest count through D+3,700: on that day it happened
# from 1003 to 1013 px (CLS 0.71). 1005 and 1010 px fall on either side of the
# 927 px (content) switch in styles/main.css.
HOME_FOLIO_DATE = "2030-02-16T03:00:00Z"  # D+3,000 in Seoul
HOME_FOLIO_COUNT = "D+3,000 WITH DIVE"
HOME_FOLIO_WIDTHS = [1005, 1010]
SETTLE_TIMEOUT_MS = 7000  # > watchdog grace (2040 ms) + sweep cadence, with CPU headroom
FAILSAFE_MS = 4000  # scripts/motion-preflight.js
FAILSAFE_SLACK_MS = 750

# Recorders installed before any page script runs (context.add_init_script).
PROBE_INIT_JS = r"""
(() => {
  if (window.__motionE2E) return;
  const probe = { cls: 0, shifts: [], listeners: [], violations: [], motionWrites: 0, legacyWrites: 0 };
  const describe = (el) => {
    if (!el || el.nodeType !== 1) return String((el && el.nodeName) || el);
    const id = el.id ? '#' + el.id : '';
    const cls = Array.from(el.classList || []).slice(0, 2).map((c) => '.' + c).join('');
    return el.tagName.toLowerCase() + id + cls;
  };

  // (g) Cumulative layout shift, input-driven shifts excluded.
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue;
        probe.cls += e.value;
        if (probe.shifts.length < 12 && e.value > 0.001) {
          probe.shifts.push({ value: +e.value.toFixed(4), t: Math.round(e.startTime), nodes: (e.sources || []).slice(0, 2).map((s) => describe(s.node)) });
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch (err) { probe.clsError = String(err); }

  // (f) Scroll-blocking listener registrations made from the motion layer.
  const WATCHED = new Set(['touchstart', 'touchmove', 'wheel', 'mousewheel']);
  const originalAdd = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (WATCHED.has(type)) {
      const stack = String(new Error().stack || '');
      if (stack.includes('/scripts/motion/')) {
        const passive = typeof options === 'object' && options !== null && options.passive === true;
        probe.listeners.push({ type, passive, target: this === window ? 'window' : this === document ? 'document' : describe(this), at: stack.split('\n').slice(2, 4).join(' | ').trim() });
      }
    }
    return originalAdd.call(this, type, listener, options);
  };

  // (e) Inline style / SVG attribute writes. Motion may write transform & opacity
  // (+ will-change), SVG stroke-dash attributes; Anime.js itself also sets
  // pathLength / stroke-linecap (createDrawable) and touch-action, cursor,
  // pointer-events, z-index (createDraggable) as non-animated bookkeeping.
  const MOTION_PROPS = new Set(['opacity', 'transform', 'translate', 'scale', 'rotate', 'will-change']);
  const VENDOR_SETUP_PROPS = new Set(['touch-action', 'cursor', 'pointer-events', 'z-index', 'stroke-linecap']);
  const SVG_MOTION_ATTRS = new Set(['stroke-dashoffset', 'stroke-dasharray', 'pathLength']);
  // Legacy app writes (scripts/*.js), whitelisted per element.
  const LEGACY = [
    [(el) => el === document.body, /^(overflow(-x|-y)?|--member-(bg|accent|accent-soft))$/],
    [(el) => el.id === 'reading-progress' || el.id === 'member-reading-progress', /^width$/],
    [(el) => el.id === 'bias-indicator-dot', /^background-color$/],
    [(el) => el.id === 'dossier-visual', /^--(plate-bg|plate-accent|photo-pos)$/],
    [(el) => el.id === 'stage-modal-visual', /^--(stage-accent|stage-bg|photo-pos)$/],
    [(el) => el.id === 'vinyl-sleeve', /^--era-color$/],
    [(el) => el.id === 'vinyl-disc', /^--era-accent$/]
  ];
  const isLegacy = (el, prop) => LEGACY.some(([match, props]) => match(el) && props.test(prop));
  // Anime.js onScroll measures 100lvh with a throwaway <div> it appends to
  // <body> and removes in the same task: a measurement probe, not page content.
  const isVendorProbe = (el, prop) => prop === 'height' && el.tagName === 'DIV' && !el.isConnected
    && el.attributes.length === 1 && (el.getAttribute('style') || '').trim() === 'height: 100lvh;';
  const scratch = document.createElement('div');
  const parse = (text) => {
    scratch.style.cssText = text || '';
    const map = new Map();
    for (let i = 0; i < scratch.style.length; i += 1) {
      const prop = scratch.style[i];
      map.set(prop, scratch.style.getPropertyValue(prop));
    }
    return map;
  };
  const changedProps = (before, after) => {
    const a = parse(before);
    const b = parse(after);
    const props = new Set();
    for (const [k, v] of a) if (b.get(k) !== v) props.add(k);
    for (const k of b.keys()) if (!a.has(k)) props.add(k);
    return props;
  };
  const record = (el, prop, detail) => {
    if (isLegacy(el, prop)) { probe.legacyWrites += 1; return; }
    if (isVendorProbe(el, prop)) return;
    if (MOTION_PROPS.has(prop) || VENDOR_SETUP_PROPS.has(prop)) { probe.motionWrites += 1; return; }
    if (probe.violations.length < 40) probe.violations.push(describe(el) + ' ' + prop + (detail ? ' ' + detail : ''));
  };
  const SVG_WATCHED = ['d', 'points', 'x', 'y', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'viewBox', 'transform', 'opacity', 'fill', 'stroke', 'stroke-width', 'stroke-dashoffset', 'stroke-dasharray', 'pathLength'];
  new MutationObserver((records) => {
    const groups = new Map();
    for (const r of records) {
      const key = r.attributeName;
      if (!groups.has(r.target)) groups.set(r.target, new Map());
      const byAttr = groups.get(r.target);
      if (!byAttr.has(key)) byAttr.set(key, []);
      byAttr.get(key).push(r.oldValue);
    }
    for (const [el, byAttr] of groups) {
      for (const [attr, olds] of byAttr) {
        const values = [...olds, el.getAttribute(attr)];
        if (attr === 'style') {
          for (let i = 0; i + 1 < values.length; i += 1) {
            for (const prop of changedProps(values[i], values[i + 1])) record(el, prop, '');
          }
        } else if (el instanceof SVGElement) {
          if (SVG_MOTION_ATTRS.has(attr)) probe.motionWrites += 1;
          else if (probe.violations.length < 40) probe.violations.push(describe(el) + ' @' + attr);
        }
      }
    }
  }).observe(document, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['style', ...SVG_WATCHED] });

  // Shared page-side helpers.
  const PENDING = '[data-motion-enter]:not([data-motion-enter="done"])';
  const isHiddenStart = (el) => el.matches(PENDING) || (el.classList.contains('reveal') && !el.classList.contains('is-visible'));
  // Same notion of "deliberately not shown" as the guards watchdog.
  const concealed = (el) => {
    if (el.closest('[hidden], [inert]')) return true;
    if (getComputedStyle(el).visibility !== 'visible') return true;
    for (let n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) {
      if (isHiddenStart(n)) continue;
      if (parseFloat(getComputedStyle(n).opacity) < 0.01) return true;
    }
    return false;
  };
  const rendered = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const visiblePending = () => Array.from(document.querySelectorAll(PENDING)).filter((el) => rendered(el) && !concealed(el)).map(describe);
  const finiteCssRunning = () => document.getAnimations().filter((a) => {
    const timing = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : {};
    return a.playState === 'running' && timing.iterations !== Infinity;
  }).length;
  const staleWillChange = () => document.querySelectorAll('[data-motion-enter="done"][style*="will-change"]').length;

  const CONTENT = 'h1, h2, h3, h4, h5, h6, p, img, button, blockquote, figure, article, li, [class*="card"]';
  const identity = (t) => {
    if (!t || t === 'none') return true;
    try {
      const m = new DOMMatrixReadOnly(t);
      const linear = [m.m11 - 1, m.m12, m.m13, m.m14, m.m21, m.m22 - 1, m.m23, m.m24, m.m31, m.m32, m.m33 - 1, m.m34, m.m44 - 1];
      return linear.every((v) => Math.abs(v) < 1e-3) && Math.abs(m.m41) < 0.5 && Math.abs(m.m42) < 0.5 && Math.abs(m.m43) < 0.5;
    } catch (err) { return false; }
  };
  const audit = (viewportOnly) => {
    const out = { hidden: [], leftovers: [], visiblePending: visiblePending(), pendingTotal: document.querySelectorAll(PENDING).length, rescued: [] };
    for (const el of document.querySelectorAll('[data-motion-rescued]')) out.rescued.push(describe(el) + '=' + el.getAttribute('data-motion-rescued'));
    const main = document.querySelector('main');
    if (!main) return out;
    for (const el of main.querySelectorAll(CONTENT)) {
      if (el.closest('[hidden], [inert], [aria-hidden="true"]') || el.matches(':disabled, [aria-disabled="true"]')) continue;
      if (getComputedStyle(el).visibility !== 'visible' || !rendered(el)) continue;
      const r = el.getBoundingClientRect();
      if (viewportOnly && (r.bottom <= 0 || r.top >= innerHeight)) continue;
      let opacity = 1;
      let cause = null;
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
        const o = parseFloat(getComputedStyle(n).opacity);
        if (o < 0.99 && !cause) cause = n;
        opacity *= o;
      }
      if (opacity < 0.99) out.hidden.push(describe(el) + ' opacity=' + opacity.toFixed(2) + ' (from ' + describe(cause) + ')');
    }
    for (const el of main.querySelectorAll('[data-motion-enter="done"]')) {
      const s = el.style;
      const issues = [];
      if (s.opacity !== '' && parseFloat(s.opacity) < 0.99) issues.push('opacity:' + s.opacity);
      if (s.transform && !identity(s.transform)) issues.push('transform:' + s.transform);
      if (s.translate && !/^(none|0(px)?(\s+0(px)?){0,2})$/.test(s.translate.trim())) issues.push('translate:' + s.translate);
      if (s.scale && !/^(none|1(\s+1){0,2})$/.test(s.scale.trim())) issues.push('scale:' + s.scale);
      if (s.rotate && !/^(none|0(deg|rad|turn)?)$/.test(s.rotate.trim())) issues.push('rotate:' + s.rotate);
      if (s.willChange) issues.push('will-change:' + s.willChange);
      if (issues.length) out.leftovers.push(describe(el) + ' ' + issues.join(' '));
    }
    return out;
  };
  // Inline motion properties present in the static markup (e.g. index.html's
  // style="opacity:0.75" on #pass-era-preview), captured when parsing ends and
  // before any module script runs; only differences from it count as writes.
  const MOTION_INLINE = ['opacity', 'transform', 'translate', 'scale', 'rotate', 'will-change'];
  const motionInline = (el) => MOTION_INLINE.map((p) => p + ':' + el.style.getPropertyValue(p)).join(';');
  const staticInline = new Map();
  document.addEventListener('readystatechange', () => {
    if (document.readyState !== 'interactive') return;
    for (const el of document.querySelectorAll('[style]')) staticInline.set(el, motionInline(el));
  });
  const inlineMotionStyles = () => {
    const out = [];
    for (const el of document.querySelectorAll('[style]')) {
      const props = MOTION_INLINE.filter((p) => el.style.getPropertyValue(p) !== '');
      if (props.length && staticInline.get(el) !== motionInline(el)) out.push(describe(el) + ' ' + props.join(','));
    }
    return out;
  };
  window.__motionE2E = { probe, describe, visiblePending, finiteCssRunning, staleWillChange, audit, inlineMotionStyles };
})();
"""

FULL_SCROLL_JS = """async (stepRatio) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
    const step = Math.max(200, Math.round(innerHeight * stepRatio));
    let y = Math.round(scrollY);
    for (let i = 0; i < 600; i += 1) {
        const max = document.documentElement.scrollHeight - innerHeight;
        if (y >= max) break;
        y = Math.min(max, y + step);
        window.scrollTo({ top: y, behavior: 'instant' });
        await frame();
        await frame();
    }
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    await frame();
    await frame();
    return { scrollY: Math.round(scrollY), height: document.documentElement.scrollHeight };
}"""

# Engine idle, no visible pending entrance, no finite CSS transition running,
# no stale will-change. A 1px scroll nudge lets the guards sweep (scroll end).
SETTLED_JS = """async (timeout) => {
    const deadline = performance.now() + timeout;
    const motion = window.ATELIER_MOTION;
    const e2e = window.__motionE2E;
    if (motion) await motion.whenIdle({ timeout });
    window.scrollBy({ top: -1, behavior: 'instant' });
    window.scrollBy({ top: 1, behavior: 'instant' });
    while (performance.now() < deadline) {
        const idle = !motion || motion.isIdle();
        if (idle && e2e.visiblePending().length === 0 && e2e.finiteCssRunning() === 0 && e2e.staleWillChange() === 0) return { ok: true };
        await new Promise((resolve) => setTimeout(resolve, 60));
    }
    return { ok: false, idle: !motion || motion.isIdle(), visiblePending: e2e.visiblePending(), css: e2e.finiteCssRunning(), staleWillChange: e2e.staleWillChange() };
}"""

READY_JS = "() => document.documentElement.classList.contains('motion-ready') && !!window.ATELIER_MOTION"


def _log_pass(step: str) -> None:
    print(f"[PASS] {step}", flush=True)


def _html_classes(page) -> set[str]:
    return set(page.evaluate("() => Array.from(document.documentElement.classList)"))


def _wait_ready(page, expected_page: str, label: str) -> None:
    page.wait_for_function(READY_JS, timeout=8000)
    classes = _html_classes(page)
    assert "motion-ok" in classes and "motion-ready" in classes, f"{label}: expected motion-ok + motion-ready, got {sorted(classes)}"
    info = page.evaluate("() => ({ page: ATELIER_MOTION.page, enabled: ATELIER_MOTION.enabled, disabled: ATELIER_MOTION.disabled })")
    assert info == {"page": expected_page, "enabled": True, "disabled": False}, f"{label}: unexpected ATELIER_MOTION state {info}"


def _full_scroll(page, step_ratio: float = 0.85) -> dict:
    return page.evaluate(FULL_SCROLL_JS, step_ratio)


def _settle(page, label: str) -> None:
    # Park the pointer first: hover feedback springs back to rest (and drops
    # its inline transform) while we wait, instead of being caught mid-way.
    page.mouse.move(2, 2)
    result = page.evaluate(SETTLED_JS, SETTLE_TIMEOUT_MS)
    assert result.get("ok"), f"{label}: motion never settled: {result}"


def _audit(page, label: str, viewport_only: bool = False) -> dict:
    """Run after _settle (which parks the pointer, so no hover state is audited)."""
    report = page.evaluate("(viewportOnly) => window.__motionE2E.audit(viewportOnly)", viewport_only)
    assert not report["visiblePending"], f"{label}: pending entrances left visible-but-hidden: {report['visiblePending']}"
    assert not report["hidden"], f"{label}: transparent content elements: {report['hidden'][:12]}"
    assert not report["leftovers"], f"{label}: inline motion styles left after settle: {report['leftovers'][:12]}"
    return report


def _probe(page) -> dict:
    return page.evaluate(
        "() => { const p = window.__motionE2E.probe; return { cls: p.cls, shifts: p.shifts, listeners: p.listeners, violations: p.violations, motionWrites: p.motionWrites, legacyWrites: p.legacyWrites }; }"
    )


def _assert_gpu_only(probe: dict, label: str) -> None:
    assert not probe["violations"], f"{label}: motion wrote non-GPU properties (or an unlisted legacy write): {probe['violations']}"


def _assert_no_new_errors(page_errors: list[str], console_errors: list[str], marks: tuple[int, int], label: str) -> None:
    new_page = page_errors[marks[0]:]
    new_console = console_errors[marks[1]:]
    assert not new_page and not new_console, f"{label}: page errors {new_page} / console errors {new_console}"


def _check_page(page, path: str, expected: str, label: str, cls_report: list[str]) -> dict:
    """(a) boot state, (b) full scroll -> nothing stuck, (g) CLS budget."""
    _wait_ready(page, expected, label)
    _full_scroll(page)
    _settle(page, label)
    report = _audit(page, label)
    probe = _probe(page)
    cls = probe["cls"]
    budget = MEMBER_CLS_BUDGET if expected == "member" else CLS_BUDGET
    cls_report.append(f"{label} CLS={cls:.4f}")
    assert cls < budget, f"{label}: CLS {cls:.4f} >= {budget} (shifts: {probe['shifts']})"
    if report["rescued"]:
        print(f"[INFO] {label}: guards watchdog had to settle {len(report['rescued'])} element(s): {report['rescued'][:6]}", flush=True)
    return probe


def _shell_first(route) -> None:
    """Route handler: release a page script (member-page.js, app.js) only after the static HTML has painted."""
    time.sleep(SHELL_FIRST_DELAY_S)
    route.continue_()


def _new_context(browser, viewport: dict, mobile: bool = False, reduced: bool = False):
    kwargs = {"viewport": viewport, "reduced_motion": "reduce" if reduced else "no-preference"}
    if mobile:
        kwargs.update(is_mobile=True, has_touch=True, device_scale_factor=2)
    ctx = browser.new_context(**kwargs)
    ctx.add_init_script(PROBE_INIT_JS)
    return ctx


def run_motion_suite(
    browser,
    origin_url: str,
    attach_guards: Callable,
    page_errors: list[str],
    console_errors: list[str],
    failed_requests: list[str],
    bad_local_responses: list[str],
) -> None:
    started = time.monotonic()
    local_failed: list[str] = []
    cls_report: list[str] = []

    def open_page(ctx):
        pg = ctx.new_page()
        attach_guards(pg, page_errors, console_errors, local_failed, bad_local_responses)
        return pg

    # ------------------------------------------------------------------
    # M4(iv) started first (it needs >4 s of wall time): the motion entry
    # module is blocked, so the preflight failsafe must reveal everything.
    # ------------------------------------------------------------------
    fs_errors: list[str] = []
    fs_console: list[str] = []
    fs_failed: list[str] = []
    fs_bad: list[str] = []
    fs_ctx = _new_context(browser, DESKTOP)
    fs_ctx.add_init_script(
        """new MutationObserver(() => {
            const html = document.documentElement;
            if (html && html.classList.contains('motion-failsafe') && window.__failsafeAt === undefined) window.__failsafeAt = performance.now();
        }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });"""
    )
    fs_page = fs_ctx.new_page()
    attach_guards(fs_page, fs_errors, fs_console, fs_failed, fs_bad)
    fs_page.route("**/scripts/motion/index.js", lambda route: route.abort())
    fs_page.goto(f"{origin_url}/", wait_until="domcontentloaded")

    # ------------------------------------------------------------------
    # M1. Desktop 1440x900: boot state, full scroll, settle audit, CLS,
    #     a few interactions and the GPU-only write audit.
    # ------------------------------------------------------------------
    marks = (len(page_errors), len(console_errors))
    ctx = _new_context(browser, DESKTOP)
    for path, expected in PAGES:
        page = open_page(ctx)
        page.goto(f"{origin_url}{path}", wait_until="load")
        label = f"desktop {path}"
        _check_page(page, path, expected, label, cls_report)

        if expected == "home":
            card = page.locator("#muses .muse-card").first
            card.scroll_into_view_if_needed()
            card.hover()
            page.locator("#tab-letters").click()
            expect(page.locator("#letters-wall-grid")).to_be_visible()
            card.scroll_into_view_if_needed()
            card.click()
            expect(page.locator("#member-modal")).to_have_class(re.compile(r"\bis-open\b"))
            page.keyboard.press("Escape")
            expect(page.locator("#member-modal")).not_to_have_class(re.compile(r"\bis-open\b"))
        elif expected == "concerts":
            page.locator("#concert-grid .concert-card").first.scroll_into_view_if_needed()
            page.locator("#concert-grid .concert-card").first.hover()
            filters = page.locator("#concert-filters button[data-concert-filter]")
            filters.nth(1).click()
            filters.nth(0).click()
        else:
            page.evaluate("() => window.scrollTo({ top: 0, behavior: 'instant' })")
            page.locator('#member-switcher a[data-member-id="liz"]').click()
            expect(page).to_have_url(re.compile(r"/members/liz$"))
            expect(page.locator("#member-name-en")).to_contain_text("LIZ")
            assert page.evaluate("() => ATELIER_MOTION.page") == "member", "member switch must stay on the member page"
            _full_scroll(page)
            _settle(page, "desktop /members/liz (client-side switch)")
            _audit(page, "desktop /members/liz (client-side switch)")
        _settle(page, f"{label} after interactions")
        _audit(page, f"{label} after interactions", viewport_only=True)
        probe = _probe(page)
        _assert_gpu_only(probe, label)
        cls_report[-1] += f" motion-writes={probe['motionWrites']}"
        page.close()

    # Every other member monograph (direct load): each renders its own hero
    # over the same member.html shell, so each is held to MEMBER_CLS_BUDGET.
    for member_id in [m for m in MEMBER_IDS if f"/members/{m}" not in dict(PAGES)]:
        path = f"/members/{member_id}"
        label = f"desktop {path}"
        page = open_page(ctx)
        page.goto(f"{origin_url}{path}", wait_until="load")
        _assert_gpu_only(_check_page(page, path, "member", label, cls_report), label)
        page.close()
    ctx.close()
    _assert_no_new_errors(page_errors, console_errors, marks, "desktop motion pages")
    _log_pass(f"Motion desktop 1440x900: /, all {len(MEMBER_IDS)} /members/<id> (+ #member-switcher SPA switch to /members/liz), /concerts boot motion-ok/ready, settle fully after a full scroll, write GPU-only properties")

    # ------------------------------------------------------------------
    # M1b. Tablet 900x900 (single-column hero; the folio bar sits near its
    #      one-line limit): every member page, with the static shell painted
    #      before member-page.js renders, stays under MEMBER_CLS_BUDGET.
    # ------------------------------------------------------------------
    marks = (len(page_errors), len(console_errors))
    tctx = _new_context(browser, TABLET)
    for member_id in MEMBER_IDS:
        path = f"/members/{member_id}"
        label = f"tablet {path}"
        page = open_page(tctx)
        page.route("**/scripts/member-page.js", _shell_first)
        page.goto(f"{origin_url}{path}", wait_until="load")
        _assert_gpu_only(_check_page(page, path, "member", label, cls_report), label)
        page.close()
    tctx.close()
    _assert_no_new_errors(page_errors, console_errors, marks, "tablet member pages")
    _log_pass(f"Motion tablet 900x900: all {len(MEMBER_IDS)} /members/<id>, shell painted before member-page.js renders, stay under member CLS {MEMBER_CLS_BUDGET}")

    # ------------------------------------------------------------------
    # M1c. Home folio bar near its one-line limit: with the clock at D+3,000
    #      and index.html's static day count painted before app.js writes
    #      the count, / stays under CLS_BUDGET at 1005 and 1010 px.
    # ------------------------------------------------------------------
    marks = (len(page_errors), len(console_errors))
    for width in HOME_FOLIO_WIDTHS:
        hctx = _new_context(browser, {"width": width, "height": 900})
        hctx.clock.set_system_time(HOME_FOLIO_DATE)
        label = f"home folio {width}x900"
        page = open_page(hctx)
        page.route("**/scripts/app.js", _shell_first)
        page.goto(f"{origin_url}/", wait_until="load")
        _check_page(page, "/", "home", label, cls_report)
        counter = page.locator("#debut-day-counter").text_content()
        assert counter == HOME_FOLIO_COUNT, f"{label}: expected the clock at {HOME_FOLIO_COUNT!r}, counter reads {counter!r}"
        page.close()
        hctx.close()
    _assert_no_new_errors(page_errors, console_errors, marks, "home folio")
    _log_pass(f"Motion home folio {' and '.join(map(str, HOME_FOLIO_WIDTHS))} px at {HOME_FOLIO_COUNT}: static day count painted before app.js writes it, CLS under {CLS_BUDGET}")

    # ------------------------------------------------------------------
    # M2. Mobile 375x812 with touch: same audits + touch/scroll safety.
    # ------------------------------------------------------------------
    marks = (len(page_errors), len(console_errors))
    mctx = _new_context(browser, MOBILE, mobile=True)
    listeners: list[dict] = []
    for path, expected in PAGES:
        page = open_page(mctx)
        page.goto(f"{origin_url}{path}", wait_until="load")
        label = f"mobile {path}"
        if expected == "home":
            _wait_ready(page, expected, label)
            # Real touch drag through CDP (synthesizeScrollGesture's touch source is a
            # no-op in headless Chrome): scroll-blocking listeners would stop it.
            cdp = mctx.new_cdp_session(page)
            before = page.evaluate("() => scrollY")
            cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": 187, "y": 640}]})
            for step in range(1, 11):
                cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": 187, "y": 640 - step * 40}]})
            cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
            page.wait_for_function("(y) => scrollY > y + 100", arg=before, timeout=4000)
            cdp.detach()
            page.evaluate("() => window.scrollTo({ top: 0, behavior: 'instant' })")
        _check_page(page, path, expected, label, cls_report)
        if expected == "member":
            page.evaluate("() => window.scrollTo({ top: 0, behavior: 'instant' })")
            page.locator('#member-switcher a[data-member-id="rei"]').click()
            expect(page).to_have_url(re.compile(r"/members/rei$"))
            _full_scroll(page)
            _settle(page, "mobile /members/rei (client-side switch)")
            _audit(page, "mobile /members/rei (client-side switch)")
        touch_actions = page.evaluate(
            """() => Array.from(document.querySelectorAll('html, body, main, section'))
                .filter((el) => getComputedStyle(el).touchAction === 'none')
                .map((el) => window.__motionE2E.describe(el))"""
        )
        assert not touch_actions, f"{label}: touch-action:none on scroll containers {touch_actions}"
        probe = _probe(page)
        _assert_gpu_only(probe, label)
        listeners.extend(probe["listeners"])
        page.close()
    mctx.close()
    blocking = [item for item in listeners if not item["passive"]]
    assert not blocking, f"motion layer registered non-passive touch/wheel listeners: {blocking}"
    _assert_no_new_errors(page_errors, console_errors, marks, "mobile motion pages")
    _log_pass(f"Motion mobile 375x812 touch: pages settle after a full scroll, {len(listeners)} motion touch/wheel listener(s) all passive, no touch-action:none on html/body/main/section, CDP touch drag scrolls the page")

    # ------------------------------------------------------------------
    # M3. prefers-reduced-motion from the first paint.
    # ------------------------------------------------------------------
    marks = (len(page_errors), len(console_errors))
    rctx = _new_context(browser, DESKTOP, reduced=True)
    page = open_page(rctx)
    for path, expected in PAGES:
        label = f"reduced {path}"
        page.goto(f"{origin_url}{path}", wait_until="load")
        page.wait_for_function(READY_JS, timeout=8000)
        classes = _html_classes(page)
        assert "motion-reduce" in classes and "motion-ok" not in classes, f"{label}: expected motion-reduce without motion-ok, got {sorted(classes)}"
        state = page.evaluate("() => ({ page: ATELIER_MOTION.page, reduced: ATELIER_MOTION.reduced, enabled: ATELIER_MOTION.enabled, pending: ATELIER_MOTION.pending().length })")
        assert state == {"page": expected, "reduced": True, "enabled": False, "pending": 0}, f"{label}: {state}"
        page.evaluate("() => ATELIER_MOTION.whenIdle({ timeout: 3000 })")
        written = page.evaluate("() => window.__motionE2E.inlineMotionStyles()")
        assert not written, f"{label}: inline motion styles written under reduced motion: {written[:10]}"
        report = page.evaluate("() => window.__motionE2E.audit(false)")
        assert not report["hidden"] and not report["visiblePending"], f"{label}: hidden content under reduced motion: {report['hidden'][:8]} {report['visiblePending'][:8]}"
    page.close()
    rctx.close()
    _assert_no_new_errors(page_errors, console_errors, marks, "reduced-motion pages")
    _log_pass("Motion reduced-motion context: motion-reduce without motion-ok, zero pending, zero inline motion styles, all content visible on /, /members/wonyoung, /concerts")

    # ------------------------------------------------------------------
    # M4. Interruptions mid-entrance.
    # ------------------------------------------------------------------
    marks = (len(page_errors), len(console_errors))
    ictx = _new_context(browser, DESKTOP)

    # (i) Circuit breaker tripped ~100 ms after DOMContentLoaded.
    page = open_page(ictx)
    page.goto(f"{origin_url}/", wait_until="domcontentloaded")
    page.wait_for_function("() => !!window.ATELIER_MOTION", timeout=8000)
    page.wait_for_timeout(100)
    page.evaluate("() => ATELIER_MOTION.disable('e2e')")
    classes = _html_classes(page)
    assert "motion-off" in classes and "motion-ok" not in classes, f"disable(): expected motion-off, got {sorted(classes)}"
    assert page.evaluate("() => ATELIER_MOTION.disabled && ATELIER_MOTION.pending().length === 0"), "disable() must settle every pending element"
    _full_scroll(page)
    _settle(page, "disabled /")
    report = _audit(page, "disabled /")
    unrevealed = page.evaluate("() => document.querySelectorAll('.reveal:not(.is-visible)').length")
    assert unrevealed == 0, f"disabled /: {unrevealed} legacy .reveal blocks never revealed on scroll"
    assert not report["leftovers"]
    page.close()

    # (ii) prefers-reduced-motion switched on mid-entrance.
    page = open_page(ictx)
    page.goto(f"{origin_url}/members/wonyoung", wait_until="domcontentloaded")
    page.wait_for_function(READY_JS, timeout=8000)
    page.emulate_media(reduced_motion="reduce")
    page.wait_for_function("() => document.documentElement.classList.contains('motion-reduce') && !document.documentElement.classList.contains('motion-ok')", timeout=4000)
    # Settle before auditing, as everywhere else: the reduced-motion CSS gives every
    # element a 0.01 ms transition, and Chromium starts opacity transitions on the
    # compositor, so settled entrances read their from-value for a few frames
    # after the switch (engine idle alone is not enough).
    _settle(page, "reduced mid-entrance")
    assert page.evaluate("() => ATELIER_MOTION.pending().length") == 0, "reduced mid-entrance: pending elements remain"
    report = page.evaluate("() => window.__motionE2E.audit(false)")
    assert not report["hidden"] and not report["visiblePending"], f"reduced mid-entrance: hidden content {report['hidden'][:8]} {report['visiblePending'][:8]}"
    page.close()

    # (iii) Desktop -> mobile resize mid-entrance (every scope refreshes).
    page = open_page(ictx)
    page.goto(f"{origin_url}/", wait_until="domcontentloaded")
    page.wait_for_function(READY_JS, timeout=8000)
    page.set_viewport_size(MOBILE)
    _full_scroll(page)
    _settle(page, "resized / (1440 -> 375)")
    _audit(page, "resized / (1440 -> 375)")
    page.close()

    # (v) Navigate away mid-entrance, come back; then a synthetic bfcache pageshow.
    page = open_page(ictx)
    page.goto(f"{origin_url}/members/wonyoung", wait_until="domcontentloaded")
    page.wait_for_function(READY_JS, timeout=8000)
    page.goto(f"{origin_url}/concerts", wait_until="domcontentloaded")
    page.go_back(wait_until="load")
    page.wait_for_function(READY_JS, timeout=8000)
    nav_type = page.evaluate("() => (performance.getEntriesByType('navigation')[0] || {}).type || 'unknown'")
    still_armed = page.evaluate(
        """() => {
            dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
            return window.__motionE2E.visiblePending().length;
        }"""
    )
    in_view_pending = page.evaluate(
        """() => Array.from(document.querySelectorAll('[data-motion-enter]:not([data-motion-enter="done"])'))
            .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < innerHeight * 0.85; })
            .map((el) => window.__motionE2E.describe(el))"""
    )
    assert not in_view_pending, f"bfcache pageshow: in-view entrances not settled at once: {in_view_pending}"
    _full_scroll(page)
    _settle(page, "back navigation /members/wonyoung")
    _audit(page, "back navigation /members/wonyoung")
    page.close()

    # (h) Print media on a page whose entrances below the fold are still pending.
    page = open_page(ictx)
    page.goto(f"{origin_url}/", wait_until="load")
    page.wait_for_function(READY_JS, timeout=8000)
    page.emulate_media(media="print")
    page.wait_for_function("() => ATELIER_MOTION.pending().length === 0 && document.querySelectorAll('.reveal:not(.is-visible)').length === 0", timeout=4000)
    report = page.evaluate("() => window.__motionE2E.audit(false)")
    assert not report["hidden"], f"print: hidden content {report['hidden'][:10]}"
    page.emulate_media(media="screen")
    page.close()
    ictx.close()
    _assert_no_new_errors(page_errors, console_errors, marks, "interruption scenarios")

    # (iv) Failsafe page started at the beginning of the suite.
    fs_page.wait_for_function("() => document.documentElement.classList.contains('motion-failsafe')", timeout=10000)
    timing = fs_page.evaluate(
        """() => {
            const pre = performance.getEntriesByType('resource').find((e) => e.name.includes('/scripts/motion-preflight.js'));
            return { at: window.__failsafeAt, preflightEnd: pre ? pre.responseEnd : null, classes: Array.from(document.documentElement.classList), api: typeof window.ATELIER_MOTION };
        }"""
    )
    assert timing["api"] == "undefined", f"failsafe: motion core unexpectedly booted {timing}"
    assert "motion-ok" not in timing["classes"] and "motion-ready" not in timing["classes"], f"failsafe: {timing}"
    assert timing["at"] is not None and timing["preflightEnd"] is not None, f"failsafe timing unavailable: {timing}"
    elapsed = timing["at"] - timing["preflightEnd"]
    assert FAILSAFE_MS - 100 <= elapsed <= FAILSAFE_MS + FAILSAFE_SLACK_MS, f"failsafe fired {elapsed:.0f} ms after the preflight loaded (expected ~{FAILSAFE_MS} ms): {timing}"
    _full_scroll(fs_page)
    _settle(fs_page, "failsafe /")
    report = _audit(fs_page, "failsafe /")
    unrevealed = fs_page.evaluate("() => document.querySelectorAll('.reveal:not(.is-visible)').length")
    assert unrevealed == 0, f"failsafe /: {unrevealed} legacy .reveal blocks not revealed on scroll"
    fs_page.close()
    fs_ctx.close()
    blocked = [item for item in fs_failed if "/scripts/motion/index.js" not in item]
    noise = [msg for msg in fs_console if "Failed to load resource" not in msg]
    assert not fs_errors and not noise and not blocked and not fs_bad, f"failsafe page errors: {fs_errors} {noise} {blocked} {fs_bad}"
    _log_pass(
        f"Motion interruptions: disable() -> motion-off, reduced mid-entrance -> motion-reduce, 1440->375 resize, back navigation ({nav_type}) + bfcache pageshow (in-view entrances settled at once, {still_armed} below the fold still armed), print media, blocked entry module -> motion-failsafe {timing['at']:.0f} ms after navigation ({elapsed:.0f} ms after preflight); nothing left hidden, legacy .reveal intact"
    )

    real_failures = [item for item in local_failed if "ERR_ABORTED" not in item]
    assert not real_failures, f"motion suite failed requests: {real_failures}"
    print(f"[INFO] Motion CLS (budget < {CLS_BUDGET}, member pages < {MEMBER_CLS_BUDGET}): " + "; ".join(cls_report), flush=True)
    _log_pass(f"Motion CLS under {CLS_BUDGET} on every page and viewport, under {MEMBER_CLS_BUDGET} on member pages; motion E2E suite finished in {time.monotonic() - started:.1f}s")
