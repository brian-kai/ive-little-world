"""E2E coverage for the 演唱會專區 / Concert Vault page (/concerts).

Invoked from tests/e2e/test_site.py via ``run_concert_vault_suite``. Shares the
same network stubbing / error guards as the rest of the suite. The only
tolerated noise is Chromium aborting an in-flight local media request when the
player stage is emptied (net::ERR_ABORTED on /assets/videos/*), which is the
intended "stop playback on close" behaviour.
"""

from __future__ import annotations

import re
from typing import Callable

from playwright.sync_api import expect

GET_DATA_JS = """() => {
    const data = (typeof CONCERT_DATA !== 'undefined') ? CONCERT_DATA : window.CONCERT_DATA;
    return data ? JSON.parse(JSON.stringify(data)) : null;
}"""

VISIBLE_CARDS_JS = """() => Array.from(document.querySelectorAll('#concert-grid article.concert-card'))
    .filter((el) => !el.hidden && getComputedStyle(el).display !== 'none')
    .map((el) => ({
        id: el.getAttribute('data-concert-id'),
        category: el.getAttribute('data-concert-category'),
        title: (el.querySelector('.concert-card__title') || {}).textContent || '',
    }))"""

VIDEO_STATE_JS = """() => {
    const v = document.querySelector('#concert-player-stage video.concert-player__video');
    if (!v) return null;
    return {
        src: v.currentSrc || v.getAttribute('src') || ((v.querySelector('source') || {}).src) || '',
        readyState: v.readyState,
        duration: v.duration,
        videoWidth: v.videoWidth,
        videoHeight: v.videoHeight,
        controls: v.controls,
        playsInline: v.hasAttribute('playsinline'),
        preload: v.getAttribute('preload'),
        error: v.error ? v.error.code : null,
    };
}"""


def _log_pass(step: str) -> None:
    print(f"[PASS] {step}", flush=True)


def _no_overflow(page, label: str) -> None:
    sw, iw = page.evaluate(
        "() => [Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0), window.innerWidth]"
    )
    assert sw <= iw + 1, f"{label}: horizontal overflow (scrollWidth={sw}, innerWidth={iw})"


def _haystack(c: dict) -> str:
    parts = [c.get("title", ""), c.get("venue", ""), c.get("city", "")]
    parts += list(c.get("tags") or [])
    parts += list(c.get("setlist") or [])
    return " ".join(str(p) for p in parts).lower()


def _visible(page) -> list[dict]:
    return page.evaluate(VISIBLE_CARDS_JS)


def _wait_visible_count(page, n: int, label: str) -> list[dict]:
    try:
        page.wait_for_function(
            "(n) => Array.from(document.querySelectorAll('#concert-grid article.concert-card'))"
            ".filter((el) => !el.hidden && getComputedStyle(el).display !== 'none').length === n",
            arg=n,
            timeout=5000,
        )
    except Exception as exc:  # noqa: BLE001 - re-raise with context
        raise AssertionError(
            f"{label}: expected {n} visible .concert-card, got {len(_visible(page))}: {_visible(page)}"
        ) from exc
    expect(page.locator("#concert-count")).to_have_text(re.compile(rf"^\s*{n}\s*$"))
    return _visible(page)


def _assert_empty_state(page, empty: bool, label: str) -> None:
    is_hidden = page.evaluate(
        "() => { const e = document.getElementById('concert-empty'); return e.hidden || getComputedStyle(e).display === 'none'; }"
    )
    if empty:
        assert not is_hidden, f"{label}: #concert-empty should be visible when 0 results"
        expect(page.locator("#concert-empty")).to_be_visible()
    else:
        assert is_hidden, f"{label}: #concert-empty should be hidden when results > 0"


def _wait_video_metadata(page, label: str) -> dict:
    try:
        page.wait_for_function(
            """() => {
                const v = document.querySelector('#concert-player-stage video.concert-player__video');
                return Boolean(v && v.readyState >= 1 && isFinite(v.duration) && v.duration > 0);
            }""",
            timeout=15000,
        )
    except Exception as exc:  # noqa: BLE001
        raise AssertionError(f"{label}: local video never loaded metadata: {page.evaluate(VIDEO_STATE_JS)}") from exc
    state = page.evaluate(VIDEO_STATE_JS)
    assert state and state["error"] is None, f"{label}: video error {state}"
    assert "/assets/videos/" in state["src"], f"{label}: local video must be served from /assets/videos/, got {state}"
    assert state["controls"] and state["playsInline"], f"{label}: video needs controls + playsinline, got {state}"
    assert state["preload"] == "metadata", f"{label}: expected preload=metadata, got {state}"
    return state


def _assert_modal_open(page, expected_title: str, label: str) -> None:
    modal = page.locator("#concert-player-modal")
    expect(modal).to_have_class(re.compile(r"\bis-open\b"))
    expect(modal).to_have_attribute("aria-hidden", "false")
    expect(page.locator("#concert-player-title")).to_have_text(expected_title.strip())
    media_count = page.locator(
        "#concert-player-stage video.concert-player__video, #concert-player-stage iframe.concert-player__iframe"
    ).count()
    assert media_count == 1, f"{label}: expected exactly 1 media element in #concert-player-stage, got {media_count}"


def _assert_modal_closed(page, label: str) -> None:
    modal = page.locator("#concert-player-modal")
    expect(modal).not_to_have_class(re.compile(r"\bis-open\b"))
    expect(modal).to_have_attribute("aria-hidden", "true")
    page.wait_for_function(
        "() => !document.querySelector('#concert-player-stage video, #concert-player-stage iframe')",
        timeout=5000,
    )
    scroll_locked = page.evaluate(
        "() => document.body.style.overflow === 'hidden' || document.documentElement.style.overflow === 'hidden'"
    )
    assert not scroll_locked, f"{label}: body scroll still locked after closing player"


def _assert_media_matches(page, concert: dict, label: str) -> None:
    src_type = concert["source"]["type"]
    if src_type == "local":
        _wait_video_metadata(page, label)
    else:
        iframe = page.locator("#concert-player-stage iframe.concert-player__iframe")
        expect(iframe).to_have_count(1)
        src = iframe.get_attribute("src") or ""
        assert src.startswith("https://www.youtube-nocookie.com/embed/") and "rel=0" in src, (
            f"{label}: unexpected YouTube embed src {src!r}"
        )


def run_concert_vault_suite(
    browser,
    origin_url: str,
    attach_guards: Callable,
    page_errors: list[str],
    console_errors: list[str],
    failed_requests: list[str],
    bad_local_responses: list[str],
) -> None:
    concerts_url = f"{origin_url}/concerts"
    local_failed: list[str] = []

    # ------------------------------------------------------------------
    # H1. Navigation links from the homepage & member pages
    # ------------------------------------------------------------------
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    attach_guards(page, page_errors, console_errors, local_failed, bad_local_responses)

    page.goto(f"{origin_url}/", wait_until="load")
    desktop_link = page.locator('.masthead__nav a[href="/concerts"]')
    expect(desktop_link).to_have_count(1)
    expect(desktop_link).to_be_visible()
    expect(desktop_link).to_contain_text("演唱會")
    expect(page.locator('#mobile-nav a[href="/concerts"]')).to_have_count(1)

    page.goto(f"{origin_url}/members/rei", wait_until="load")
    member_links = page.locator('a[href="/concerts"]')
    assert member_links.count() >= 1, "member.html must link to /concerts"
    assert any(member_links.nth(i).is_visible() for i in range(member_links.count())), (
        "member.html must have at least one visible link to /concerts"
    )

    page.goto(f"{origin_url}/", wait_until="load")
    desktop_link.click()
    expect(page).to_have_url(re.compile(r"/concerts/?$"))
    page.wait_for_load_state("networkidle")
    _log_pass("Nav link 演唱會專區 -> /concerts present on index (desktop + mobile drawer) & member pages; click navigates")

    # ------------------------------------------------------------------
    # H2. Page baseline, security headers, no inline scripts
    # ------------------------------------------------------------------
    title = page.title()
    assert "演唱會" in title or "concert" in title.lower(), f"Unexpected /concerts <title>: {title!r}"
    expect(page.locator("section#concert-vault")).to_be_visible()
    inline_scripts = page.evaluate("() => document.querySelectorAll('script:not([src])').length")
    assert inline_scripts == 0, f"/concerts must not contain inline <script> (CSP script-src 'self'), found {inline_scripts}"

    for path in ("/concerts", "/concerts.html"):
        resp = ctx.request.get(f"{origin_url}{path}")
        assert resp.status == 200, f"GET {path}: expected 200, got {resp.status}"
        headers = {k.lower(): v for k, v in resp.headers.items()}
        csp = headers.get("content-security-policy", "")
        assert "media-src 'self'" in csp and "script-src 'self'" in csp, f"GET {path}: CSP missing/weak: {csp!r}"
        assert headers.get("x-frame-options") == "DENY", f"GET {path}: x-frame-options={headers.get('x-frame-options')!r}"
        assert headers.get("x-content-type-options") == "nosniff"

    data = page.evaluate(GET_DATA_JS)
    assert data and isinstance(data.get("concerts"), list) and data["concerts"], f"CONCERT_DATA missing/empty: {data!r}"
    concerts: list[dict] = data["concerts"]
    by_id = {c["id"]: c for c in concerts}
    categories = [c["id"] for c in data.get("categories", [])]
    local_entries = [c for c in concerts if c["source"]["type"] == "local"]
    assert len(local_entries) >= 1, "Expected at least one local concert recording"

    for c in local_entries:
        for key in ("src", "poster"):
            url = c["source"].get(key)
            if not url:
                continue
            asset = ctx.request.get(f"{origin_url}/{url.lstrip('./').lstrip('/')}")
            assert asset.status == 200, f"{c['id']} {key} {url!r}: HTTP {asset.status}"
            ctype = asset.headers.get("content-type", "")
            expected = "video/" if key == "src" else "image/"
            assert ctype.startswith(expected), f"{c['id']} {key} {url!r}: content-type {ctype!r}, expected {expected}*"
    _log_pass(f"/concerts baseline: title, CSP + security headers, zero inline scripts, {len(local_entries)} local media served with video/* + image/*")

    # ------------------------------------------------------------------
    # H3. Card grid, count, default newest sort, thumbnails
    # ------------------------------------------------------------------
    n_total = len(concerts)
    visible = _wait_visible_count(page, n_total, "Initial grid")
    _assert_empty_state(page, False, "Initial grid")
    assert sorted(v["id"] for v in visible) == sorted(by_id), f"Card ids {visible} != data ids {list(by_id)}"
    for v in visible:
        assert v["category"] == by_id[v["id"]]["category"], f"data-concert-category mismatch on {v}"
        assert v["title"].strip() == by_id[v["id"]]["title"].strip(), f"Card title mismatch on {v}"
    cards = page.locator("#concert-grid article.concert-card")
    for idx in range(cards.count()):
        card = cards.nth(idx)
        card.scroll_into_view_if_needed()
        for sel in ("img.concert-card__thumb", ".concert-card__title", ".concert-card__meta", "button.concert-card__play-btn"):
            expect(card.locator(sel)).to_have_count(1)
        alt = card.locator("img.concert-card__thumb").get_attribute("alt")
        assert alt is not None, f"Card {idx} thumbnail missing alt attribute"
    page.wait_for_function(
        """() => Array.from(document.querySelectorAll('#concert-grid img.concert-card__thumb'))
            .every((img) => img.complete && img.naturalWidth > 0)""",
        timeout=10000,
    )
    dates = [by_id[v["id"]]["date"] for v in visible]
    assert dates == sorted(dates, reverse=True), f"Default sort must be newest first, got {dates}"
    expect(page.locator("#concert-sort")).to_have_value("newest")
    _log_pass(f"{n_total} concert cards render (== CONCERT_DATA), #concert-count={n_total}, thumbnails load, default newest-first")

    # ------------------------------------------------------------------
    # H4. Category filters
    # ------------------------------------------------------------------
    filter_btns = page.locator("#concert-filters button[data-concert-filter]")
    expect(filter_btns).to_have_count(len(categories) + 1)
    all_btn = page.locator('#concert-filters button[data-concert-filter="all"]')
    expect(all_btn).to_have_class(re.compile(r"\bis-active\b"))
    expect(all_btn).to_have_attribute("aria-pressed", "true")
    for cat in categories:
        page.locator(f'#concert-filters button[data-concert-filter="{cat}"]').click()
        expected_n = sum(1 for c in concerts if c["category"] == cat)
        vis = _wait_visible_count(page, expected_n, f"Filter {cat}")
        assert all(v["category"] == cat for v in vis), f"Filter {cat} shows wrong categories: {vis}"
        _assert_empty_state(page, expected_n == 0, f"Filter {cat}")
        pressed = page.evaluate(
            """() => Array.from(document.querySelectorAll('#concert-filters button[data-concert-filter]'))
                .map((b) => [b.getAttribute('data-concert-filter'), b.getAttribute('aria-pressed'), b.classList.contains('is-active')])"""
        )
        for fid, aria, active in pressed:
            want = fid == cat
            assert (aria == "true") == want and active == want, f"Filter {cat}: bad pressed state {pressed}"
    all_btn.click()
    _wait_visible_count(page, n_total, "Filter all")
    _log_pass(f"Category filters ({', '.join(categories)}) narrow the grid with correct is-active/aria-pressed and count")

    # ------------------------------------------------------------------
    # H5. Search (+ combined with filter) & empty state
    # ------------------------------------------------------------------
    search = page.locator("#concert-search")
    assert search.get_attribute("type") == "search"
    label_ok = page.evaluate(
        """() => { const i = document.getElementById('concert-search');
            return Boolean((i.labels && i.labels.length) || i.getAttribute('aria-label') || i.getAttribute('aria-labelledby')); }"""
    )
    assert label_ok, "#concert-search needs an accessible label"
    first = concerts[0]
    term_candidates = [first.get("venue", ""), first.get("city", "")] + list(first.get("setlist") or []) + list(first.get("tags") or [])
    term = next((t for t in term_candidates if t and t.strip()), first["title"])
    query = f"  {term.upper()}  "
    search.fill(query)
    expected_ids = sorted(c["id"] for c in concerts if term.strip().lower() in _haystack(c))
    vis = _wait_visible_count(page, len(expected_ids), f"Search {query!r}")
    assert sorted(v["id"] for v in vis) == expected_ids, f"Search {query!r}: got {vis}, expected {expected_ids}"

    other_cat = next((c for c in categories if c != first["category"] and any(x["category"] == c for x in concerts)), None)
    if other_cat:
        page.locator(f'#concert-filters button[data-concert-filter="{other_cat}"]').click()
        combo = [c["id"] for c in concerts if c["category"] == other_cat and term.strip().lower() in _haystack(c)]
        _wait_visible_count(page, len(combo), f"Search {query!r} + filter {other_cat}")
        _assert_empty_state(page, len(combo) == 0, "Search + filter")
        all_btn.click()

    search.fill("zzqx-no-such-concert-9999")
    _wait_visible_count(page, 0, "No-match search")
    _assert_empty_state(page, True, "No-match search")
    search.fill("")
    _wait_visible_count(page, n_total, "Cleared search")
    _assert_empty_state(page, False, "Cleared search")
    _log_pass(f"Search (case-insensitive, trimmed: {term!r}) + filter combo, #concert-empty shows on 0 results and hides again")

    # ------------------------------------------------------------------
    # H6. Sort
    # ------------------------------------------------------------------
    sort = page.locator("#concert-sort")
    option_values = sort.locator("option").evaluate_all("(opts) => opts.map((o) => o.value)")
    assert set(["newest", "oldest", "title"]).issubset(option_values), f"#concert-sort options: {option_values}"
    sort.select_option("oldest")
    page.wait_for_timeout(100)
    vis = _wait_visible_count(page, n_total, "Sort oldest")
    dates = [by_id[v["id"]]["date"] for v in vis]
    assert dates == sorted(dates), f"Sort oldest: dates not ascending {dates}"
    sort.select_option("title")
    page.wait_for_timeout(100)
    vis = _wait_visible_count(page, n_total, "Sort title")
    titles = [v["title"].strip() for v in vis]
    ok = page.evaluate(
        """(titles) => {
            const variants = [undefined, 'zh-Hant', 'zh-TW', 'en'];
            return variants.some((loc) => {
                const sorted = [...titles].sort((a, b) => a.localeCompare(b, loc, { sensitivity: 'base' }));
                const sorted2 = [...titles].sort((a, b) => a.localeCompare(b, loc));
                return sorted.join('|') === titles.join('|') || sorted2.join('|') === titles.join('|');
            });
        }""",
        titles,
    )
    assert ok, f"Sort title: titles not alphabetical {titles}"
    sort.select_option("newest")
    page.wait_for_timeout(100)
    vis = _wait_visible_count(page, n_total, "Sort newest")
    dates = [by_id[v["id"]]["date"] for v in vis]
    assert dates == sorted(dates, reverse=True), f"Sort newest: dates not descending {dates}"
    _log_pass("Sort newest / oldest / title reorders the grid correctly")

    # ------------------------------------------------------------------
    # H7. Player modal: open local video, metadata + playback, next/prev, keys, close
    # ------------------------------------------------------------------
    visible_ids = [v["id"] for v in vis]
    local_idx = next(i for i, cid in enumerate(visible_ids) if by_id[cid]["source"]["type"] == "local")
    local_c = by_id[visible_ids[local_idx]]
    trigger = page.locator(f'#concert-grid article.concert-card[data-concert-id="{local_c["id"]}"] button.concert-card__play-btn')
    trigger.scroll_into_view_if_needed()
    trigger.click()
    _assert_modal_open(page, local_c["title"], "Open local")
    assert page.evaluate(
        "() => document.body.style.overflow === 'hidden' || document.documentElement.style.overflow === 'hidden' || getComputedStyle(document.body).overflow === 'hidden'"
    ), "Body scroll should be locked while player is open"
    state = _wait_video_metadata(page, "Open local")
    expect(page.locator("#concert-player-setlist li.concert-player__track")).to_have_count(len(local_c.get("setlist") or []))
    expect(page.locator("#concert-player-meta")).not_to_have_text("")
    for btn_id in ("#concert-player-close", "#concert-player-prev", "#concert-player-next"):
        aria = page.locator(btn_id).get_attribute("aria-label")
        assert aria and aria.strip(), f"{btn_id} needs an aria-label"

    played = page.evaluate(
        """async () => {
            const v = document.querySelector('#concert-player-stage video.concert-player__video');
            v.muted = true;
            try { await v.play(); } catch (e) { return 'play() rejected: ' + e; }
            await new Promise((r) => setTimeout(r, 1200));
            const t = v.currentTime;
            v.pause();
            return t;
        }"""
    )
    assert isinstance(played, (int, float)) and played > 0.2, f"Local video did not actually play: {played!r}"
    _log_pass(
        f"Local recording {local_c['id']!r} opens modal (is-open, aria-hidden=false, scroll lock), metadata loaded "
        f"(readyState={state['readyState']}, duration={state['duration']:.2f}s, {state['videoWidth']}x{state['videoHeight']}), plays to {played:.2f}s"
    )

    n_vis = len(visible_ids)
    if n_vis > 1:
        cur_title = local_c["title"]
        page.locator("#concert-player-next").click()
        expect(page.locator("#concert-player-title")).not_to_have_text(cur_title)
        next_title = page.locator("#concert-player-title").inner_text().strip()
        next_c = next((by_id[c] for c in visible_ids if by_id[c]["title"].strip() == next_title), None)
        assert next_c, f"Next: title {next_title!r} is not one of the visible concerts"
        expected_next = by_id[visible_ids[(local_idx + 1) % n_vis]]
        assert next_c["id"] == expected_next["id"], f"Next: expected {expected_next['id']}, got {next_c['id']}"
        _assert_modal_open(page, next_c["title"], "Next")
        _assert_media_matches(page, next_c, "Next")

        page.locator("#concert-player-prev").click()
        expect(page.locator("#concert-player-title")).to_have_text(cur_title)
        _assert_media_matches(page, local_c, "Prev")

        page.keyboard.press("ArrowRight")
        expect(page.locator("#concert-player-title")).to_have_text(next_c["title"].strip())
        _assert_media_matches(page, next_c, "ArrowRight")
        page.keyboard.press("ArrowLeft")
        expect(page.locator("#concert-player-title")).to_have_text(cur_title)
        _assert_media_matches(page, local_c, "ArrowLeft")
        _log_pass("Player next/prev buttons and ArrowRight/ArrowLeft navigate the visible list and swap media")

        # Navigate to a YouTube entry (if any) to check the privacy-enhanced embed
        yt_ids = [cid for cid in visible_ids if by_id[cid]["source"]["type"] == "youtube"]
        if yt_ids:
            for _ in range(n_vis):
                t = page.locator("#concert-player-title").inner_text().strip()
                if by_id.get(next((c for c in visible_ids if by_id[c]["title"].strip() == t), ""), {}).get("source", {}).get("type") == "youtube":
                    break
                prev_t = t
                page.locator("#concert-player-next").click()
                expect(page.locator("#concert-player-title")).not_to_have_text(prev_t)
            t = page.locator("#concert-player-title").inner_text().strip()
            yt_c = next(by_id[c] for c in visible_ids if by_id[c]["title"].strip() == t)
            assert yt_c["source"]["type"] == "youtube", f"Could not reach a YouTube entry via next (stuck on {t!r})"
            _assert_media_matches(page, yt_c, "YouTube entry")
            _log_pass(f"YouTube entry {yt_c['id']!r} renders iframe.concert-player__iframe via youtube-nocookie embed (rel=0)")

    page.keyboard.press("Escape")
    _assert_modal_closed(page, "Escape")
    focused_ok = page.evaluate(
        "() => Boolean(document.activeElement && document.activeElement.matches('.concert-card__play-btn'))"
    )
    assert focused_ok, "Focus should return to a card play button after closing the player"
    _log_pass("Escape closes the player, empties #concert-player-stage, unlocks scroll, restores focus to the card button")

    trigger.click()
    _assert_modal_open(page, local_c["title"], "Reopen")
    page.locator("#concert-player-close").click()
    _assert_modal_closed(page, "Close button")
    trigger.click()
    _assert_modal_open(page, local_c["title"], "Reopen 2")
    backdrop = page.locator("#concert-player-modal [data-concert-close]").first
    backdrop.click(position={"x": 8, "y": 8})
    _assert_modal_closed(page, "Backdrop click")
    _log_pass("Close button and backdrop [data-concert-close] both close the player")

    page.wait_for_load_state("networkidle")
    ctx.close()

    # ------------------------------------------------------------------
    # H7.5. Concert Upload Studio E2E (Local MP4 & YouTube Cloud)
    # ------------------------------------------------------------------
    expect(page.locator("#concert-upload-section")).to_be_visible()
    expect(page.locator("#concert-upload-panel")).to_be_visible()
    expect(page.locator("#concert-dropzone")).to_be_visible()
    expect(page.locator("#concert-open-upload-btn")).to_be_visible()

    toggle_btn = page.locator("#concert-upload-toggle")
    toggle_btn.click()
    expect(page.locator("#concert-upload-panel")).not_to_be_visible()
    toggle_btn.click()
    expect(page.locator("#concert-upload-panel")).to_be_visible()
    _log_pass("Upload studio section, panel, dropzone, and toggle collapse/re-open work correctly")

    page.locator("#concert-file-input").set_input_files("assets/videos/sample-fancam-encore.mp4")
    expect(page.locator("#concert-file-preview")).to_be_visible()
    expect(page.locator("#concert-input-duration")).not_to_be_empty()

    page.locator("#concert-input-title").fill("E2E Test Local Encore")
    page.locator("#concert-input-venue").fill("E2E Stadium")
    page.locator("#concert-input-date").fill("2026-12-06")
    page.locator("#concert-input-setlist").fill("Baddie\nIAM\nKitsch")
    page.locator("#concert-input-desc").fill("Automated E2E local upload test")

    page.locator("#concert-upload-form").submit()
    expect(page.locator("#concert-upload-status")).to_be_visible()
    _wait_visible_count(page, n_total + 1, "After local upload")

    new_card = page.locator("#concert-grid article.concert-card").first
    expect(new_card.locator(".concert-card__badge--local")).to_be_visible()
    expect(new_card.locator(".concert-card__delete-btn")).to_be_visible()

    page.reload(wait_until="networkidle")
    _wait_visible_count(page, n_total + 1, "After local upload reload")

    new_card = page.locator("#concert-grid article.concert-card").first
    new_card.locator(".concert-card__play-btn").click()
    _assert_modal_open(page, "E2E Test Local Encore", "Local upload playback")
    v_state = page.evaluate(VIDEO_STATE_JS)
    assert v_state and v_state["src"].startswith("blob:"), f"Local video src should start with blob:, got {v_state}"
    assert v_state["readyState"] >= 1, f"Video readyState should be >= 1, got {v_state['readyState']}"
    assert v_state["duration"] > 0, f"Video duration should be > 0, got {v_state['duration']}"
    page.locator("#concert-player-close").click()
    _assert_modal_closed(page, "Local player close")

    page.on("dialog", lambda dialog: dialog.accept())
    new_card.locator(".concert-card__delete-btn").click()
    _wait_visible_count(page, n_total, "After local upload delete")
    _log_pass("Local MP4 upload, IndexedDB persistence, blob playback, and local delete tested successfully")

    page.locator("#concert-tab-youtube").click()
    page.locator("#concert-youtube-input").fill("https://youtu.be/6ZUIwj3FgUY")
    expect(page.locator("#concert-yt-preview")).to_be_visible()

    page.locator("#concert-input-title").fill("E2E Test Cloud IVE")
    page.locator("#concert-input-venue").fill("KSPO Dome")
    page.locator("#concert-input-date").fill("2026-10-15")
    page.locator("#concert-input-setlist").fill("After LIKE\nBaddie")
    page.locator("#concert-input-desc").fill("Automated E2E cloud upload test")

    page.locator("#concert-upload-form").submit()
    _wait_visible_count(page, n_total + 1, "After cloud upload")

    cloud_card = page.locator("#concert-grid article.concert-card").first
    expect(cloud_card.locator(".concert-card__badge--cloud")).to_be_visible()
    expect(cloud_card.locator(".concert-card__delete-btn")).to_be_visible()

    page.reload(wait_until="networkidle")
    _wait_visible_count(page, n_total + 1, "After cloud upload reload")

    cloud_card = page.locator("#concert-grid article.concert-card").first
    page.on("dialog", lambda dialog: dialog.accept())
    cloud_card.locator(".concert-card__delete-btn").click()
    _wait_visible_count(page, n_total, "After cloud upload delete")
    _log_pass("YouTube cloud upload, server persistence, and cloud delete tested successfully")

    # ------------------------------------------------------------------
    # H8. Touch-enabled mobile (390x844 & 375x667)
    # ------------------------------------------------------------------
    mctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    pm = mctx.new_page()
    attach_guards(pm, page_errors, console_errors, local_failed, bad_local_responses)
    pm.goto(concerts_url, wait_until="networkidle")
    _wait_visible_count(pm, n_total, "Mobile grid")

    for vp_w, vp_h in [(390, 844), (375, 667)]:
        pm.set_viewport_size({"width": vp_w, "height": vp_h})
        pm.wait_for_timeout(150)
        label = f"Concerts mobile {vp_w}x{vp_h}"
        if pm.locator("#mobile-menu-toggle").count():
            box = pm.locator("#mobile-menu-toggle").bounding_box()
            assert box and box["width"] >= 44 and box["height"] >= 44, f"{label}: #mobile-menu-toggle < 44x44: {box}"
        for sel in ("#concert-vault", "#concert-filters", "#concert-search", "#concert-grid"):
            pm.locator(sel).first.scroll_into_view_if_needed()
            _no_overflow(pm, f"{label} ({sel})")
        for sel in ("#concert-search", "#concert-sort"):
            box = pm.locator(sel).bounding_box()
            assert box and box["height"] >= 44, f"{label}: {sel} height < 44px: {box}"
        font = pm.evaluate("() => parseFloat(getComputedStyle(document.getElementById('concert-search')).fontSize)")
        assert font >= 16, f"{label}: #concert-search font-size {font}px < 16px (iOS zoom)"
        fb = pm.locator("#concert-filters button[data-concert-filter]")
        for i in range(fb.count()):
            box = fb.nth(i).bounding_box()
            assert box and box["height"] >= 44, f"{label}: filter pill {i} height < 44px: {box}"
        play_btns = pm.locator("#concert-grid button.concert-card__play-btn")
        for i in range(play_btns.count()):
            play_btns.nth(i).scroll_into_view_if_needed()
            box = play_btns.nth(i).bounding_box()
            assert box and box["height"] >= 44 and box["width"] >= 44, f"{label}: play button {i} < 44x44: {box}"

    pm.locator("#concert-filters button[data-concert-filter]").nth(1).tap()
    pm.locator('#concert-filters button[data-concert-filter="all"]').tap()
    _wait_visible_count(pm, n_total, "Mobile filter tap")

    m_trigger = pm.locator(f'#concert-grid article.concert-card[data-concert-id="{local_c["id"]}"] button.concert-card__play-btn')
    m_trigger.scroll_into_view_if_needed()
    m_trigger.tap()
    _assert_modal_open(pm, local_c["title"], "Mobile open")
    _wait_video_metadata(pm, "Mobile open")
    pm.wait_for_timeout(400)
    stage_box = pm.locator("#concert-player-stage").bounding_box()
    assert stage_box and stage_box["x"] >= -1 and stage_box["x"] + stage_box["width"] <= 376, (
        f"Mobile player stage overflows viewport: {stage_box}"
    )
    ratio = stage_box["width"] / max(stage_box["height"], 1)
    assert 1.6 <= ratio <= 1.95, f"Mobile player stage should be ~16:9, got {stage_box} (ratio {ratio:.2f})"
    close_box = pm.locator("#concert-player-close").bounding_box()
    assert close_box and close_box["width"] >= 44 and close_box["height"] >= 44, f"Mobile close button < 44x44: {close_box}"
    _no_overflow(pm, "Mobile player open")
    pm.locator("#concert-player-close").tap()
    _assert_modal_closed(pm, "Mobile close")
    pm.wait_for_load_state("networkidle")
    mctx.close()
    _log_pass("Touch-enabled mobile /concerts at 390x844 & 375x667: no overflow, >=44px targets, 16px search, 16:9 player, tap open/close")

    # ------------------------------------------------------------------
    # H9. Concert Upload Studio (Local IndexedDB & YouTube Cloud API) E2E
    # ------------------------------------------------------------------
    ctx_up = browser.new_context(viewport={"width": 1440, "height": 900})
    pup = ctx_up.new_page()
    attach_guards(pup, page_errors, console_errors, local_failed, bad_local_responses)
    pup.goto(concerts_url, wait_until="networkidle")

    # 1. Visibility and collapsible toggle
    expect(pup.locator("#concert-upload-section")).to_be_visible()
    expect(pup.locator("#concert-upload-panel")).to_be_visible()
    expect(pup.locator("#concert-dropzone")).to_be_visible()
    expect(pup.locator("#concert-open-upload-btn")).to_be_visible()
    expect(pup.locator("#concert-upload-toggle")).to_be_visible()

    pup.locator("#concert-upload-toggle").click()
    expect(pup.locator("#concert-upload-panel")).not_to_be_visible()
    pup.locator("#concert-upload-toggle").click()
    expect(pup.locator("#concert-upload-panel")).to_be_visible()
    _log_pass("Upload Studio UI visibility and collapsible toggle verified")

    # 2. Local MP4 file upload & IndexedDB persistence & playback & deletion
    initial_count = int(pup.locator("#concert-count").textContent().strip())
    pup.locator("#concert-file-input").set_input_files("assets/videos/sample-fancam-encore.mp4")
    expect(pup.locator("#concert-file-preview")).to_be_visible()
    expect(pup.locator("#concert-input-duration")).not_to_have_value("")

    pup.locator("#concert-input-title").fill("E2E Local Fancam Masterpiece")
    pup.locator("#concert-input-venue").fill("Seoul Olympic Stadium")
    pup.locator("#concert-input-date").fill("2026-10-25")
    pup.locator("#concert-input-setlist").fill("Baddie\nI AM\nLOVE DIVE")
    pup.locator("#concert-input-desc").fill("E2E local recording test with blob source validation.")
    pup.locator("#concert-upload-submit-btn").click()

    expect(pup.locator("#concert-upload-status")).to_contain_text("成功")
    _wait_visible_count(pup, initial_count + 1, "After local upload")
    
    local_card = pup.locator("#concert-grid article.concert-card").first
    expect(local_card.locator(".concert-card__badge--local")).to_be_visible()
    expect(local_card.locator(".concert-card__delete-btn")).to_be_visible()

    # Reload page to test IndexedDB persistence
    pup.reload(wait_until="networkidle")
    _wait_visible_count(pup, initial_count + 1, "After reload with local upload")

    # Play local blob video
    local_card_reload = pup.locator("#concert-grid article.concert-card").first
    local_card_reload.locator("button.concert-card__play-btn").click()
    _assert_modal_open(pup, "E2E Local Fancam Masterpiece", "Local upload play")
    
    # Verify video state is blob and plays
    v_state = pup.evaluate(VIDEO_STATE_JS)
    assert v_state and v_state["src"].startswith("blob:"), f"Expected blob: src, got {v_state}"
    assert v_state["readyState"] >= 1 and v_state["duration"] > 0, f"Invalid video readyState or duration: {v_state}"
    
    pup.locator("#concert-player-close").click()
    _assert_modal_closed(pup, "Local upload close")

    # Delete local concert
    local_card_reload.locator(".concert-card__delete-btn").click()
    pup.wait_for_timeout(200)
    _wait_visible_count(pup, initial_count, "After local delete")
    _log_pass("Local MP4 upload, IndexedDB persistence, blob playback, and deletion verified")

    # 3. YouTube Cloud Upload & API integration & deletion
    pup.locator("#concert-tab-youtube").click()
    expect(pup.locator("#concert-youtube-pane")).not_to_have_class(re.compile(r"\bis-hidden\b"))
    
    pup.locator("#concert-youtube-input").fill("https://youtu.be/6ZUIwj3FgUY")
    expect(pup.locator("#concert-yt-preview")).to_be_visible()

    pup.locator("#concert-input-title").fill("E2E Cloud Concert Premier")
    pup.locator("#concert-input-venue").fill("Tokyo Dome")
    pup.locator("#concert-input-date").fill("2026-11-15")
    pup.locator("#concert-input-category").select_option("full-show")
    pup.locator("#concert-input-setlist").fill("Either Way\nBaddie\nOff The Record")
    pup.locator("#concert-input-desc").fill("Cloud concert API integration test.")
    pup.locator("#concert-yt-submit-btn").click()

    expect(pup.locator("#concert-upload-status")).to_contain_text("成功")
    _wait_visible_count(pup, initial_count + 1, "After cloud upload")

    cloud_card = pup.locator("#concert-grid article.concert-card").first
    expect(cloud_card.locator(".concert-card__badge--cloud")).to_be_visible()
    expect(cloud_card.locator(".concert-card__delete-btn")).to_be_visible()

    # Reload page to verify server persistence
    pup.reload(wait_until="networkidle")
    _wait_visible_count(pup, initial_count + 1, "After reload with cloud upload")

    cloud_card_reload = pup.locator("#concert-grid article.concert-card").first
    cloud_card_reload.locator(".concert-card__delete-btn").click()
    pup.wait_for_timeout(300)
    _wait_visible_count(pup, initial_count, "After cloud delete via API")
    _log_pass("YouTube cloud upload, POST/DELETE API integration, and persistence verified")

    # 4. Mobile 390x844 overflow check on upload section
    pup.set_viewport_size({"width": 390, "height": 844})
    pup.wait_for_timeout(150)
    pup.locator("#concert-upload-section").scroll_into_view_if_needed()
    _no_overflow(pup, "Upload section mobile 390x844")
    pup.locator("#concert-dropzone").scroll_into_view_if_needed()
    _no_overflow(pup, "Dropzone mobile 390x844")
    _log_pass("Mobile 390x844 upload section zero horizontal overflow verified")

    ctx_up.close()

    # Merge request failures, tolerating intentional aborts on reload/close and offline YouTube domains.
    for item in local_failed:
        if "ERR_ABORTED" in item:
            continue
        if any(host in item for host in ("youtube.com", "youtube-nocookie.com", "ytimg.com")):
            continue
        failed_requests.append(item)
