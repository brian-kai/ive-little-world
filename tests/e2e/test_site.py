#!/usr/bin/env python3
"""End-to-end Playwright verification for ATELIER IVE."""

from __future__ import annotations

import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

try:
    from .concert_vault_e2e import run_concert_vault_suite
except ImportError:  # pragma: no cover - direct script execution
    from concert_vault_e2e import run_concert_vault_suite

try:
    from .motion_e2e import run_motion_suite
except ImportError:  # pragma: no cover - direct script execution
    from motion_e2e import run_motion_suite

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
CHROME_PATH = "/usr/bin/google-chrome"
DEV_SERVER_SCRIPT = REPO_ROOT / "scripts" / "dev-server.mjs"

KNOWN_ERA_TITLES = [
    "LOVE DIVE",
    "I've IVE",
    "IVE SWITCH",
    "IVE EMPATHY",
    "REVIVE+",
    "Looks Can Kill",
]

KNOWN_MUSE_TOKENS = [
    ("YUJIN", "安俞真"),
    ("GAEUL", "金秋天"),
    ("REI", "直井怜"),
    ("WONYOUNG", "張員瑛"),
    ("LIZ", "金志垣"),
    ("LEESEO", "李賢瑞"),
]


def log_pass(step: str) -> None:
    print(f"[PASS] {step}", flush=True)


def extract_canonical_era(text: str) -> str:
    for era in KNOWN_ERA_TITLES:
        if era.lower() in text.lower():
            return era
    raise AssertionError(f"Could not find known era title inside text: {text!r}")


def extract_canonical_muse(text: str) -> tuple[str, str]:
    upper = text.upper()
    for en, tc in KNOWN_MUSE_TOKENS:
        if en in upper or tc in text:
            return (en, tc)
    raise AssertionError(f"Could not find known member name inside text: {text!r}")


def assert_no_horizontal_overflow(page, label: str) -> None:
    scroll_width, inner_width = page.evaluate(
        "() => [Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0), window.innerWidth]"
    )
    assert (
        scroll_width <= inner_width + 1
    ), f"{label}: horizontal overflow detected (scrollWidth={scroll_width}, innerWidth={inner_width})"


def attach_network_and_error_guards(
    page,
    page_errors: list[str],
    console_errors: list[str],
    failed_requests: list[str],
    bad_local_responses: list[str],
) -> None:
    def handle_route(route) -> None:
        req = route.request
        parsed = urlparse(req.url)
        if parsed.scheme in ("data", "blob"):
            route.continue_()
            return
        if parsed.hostname in ("127.0.0.1", "localhost"):
            route.continue_()
            return

        rtype = req.resource_type
        if rtype == "script":
            route.fulfill(
                status=200,
                content_type="application/javascript",
                body="/* external script stubbed */\n",
            )
        elif rtype == "stylesheet":
            route.fulfill(
                status=200,
                content_type="text/css",
                body="/* external stylesheet stubbed */\n",
            )
        elif rtype == "document":
            route.fulfill(
                status=200,
                content_type="text/html",
                body="<!doctype html><html><body></body></html>",
            )
        elif rtype == "image":
            route.fulfill(
                status=200,
                content_type="image/svg+xml",
                body="<svg xmlns='http://www.w3.org/2000/svg' width='1' height='1'/>",
            )
        else:
            route.fulfill(status=200, content_type="text/plain", body="")

    page.route("**/*", handle_route)
    page.on("pageerror", lambda err: page_errors.append(str(err)))
    page.on(
        "console",
        lambda msg: console_errors.append(msg.text)
        if msg.type == "error"
        else None,
    )
    page.on(
        "requestfailed",
        lambda req: failed_requests.append(f"{req.url} ({req.failure})")
        if "favicon" not in req.url
        else None,
    )

    def on_response(resp) -> None:
        parsed = urlparse(resp.url)
        if parsed.hostname in ("127.0.0.1", "localhost") and not (
            200 <= resp.status < 300
        ):
            bad_local_responses.append(f"{resp.status} {resp.url}")

    page.on("response", on_response)


def start_dev_server(data_file: pathlib.Path) -> tuple[subprocess.Popen[str], str]:
    env = {
        **os.environ,
        "PORT": "0",
        "ATELIER_DATA_FILE": str(data_file),
        "ATELIER_RATE_LIMIT_POST_MAX": "20",
    }
    proc = subprocess.Popen(
        ["node", str(DEV_SERVER_SCRIPT)],
        cwd=str(REPO_ROOT),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    assert proc.stdout is not None
    deadline = time.monotonic() + 10.0
    captured_lines: list[str] = []
    while time.monotonic() < deadline:
        line = proc.stdout.readline()
        if not line:
            if proc.poll() is not None:
                break
            time.sleep(0.05)
            continue
        captured_lines.append(line.strip())
        m = re.search(r"(http://127\.0\.0\.1:\d+)", line)
        if m:
            return proc, m.group(1)

    proc.terminate()
    raise RuntimeError(
        f"Timed out waiting for dev-server startup. Output: {captured_lines!r}"
    )


def verify_visible_local_images(page) -> int:
    page.locator(".preface").scroll_into_view_if_needed()
    page.locator("#muses").scroll_into_view_if_needed()
    cards = page.locator("#muses .muse-card")
    card_count = cards.count()
    for idx in range(card_count):
        cards.nth(idx).scroll_into_view_if_needed()

    page.locator("#stage-gallery").scroll_into_view_if_needed()
    stage_cards = page.locator("#stage-gallery .stage-card")
    stage_card_count = stage_cards.count()
    for idx in range(stage_card_count):
        stage_cards.nth(idx).scroll_into_view_if_needed()

    page.wait_for_function(
        """() => {
            const imgs = Array.from(document.querySelectorAll('img'));
            return imgs.every((img) => {
                const rawSrc = img.getAttribute('src') || '';
                if (!rawSrc.includes('assets/')) return true;
                const style = window.getComputedStyle(img);
                const rect = img.getBoundingClientRect();
                const visible = style.display !== 'none'
                    && style.visibility !== 'hidden'
                    && rect.width > 0
                    && rect.height > 0
                    && img.offsetParent !== null;
                return !visible || img.complete;
            });
        }""",
        timeout=10000,
    )

    results = page.evaluate(
        """() => {
            return Array.from(document.querySelectorAll('img'))
                .filter((img) => {
                    const rawSrc = img.getAttribute('src') || '';
                    if (!rawSrc.includes('assets/')) return false;
                    const style = window.getComputedStyle(img);
                    const rect = img.getBoundingClientRect();
                    return style.display !== 'none'
                        && style.visibility !== 'hidden'
                        && rect.width > 0
                        && rect.height > 0
                        && img.offsetParent !== null;
                })
                .map((img) => ({
                    src: img.getAttribute('src'),
                    complete: img.complete,
                    naturalWidth: img.naturalWidth,
                    naturalHeight: img.naturalHeight,
                }));
        }"""
    )

    assert len(results) >= 16, f"Expected >= 16 visible local images, got {len(results)}"
    for item in results:
        assert (
            item["complete"] and item["naturalWidth"] > 0
        ), f"Broken local image: {item}"
    return len(results)


def settle_lazy_images_and_network(page) -> None:
    page.evaluate(
        "() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))"
    )
    page.wait_for_load_state("networkidle")


def wait_for_motion_settled(page, selector: str | None = None, timeout_ms: int = 4000) -> bool:
    """Wait until CSS transitions and Anime.js animations inside `selector` have finished.

    Layout measurements taken mid-transition are flaky (e.g. a bottom-sheet still
    sliding in reports a 43.99px tall close button), so measure only once the
    motion layer is idle and no finite CSS animation is running in the subtree.
    """
    return page.evaluate(
        """async ([sel, timeout]) => {
            const deadline = performance.now() + timeout;
            const motion = window.ATELIER_MOTION;
            if (motion && typeof motion.whenIdle === 'function') await motion.whenIdle({ timeout });
            const root = sel ? document.querySelector(sel) : document.documentElement;
            const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
            const finiteRunning = () => (root ? root.getAnimations({ subtree: true }) : []).filter((a) => {
                const iterations = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming().iterations : 1;
                return a.playState === 'running' && iterations !== Infinity;
            });
            while (performance.now() < deadline) {
                const idle = !motion || typeof motion.isIdle !== 'function' || motion.isIdle();
                if (idle && finiteRunning().length === 0) {
                    await frame();
                    return true;
                }
                await frame();
            }
            return false;
        }""",
        [selector, timeout_ms],
    )


def main() -> int:
    tmpdir = pathlib.Path(tempfile.mkdtemp(prefix="atelier-e2e-"))
    data_file = tmpdir / "letters.json"
    server_proc, origin_url = start_dev_server(data_file)
    base_url = f"{origin_url}/"

    page_errors: list[str] = []
    console_errors: list[str] = []
    failed_requests: list[str] = []
    bad_local_responses: list[str] = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                executable_path=CHROME_PATH,
                headless=True,
                args=["--no-sandbox", "--disable-dev-shm-usage"],
            )
            context = browser.new_context(
                viewport={"width": 1440, "height": 900},
                accept_downloads=True,
            )
            page = context.new_page()
            attach_network_and_error_guards(
                page,
                page_errors,
                console_errors,
                failed_requests,
                bad_local_responses,
            )

            # ------------------------------------------------------------------
            # A. Page Baseline & Existing Features
            # ------------------------------------------------------------------
            page.goto(base_url, wait_until="load")
            assert "ATELIER IVE" in page.title(), f"Unexpected title: {page.title()!r}"

            counter_text = page.locator("#debut-day-counter").inner_text().strip()
            assert re.search(
                r"D\+\d[\d,]*", counter_text
            ), f"Unexpected debut counter text: {counter_text!r}"
            log_pass(f"Baseline title & debut counter ({counter_text})")

            loaded_img_count = verify_visible_local_images(page)
            log_pass(f"All {loaded_img_count} visible local ./assets/ images loaded")

            # Member modal open & close
            page.locator("#muses .muse-card").first.click()
            expect(page.locator("#member-modal")).to_have_attribute("aria-hidden", "false")
            expect(page.locator("#member-modal")).to_have_class(re.compile(r"\bis-open\b"))
            assert page.locator("#dossier-title").inner_text().strip() != ""
            page.locator("#dossier-close-btn").click()
            expect(page.locator("#member-modal")).to_have_attribute("aria-hidden", "true")
            log_pass("Member modal open and close")

            # Salon era switching updates #sleeve-title
            page.locator("#salon").scroll_into_view_if_needed()
            initial_sleeve = page.locator("#sleeve-title").inner_text().strip()
            other_era_btn = page.locator("#era-index .era-row:not(.is-selected)").first
            other_era_btn.click()
            expect(page.locator("#sleeve-title")).not_to_have_text(initial_sleeve)
            log_pass("Salon de Vinyle era switching updates #sleeve-title")

            # Oracle card flip
            page.locator("#sanctuary").scroll_into_view_if_needed()
            page.locator("#oracle-card").click()
            expect(page.locator("#oracle-card")).to_have_class(re.compile(r"\bis-flipped\b"))
            log_pass("Lucky Vicky oracle card flips cleanly")

            # ------------------------------------------------------------------
            # A2. Shared Letters Wall Backend Flow (Multi-Visitor Isolation)
            # ------------------------------------------------------------------
            page.locator("#tab-letters").click()
            expect(page.locator('[data-sanctuary-panel="letters"]')).to_have_class(
                re.compile(r"\bis-active\b")
            )
            expect(page.locator("#letters-sync-status")).to_have_class(
                re.compile(r"\bis-live\b")
            )
            expect(page.locator("#letters-sync-status")).to_contain_text("LIVE ARCHIVE")
            expect(page.locator("#letters-wall-grid .letter-note")).to_have_count(4)

            letter_body = "五週年快樂，從 ELEVEN 到 REVIVE+ 一直都在！"
            page.locator("#letter-author-input").fill("E2E DIVE")
            page.locator("#letter-body-input").fill(letter_body)
            expect(page.locator("#letter-char-count")).to_have_text(
                f"{len(letter_body)} / 260"
            )
            page.locator("#letter-submit-btn").click()

            expect(page.locator("#letters-wall-grid .letter-note")).to_have_count(5)
            own_note = page.locator("#letters-wall-grid .letter-note").first
            expect(own_note).to_contain_text("E2E DIVE")
            expect(own_note).to_have_class(re.compile(r"\bletter-note--own\b"))
            expect(own_note.locator(".delete-note-btn")).to_be_visible()
            created_letter_id = own_note.get_attribute("data-letter-id")
            assert created_letter_id, "Expected data-letter-id on created letter"

            # Reload Visitor A to confirm persistence across reloads
            settle_lazy_images_and_network(page)
            page.reload(wait_until="load")
            page.locator("#sanctuary").scroll_into_view_if_needed()
            page.locator("#tab-letters").click()
            expect(page.locator("#letters-sync-status")).to_have_class(
                re.compile(r"\bis-live\b")
            )
            expect(page.locator("#letters-wall-grid .letter-note")).to_have_count(5)
            reloaded_own_note = page.locator(
                f'#letters-wall-grid .letter-note[data-letter-id="{created_letter_id}"]'
            )
            expect(reloaded_own_note).to_contain_text("E2E DIVE")
            expect(reloaded_own_note.locator(".delete-note-btn")).to_be_visible()
            log_pass("Visitor A shared letter submission persists across reload with owner badge")

            # Visitor B isolated context sees Visitor A's letter without delete permission
            context_b = browser.new_context(
                viewport={"width": 1440, "height": 900},
            )
            page_b = context_b.new_page()
            attach_network_and_error_guards(
                page_b,
                page_errors,
                console_errors,
                failed_requests,
                bad_local_responses,
            )
            page_b.goto(base_url, wait_until="load")
            page_b.locator("#sanctuary").scroll_into_view_if_needed()
            page_b.locator("#tab-letters").click()
            expect(page_b.locator("#letters-sync-status")).to_have_class(
                re.compile(r"\bis-live\b")
            )
            expect(page_b.locator("#letters-wall-grid .letter-note")).to_have_count(5)

            visitor_b_note = page_b.locator(
                f'#letters-wall-grid .letter-note[data-letter-id="{created_letter_id}"]'
            )
            expect(visitor_b_note).to_contain_text("E2E DIVE")
            expect(visitor_b_note.locator(".delete-note-btn")).to_have_count(0)

            visitor_b_token = page_b.evaluate(
                "() => localStorage.getItem('atelier_ive_device_token_v1')"
            )
            assert visitor_b_token, "Visitor B should receive a device token"
            forbid_resp = context_b.request.delete(
                f"{origin_url}/api/letters/{created_letter_id}",
                headers={"X-Atelier-Device-Token": visitor_b_token},
            )
            assert (
                forbid_resp.status == 403
            ), f"Expected 403 when Visitor B deletes Visitor A letter, got {forbid_resp.status}"

            # Visitor B toggles heart on Visitor A's letter (1 -> 2 -> reload -> 2 -> 1)
            heart_btn_b = visitor_b_note.locator(".heart-btn")
            expect(heart_btn_b).to_have_attribute("aria-pressed", "false")
            expect(heart_btn_b).to_contain_text("1")
            heart_btn_b.click()
            expect(heart_btn_b).to_have_attribute("aria-pressed", "true")
            expect(heart_btn_b).to_contain_text("2")

            settle_lazy_images_and_network(page_b)
            page_b.reload(wait_until="load")
            page_b.locator("#sanctuary").scroll_into_view_if_needed()
            page_b.locator("#tab-letters").click()
            heart_btn_b_reloaded = page_b.locator(
                f'#letters-wall-grid .letter-note[data-letter-id="{created_letter_id}"] .heart-btn'
            )
            expect(heart_btn_b_reloaded).to_have_attribute("aria-pressed", "true")
            expect(heart_btn_b_reloaded).to_contain_text("2")
            heart_btn_b_reloaded.click()
            expect(heart_btn_b_reloaded).to_have_attribute("aria-pressed", "false")
            expect(heart_btn_b_reloaded).to_contain_text("1")
            log_pass("Visitor B sees shared letter without delete rights (403 enforced) & toggles hearts persistently")

            # Filter and sort verification on Visitor A
            page.locator("#letter-filter-select").select_option("wonyoung")
            expect(page.locator("#letters-wall-grid .letter-note")).to_have_count(1)
            expect(page.locator("#letters-wall-grid .letter-note").first).to_contain_text(
                "Mavis"
            )
            page.locator("#letter-filter-select").select_option("all")
            expect(page.locator("#letters-wall-grid .letter-note")).to_have_count(5)

            page.locator("#letter-sort-select").select_option("popular")
            expect(page.locator("#letters-wall-grid .letter-note").first).to_contain_text(
                "Claire"
            )
            page.locator("#letter-sort-select").select_option("newest")
            expect(page.locator("#letters-wall-grid .letter-note").first).to_contain_text(
                "E2E DIVE"
            )

            # Visitor A deletes own letter and Visitor B confirms across reload
            reloaded_own_note.locator(".delete-note-btn").click()
            expect(page.locator("#letters-wall-grid .letter-note")).to_have_count(4)
            expect(
                page.locator(
                    f'#letters-wall-grid .letter-note[data-letter-id="{created_letter_id}"]'
                )
            ).to_have_count(0)

            settle_lazy_images_and_network(page_b)
            page_b.reload(wait_until="load")
            page_b.locator("#sanctuary").scroll_into_view_if_needed()
            page_b.locator("#tab-letters").click()
            expect(page_b.locator("#letters-wall-grid .letter-note")).to_have_count(4)
            expect(
                page_b.locator(
                    f'#letters-wall-grid .letter-note[data-letter-id="{created_letter_id}"]'
                )
            ).to_have_count(0)
            settle_lazy_images_and_network(page_b)
            context_b.close()
            log_pass("Letters filter/sort & owner deletion propagate cleanly across visitors")

            # ------------------------------------------------------------------
            # B. Stage Gallery (#stage-gallery)
            # ------------------------------------------------------------------
            page.locator("#stage-gallery").scroll_into_view_if_needed()
            stage_cards = page.locator("#stage-gallery .stage-card")
            expect(stage_cards).to_have_count(8)
            for idx in range(8):
                stage_cards.nth(idx).scroll_into_view_if_needed()

            stage_photos = page.locator("#stage-gallery .stage-card img.stage-card__photo")
            expect(stage_photos).to_have_count(8)
            page.wait_for_function(
                """() => {
                    const imgs = Array.from(document.querySelectorAll('#stage-gallery .stage-card img.stage-card__photo'));
                    return imgs.length === 8 && imgs.every((img) => img.complete);
                }""",
                timeout=10000,
            )
            stage_photo_meta = stage_photos.evaluate_all(
                """(imgs) => imgs.map((img) => ({
                    src: img.getAttribute('src') || '',
                    complete: img.complete,
                    naturalWidth: img.naturalWidth,
                    naturalHeight: img.naturalHeight,
                }))"""
            )
            assert len(stage_photo_meta) == 8, f"Expected 8 stage card photos, got {len(stage_photo_meta)}"
            for item in stage_photo_meta:
                assert "assets/images/stages/" in item["src"], (
                    f"Expected assets/images/stages/ in stage card photo src, got {item}"
                )
                assert (
                    item["complete"] is True
                    and item["naturalWidth"] > 0
                    and item["naturalHeight"] > 0
                ), f"Broken stage card photo: {item}"
            log_pass("Stage Gallery renders 8 cards with loaded .stage-card__photo images")

            page.locator('#stage-gallery [data-stage-filter="tour"]').click()
            tour_count = stage_cards.count()
            assert 0 < tour_count < 8, f"Expected 0 < tour_count < 8, got {tour_count}"
            for i in range(tour_count):
                expect(stage_cards.nth(i)).to_have_attribute("data-stage-category", "tour")
            log_pass(f"Stage Gallery 'tour' filter shows {tour_count} matching cards")

            page.locator('#stage-gallery [data-stage-filter="all"]').click()
            expect(stage_cards).to_have_count(8)
            log_pass("Stage Gallery 'all' filter restores 8 cards")

            # Open first stage card modal
            stage_cards.first.scroll_into_view_if_needed()
            first_open_btn = stage_cards.first.locator(".stage-card__open-btn")
            first_open_btn.click()
            stage_modal = page.locator("#stage-modal")
            expect(stage_modal).to_have_attribute("aria-hidden", "false")
            expect(stage_modal).to_have_class(re.compile(r"\bis-open\b"))
            track_count = stage_modal.locator(".stage-playbill__track").count()
            assert track_count > 0, "Expected playbill setlist tracks inside #stage-modal"

            modal_photo = page.locator("#stage-modal-visual img.stage-playbill__photo")
            expect(modal_photo).to_be_visible()
            page.wait_for_function(
                """() => {
                    const img = document.querySelector('#stage-modal-visual img.stage-playbill__photo');
                    return Boolean(img && img.complete);
                }""",
                timeout=10000,
            )
            first_photo_info = modal_photo.evaluate(
                "el => ({ src: el.getAttribute('src') || '', complete: el.complete, naturalWidth: el.naturalWidth })"
            )
            assert (
                first_photo_info["complete"] is True and first_photo_info["naturalWidth"] > 0
            ), f"Broken #stage-modal-visual photo: {first_photo_info}"
            first_modal_photo_src = first_photo_info["src"]
            assert first_modal_photo_src != "", "Expected non-empty src on #stage-modal-visual photo"

            modal_credit = page.locator("#stage-modal-visual .stage-playbill__credit")
            expect(modal_credit).to_be_visible()
            assert (
                modal_credit.inner_text().strip() != ""
            ), "Expected non-empty text in #stage-modal-visual .stage-playbill__credit"

            first_modal_title = page.locator("#stage-modal-title").inner_text().strip()
            page.keyboard.press("ArrowRight")
            expect(page.locator("#stage-modal-title")).not_to_have_text(first_modal_title)
            second_modal_title = page.locator("#stage-modal-title").inner_text().strip()
            assert second_modal_title != ""

            expect(modal_photo).to_be_visible()
            page.wait_for_function(
                """(prevSrc) => {
                    const img = document.querySelector('#stage-modal-visual img.stage-playbill__photo');
                    return Boolean(img && (img.getAttribute('src') || '') !== prevSrc && img.complete);
                }""",
                arg=first_modal_photo_src,
                timeout=10000,
            )
            second_photo_info = modal_photo.evaluate(
                "el => ({ src: el.getAttribute('src') || '', complete: el.complete, naturalWidth: el.naturalWidth })"
            )
            assert second_photo_info["src"] != first_modal_photo_src, (
                f"Expected #stage-modal-visual photo src to update after ArrowRight, still {second_photo_info['src']!r}"
            )
            assert (
                second_photo_info["complete"] is True and second_photo_info["naturalWidth"] > 0
            ), f"Broken updated #stage-modal-visual photo: {second_photo_info}"
            log_pass(
                f"Stage Playbill modal opens ({track_count} tracks), photo/credit render, & ArrowRight navigates ({first_modal_title} -> {second_modal_title})"
            )

            # Save stage and verify persistence across reload
            before_radio_title = page.locator("#radio-track-title").inner_text().strip()
            page.locator("#stage-modal-save-btn").click()
            expect(page.locator("#stage-saved-count")).to_have_text("1")

            page.keyboard.press("Escape")
            expect(stage_modal).to_have_attribute("aria-hidden", "true")

            settle_lazy_images_and_network(page)
            page.reload(wait_until="load")
            expect(page.locator("#stage-saved-count")).to_have_text("1")
            log_pass("Saved stage count persists across page reload")

            # Filter by saved toggle & test play button in modal
            page.locator("#stage-gallery").scroll_into_view_if_needed()
            settle_lazy_images_and_network(page)
            page.locator("#stage-saved-toggle").click()
            expect(stage_cards).to_have_count(1)

            stage_cards.first.locator(".stage-card__open-btn").click()
            expect(stage_modal).to_have_attribute("aria-hidden", "false")
            page.locator("#stage-modal-play-btn").click()
            after_radio_title = page.locator("#radio-track-title").inner_text().strip()
            if after_radio_title == before_radio_title:
                # If the saved stage happened to share the default initial track,
                # advance to an adjacent stage in full gallery and verify track title change.
                page.keyboard.press("Escape")
                page.locator("#stage-saved-toggle").click()
                expect(stage_cards).to_have_count(8)
                settle_lazy_images_and_network(page)
                for idx in range(8):
                    stage_cards.nth(idx).locator(".stage-card__open-btn").click()
                    page.locator("#stage-modal-play-btn").click()
                    candidate = page.locator("#radio-track-title").inner_text().strip()
                    page.keyboard.press("Escape")
                    if candidate != before_radio_title:
                        after_radio_title = candidate
                        break
            else:
                page.keyboard.press("Escape")
                page.locator("#stage-saved-toggle").click()

            assert (
                after_radio_title != before_radio_title
            ), f"Expected #radio-track-title to update from {before_radio_title!r}"
            expect(stage_modal).to_have_attribute("aria-hidden", "true")
            expect(stage_cards).to_have_count(8)
            settle_lazy_images_and_network(page)
            log_pass(
                f"Saved toggle filters to 1 card & #stage-modal-play-btn updates #radio-track-title ({before_radio_title} -> {after_radio_title})"
            )

            # ------------------------------------------------------------------
            # C. Soul Album Quiz (#tab-quiz)
            # ------------------------------------------------------------------
            page.locator("#sanctuary").scroll_into_view_if_needed()
            page.locator("#tab-quiz").click()
            expect(page.locator("#tab-quiz")).to_have_attribute("aria-selected", "true")
            expect(page.locator('[data-sanctuary-panel="quiz"]')).to_have_class(
                re.compile(r"\bis-active\b")
            )
            expect(page.locator("#quiz-progress-label")).to_contain_text("01 / 06")

            # Answer Q1 -> 02 / 06, then go back -> 01 / 06
            page.locator("#quiz-options-list .quiz-option").first.click()
            expect(page.locator("#quiz-progress-label")).to_contain_text("02 / 06")
            page.locator("#quiz-prev-btn").click()
            expect(page.locator("#quiz-progress-label")).to_contain_text("01 / 06")
            log_pass("Soul Quiz navigation advances Q1 -> Q2 and returns via #quiz-prev-btn")

            # Complete all 6 questions
            for step in range(6):
                page.locator("#quiz-options-list .quiz-option").nth(step % 4).click()

            result_card = page.locator("#quiz-result-card")
            expect(result_card).to_be_visible()
            result_era_text = page.locator("#quiz-result-era").inner_text().strip()
            result_muse_text = page.locator("#quiz-result-muse").inner_text().strip()
            canonical_era = extract_canonical_era(result_era_text)
            muse_en, muse_tc = extract_canonical_muse(result_muse_text)

            muse_img = result_card.locator("img").first
            expect(muse_img).to_be_visible()
            page.wait_for_function(
                "() => { const img = document.querySelector('#quiz-result-card img'); return Boolean(img && img.complete); }",
                timeout=10000,
            )
            muse_nat_width = muse_img.evaluate("el => el.naturalWidth")
            assert muse_nat_width > 0, "Quiz result muse image has naturalWidth == 0"
            expect(page.locator("#quiz-result-bars .quiz-bar-row")).to_have_count(3)
            log_pass(
                f"Soul Quiz completes with era={canonical_era}, muse={muse_en}, and 3 breakdown bars"
            )

            # Reload persistence
            settle_lazy_images_and_network(page)
            page.reload(wait_until="load")
            quiz_panel = page.locator('[data-sanctuary-panel="quiz"]')
            if "is-active" not in (quiz_panel.get_attribute("class") or ""):
                page.locator("#tab-quiz").click()
            expect(page.locator("#quiz-result-card")).to_be_visible()
            log_pass("Soul Quiz result restores cleanly after page reload")

            # Apply to DIVE Pass Studio
            page.locator("#quiz-apply-pass-btn").click()
            expect(page.locator("#tab-pass")).to_have_attribute("aria-selected", "true")
            expect(page.locator('[data-sanctuary-panel="pass"]')).to_have_class(
                re.compile(r"\bis-active\b")
            )
            bias_preview = page.locator("#pass-bias-preview").inner_text().strip()
            era_preview = page.locator("#pass-era-preview").inner_text().strip()
            assert (
                muse_en in bias_preview.upper() or muse_tc in bias_preview
            ), f"Expected {muse_en}/{muse_tc} in #pass-bias-preview, got {bias_preview!r}"
            assert (
                canonical_era.lower() in era_preview.lower()
            ), f"Expected {canonical_era} in #pass-era-preview, got {era_preview!r}"
            log_pass("Quiz #quiz-apply-pass-btn updates DIVE Pass bias and era previews")

            # Visit Salon from Quiz (first pick a different era in Salon so transition is proven)
            page.locator("#salon").scroll_into_view_if_needed()
            different_era_btn = page.locator(
                f'#era-index .era-row:not(:has-text("{canonical_era}"))'
            ).first
            different_era_btn.click()
            expect(page.locator("#sleeve-title")).not_to_contain_text(canonical_era)

            page.locator("#sanctuary").scroll_into_view_if_needed()
            page.locator("#tab-quiz").click()
            page.locator("#quiz-visit-salon-btn").click()
            expect(page.locator("#sleeve-title")).to_contain_text(canonical_era)
            log_pass(f"Quiz #quiz-visit-salon-btn selects era {canonical_era} in Salon")

            # Download PNG certificate
            page.locator("#sanctuary").scroll_into_view_if_needed()
            if "is-active" not in (quiz_panel.get_attribute("class") or ""):
                page.locator("#tab-quiz").click()
            page.locator("#quiz-download-card-btn").scroll_into_view_if_needed()
            with page.expect_download() as download_info:
                page.locator("#quiz-download-card-btn").click()
            download = download_info.value
            assert download.suggested_filename.lower().endswith(
                ".png"
            ), f"Expected .png download, got {download.suggested_filename!r}"
            log_pass(f"Quiz #quiz-download-card-btn downloads {download.suggested_filename}")

            # Retake resets back to Question 01 / 06
            page.locator("#quiz-retake-btn").click()
            expect(page.locator("#quiz-result-card")).not_to_be_visible()
            expect(page.locator("#quiz-progress-label")).to_contain_text("01 / 06")
            log_pass("Quiz #quiz-retake-btn resets back to 01 / 06")

            # ------------------------------------------------------------------
            # D. Responsive Check (1440x900 Desktop & 390x844 Mobile)
            # ------------------------------------------------------------------
            # Complete quiz again so Quiz result card is visible for responsive verification
            for step in range(6):
                page.locator("#quiz-options-list .quiz-option").nth(step % 4).click()
            expect(page.locator("#quiz-result-card")).to_be_visible()

            # Desktop 1440x900
            page.set_viewport_size({"width": 1440, "height": 900})
            page.wait_for_timeout(150)
            page.locator("#stage-gallery").scroll_into_view_if_needed()
            expect(page.locator("#stage-gallery")).to_be_visible()
            assert_no_horizontal_overflow(page, "Desktop 1440x900 (Stage Gallery)")
            page.locator("#quiz-result-card").scroll_into_view_if_needed()
            expect(page.locator("#quiz-result-card")).to_be_visible()
            assert_no_horizontal_overflow(page, "Desktop 1440x900 (Quiz Result)")
            page.locator("#tab-letters").click()
            expect(page.locator("#letters-wall-grid")).to_be_visible()
            assert_no_horizontal_overflow(page, "Desktop 1440x900 (Letters Wall)")
            log_pass("Responsive check passed on desktop (1440x900)")

            # Mobile 390x844
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(150)
            page.locator("#sanctuary").scroll_into_view_if_needed()
            expect(page.locator("#letters-wall-grid")).to_be_visible()
            assert_no_horizontal_overflow(page, "Mobile 390x844 (Letters Wall)")
            page.locator("#stage-gallery").scroll_into_view_if_needed()
            expect(page.locator("#stage-gallery")).to_be_visible()
            assert_no_horizontal_overflow(page, "Mobile 390x844 (Stage Gallery)")
            page.locator("#sanctuary").scroll_into_view_if_needed()
            page.locator("#tab-quiz").click()
            page.locator("#quiz-result-card").scroll_into_view_if_needed()
            expect(page.locator("#quiz-result-card")).to_be_visible()
            assert_no_horizontal_overflow(page, "Mobile 390x844 (Quiz Result)")
            log_pass("Responsive check passed on mobile (390x844)")

            # ------------------------------------------------------------------
            # E. Dedicated Touch-Enabled Mobile UI/UX Suite (390x844 & 375x667)
            # ------------------------------------------------------------------
            mobile_ctx = browser.new_context(
                viewport={"width": 390, "height": 844},
                has_touch=True,
                is_mobile=True,
            )
            page_m = mobile_ctx.new_page()
            attach_network_and_error_guards(
                page_m,
                page_errors,
                console_errors,
                failed_requests,
                bad_local_responses,
            )
            page_m.goto(base_url, wait_until="load")

            # 1. Compact single-line folio bar & >= 44x44px menu toggle
            expect(page_m.locator(".folio-bar__meta-desktop")).not_to_be_visible()
            folio_box = page_m.locator(".folio-bar").bounding_box()
            assert folio_box and folio_box["height"] <= 44, f"Expected single-line folio bar, got {folio_box}"
            toggle_box = page_m.locator("#mobile-menu-toggle").bounding_box()
            assert (
                toggle_box and toggle_box["width"] >= 44 and toggle_box["height"] >= 44
            ), f"Expected #mobile-menu-toggle >= 44x44, got {toggle_box}"
            log_pass("Mobile folio bar is single-line and #mobile-menu-toggle is >= 44x44")

            # 2. Mobile drawer, backdrop, scroll lock, Escape, backdrop tap, & quick actions
            page_m.locator("#mobile-menu-toggle").click()
            expect(page_m.locator("#mobile-nav")).to_have_class(re.compile(r"\bis-open\b"))
            expect(page_m.locator("#mobile-nav-backdrop")).to_have_class(re.compile(r"\bis-open\b"))
            assert page_m.evaluate("() => document.body.style.overflow") == "hidden"

            page_m.keyboard.press("Escape")
            expect(page_m.locator("#mobile-nav")).not_to_have_class(re.compile(r"\bis-open\b"))
            assert page_m.evaluate("() => document.body.style.overflow") == ""

            page_m.locator("#mobile-menu-toggle").click()
            expect(page_m.locator("#mobile-nav")).to_have_class(re.compile(r"\bis-open\b"))
            page_m.locator("#mobile-nav-backdrop").click(position={"x": 20, "y": 760})
            expect(page_m.locator("#mobile-nav")).not_to_have_class(re.compile(r"\bis-open\b"))

            page_m.locator("#mobile-menu-toggle").click()
            page_m.locator("#mobile-nav-quiz-btn").click()
            expect(page_m.locator("#mobile-nav")).not_to_have_class(re.compile(r"\bis-open\b"))
            expect(page_m.locator("#tab-quiz")).to_have_attribute("aria-selected", "true")
            log_pass("Mobile drawer, backdrop, Escape close, and #mobile-nav-quiz-btn shortcut verified")

            # 3. Member Dossier bottom-sheet sticky close & horizontal touch swipe
            page_m.locator("#muses").scroll_into_view_if_needed()
            page_m.locator("#muses .muse-card").first.click()
            expect(page_m.locator("#member-modal")).to_have_class(re.compile(r"\bis-open\b"))
            first_member = page_m.locator("#dossier-title").inner_text().strip()
            page_m.locator("#member-modal .dossier").evaluate("el => { el.scrollTop = 300; }")
            wait_for_motion_settled(page_m, "#member-modal")
            dossier_close_box = page_m.locator("#dossier-close-btn").bounding_box()
            assert (
                dossier_close_box
                and dossier_close_box["width"] >= 44
                and dossier_close_box["height"] >= 44
                and 0 <= dossier_close_box["y"] <= 844
            ), f"Expected sticky visible >=44x44 #dossier-close-btn, got {dossier_close_box}"

            page_m.evaluate(
                """() => {
                    const el = document.querySelector('#member-modal .dossier');
                    const t1 = new Touch({ identifier: 1, target: el, clientX: 300, clientY: 360 });
                    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t1], targetTouches: [t1], changedTouches: [t1] }));
                }"""
            )
            page_m.wait_for_timeout(80)
            page_m.evaluate(
                """() => {
                    const el = document.querySelector('#member-modal .dossier');
                    const t2 = new Touch({ identifier: 1, target: el, clientX: 100, clientY: 364 });
                    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t2] }));
                }"""
            )
            expect(page_m.locator("#dossier-title")).not_to_have_text(first_member)
            page_m.locator("#dossier-close-btn").click()
            expect(page_m.locator("#member-modal")).to_have_attribute("aria-hidden", "true")
            log_pass("Mobile Member Dossier sticky close button and touch swipe verified")

            # 4. Stage Playbill bottom-sheet sticky close & horizontal touch swipe
            page_m.locator("#stage-gallery").scroll_into_view_if_needed()
            page_m.locator("#stage-gallery .stage-card").first.locator(".stage-card__open-btn").click()
            expect(page_m.locator("#stage-modal")).to_have_class(re.compile(r"\bis-open\b"))
            first_stage = page_m.locator("#stage-modal-title").inner_text().strip()
            page_m.locator("#stage-modal .stage-playbill").evaluate("el => { el.scrollTop = 300; }")
            wait_for_motion_settled(page_m, "#stage-modal")
            stage_close_box = page_m.locator("#stage-modal-close-btn").bounding_box()
            assert (
                stage_close_box
                and stage_close_box["width"] >= 44
                and stage_close_box["height"] >= 44
                and 0 <= stage_close_box["y"] <= 844
            ), f"Expected sticky visible >=44x44 #stage-modal-close-btn, got {stage_close_box}"

            page_m.evaluate(
                """() => {
                    const el = document.querySelector('#stage-modal .stage-playbill');
                    const t1 = new Touch({ identifier: 2, target: el, clientX: 300, clientY: 360 });
                    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t1], targetTouches: [t1], changedTouches: [t1] }));
                }"""
            )
            page_m.wait_for_timeout(80)
            page_m.evaluate(
                """() => {
                    const el = document.querySelector('#stage-modal .stage-playbill');
                    const t2 = new Touch({ identifier: 2, target: el, clientX: 110, clientY: 365 });
                    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t2] }));
                }"""
            )
            expect(page_m.locator("#stage-modal-title")).not_to_have_text(first_stage)
            page_m.locator("#stage-modal-close-btn").click()
            expect(page_m.locator("#stage-modal")).to_have_attribute("aria-hidden", "true")
            log_pass("Mobile Stage Playbill sticky close button and touch swipe verified")

            # 5. Horizontal single-row Sanctuary tab strip, DIVE Pass preview-first & 16px anti-zoom inputs
            page_m.locator("#sanctuary").scroll_into_view_if_needed()
            tab_ys = page_m.evaluate(
                """() => Array.from(document.querySelectorAll('.sanctuary__nav .sanctuary-tab')).map(el => el.getBoundingClientRect().y)"""
            )
            assert len(tab_ys) == 4 and max(tab_ys) - min(tab_ys) <= 2, f"Expected single-row sanctuary tabs, got y={tab_ys}"

            page_m.locator("#tab-pass").click()
            pass_preview_box = page_m.locator("#dive-pass-preview").bounding_box()
            pass_form_box = page_m.locator("#pass-form").bounding_box()
            assert (
                pass_preview_box and pass_form_box and pass_preview_box["y"] < pass_form_box["y"]
            ), f"Expected #dive-pass-preview above #pass-form on mobile: preview={pass_preview_box}, form={pass_form_box}"

            pass_input_font = page_m.evaluate(
                "() => parseFloat(getComputedStyle(document.getElementById('pass-name-input')).fontSize)"
            )
            assert pass_input_font >= 16, f"Expected #pass-name-input fontSize >= 16px, got {pass_input_font}"

            page_m.locator("#tab-letters").click()
            expect(page_m.locator("#letters-wall-grid")).to_be_visible()
            letters_fonts = page_m.evaluate(
                """() => ['letter-author-input', 'letter-body-input', 'letter-filter-select'].map(id => parseFloat(getComputedStyle(document.getElementById(id)).fontSize))"""
            )
            assert all(sz >= 16 for sz in letters_fonts), f"Expected >= 16px anti-zoom font sizes, got {letters_fonts}"
            log_pass("Mobile single-row Sanctuary tabs, preview-first DIVE Pass, and >=16px inputs verified")

            # 6. Mobile ATELIER RADIO dock & Back-to-Top pill
            radio_box = page_m.locator("#atelier-radio").bounding_box()
            assert radio_box and radio_box["x"] >= 0 and radio_box["x"] + radio_box["width"] <= 391, f"Radio overflowed 390px viewport: {radio_box}"
            page_m.locator("#radio-toggle-drawer-btn").click()
            expect(page_m.locator("#atelier-radio")).to_have_class(re.compile(r"\bis-expanded\b"))
            page_m.keyboard.press("Escape")
            expect(page_m.locator("#atelier-radio")).not_to_have_class(re.compile(r"\bis-expanded\b"))

            expect(page_m.locator("#mobile-back-to-top")).to_be_visible()
            page_m.locator("#mobile-back-to-top").click()
            page_m.wait_for_function("() => window.scrollY < 100", timeout=5000)
            log_pass("Mobile ATELIER RADIO dock Escape close and #mobile-back-to-top verified")

            # 7. Full-page section overflow audit at 390x844 & 375x667
            for vp_w, vp_h in [(390, 844), (375, 667)]:
                page_m.set_viewport_size({"width": vp_w, "height": vp_h})
                page_m.wait_for_timeout(120)
                for sec_sel in ["#cover", ".preface", "#muses", "#salon", "#chronicle", "#stage-gallery", "#sanctuary", ".colophon"]:
                    page_m.locator(sec_sel).scroll_into_view_if_needed()
                    assert_no_horizontal_overflow(page_m, f"Mobile {vp_w}x{vp_h} ({sec_sel})")
                for tab_id in ["#tab-oracle", "#tab-pass", "#tab-letters", "#tab-quiz"]:
                    page_m.locator(tab_id).click()
                    assert_no_horizontal_overflow(page_m, f"Mobile {vp_w}x{vp_h} ({tab_id})")
            log_pass("Full-page zero horizontal overflow verified on 390x844 and 375x667")

            settle_lazy_images_and_network(page_m)
            mobile_ctx.close()

            # ------------------------------------------------------------------
            # F. Dedicated Six Member Profile Pages (/members/<id>) — Desktop & Mobile E2E
            # ------------------------------------------------------------------
            page.set_viewport_size({"width": 1440, "height": 900})
            settle_lazy_images_and_network(page)
            page.goto(base_url, wait_until="networkidle")

            # 1. Homepage profile links & Dossier modal -> /members/yujin
            expect(page.locator("#muses .muse-card__profile-link")).to_have_count(6)
            page.locator("#muses").scroll_into_view_if_needed()
            page.locator("#muses .muse-card").first.click()
            expect(page.locator("#member-modal")).to_have_attribute("aria-hidden", "false")
            expect(page.locator("#member-modal")).to_have_class(re.compile(r"\bis-open\b"))
            page.locator("#dossier-profile-link").click()
            expect(page).to_have_url(re.compile(r"/members/yujin$"))
            page.wait_for_load_state("networkidle")
            expect(page.locator("h1")).to_have_count(1)
            expect(page.locator("h1#member-name-en")).to_have_text("AN YUJIN")
            assert "安俞真" in page.title(), f"Expected '安俞真' in title, got {page.title()!r}"
            log_pass("Homepage #muses profile links (6) and #dossier-profile-link navigate to /members/yujin")

            # 2. All 6 member routes verification
            member_expectations = [
                ("yujin", "AN YUJIN", "安俞真"),
                ("gaeul", "GAEUL", "金秋天"),
                ("rei", "REI", "直井怜"),
                ("wonyoung", "JANG WONYOUNG", "張員瑛"),
                ("liz", "LIZ", "金志垣"),
                ("leeseo", "LEESEO", "李賢瑞"),
            ]
            distinct_accents: set[str] = set()
            for member_id, expected_en, expected_tc in member_expectations:
                route_url = f"{origin_url}/members/{member_id}"
                resp = page.goto(route_url, wait_until="networkidle")
                assert resp is not None and resp.status == 200, f"Expected HTTP 200 for {route_url}, got {resp and resp.status}"
                expect(page.locator("h1")).to_have_count(1)
                expect(page.locator("h1#member-name-en")).to_have_text(expected_en)
                assert expected_tc in page.title(), f"Expected {expected_tc!r} in title for {member_id}, got {page.title()!r}"

                page.wait_for_function(
                    f"""() => {{
                        const img = document.getElementById('member-portrait-img');
                        const src = img ? (img.getAttribute('src') || '') : '';
                        return Boolean(
                            img &&
                            src.includes('/assets/images/members/{member_id}.jpg') &&
                            img.complete &&
                            img.naturalWidth > 0
                        );
                    }}""",
                    timeout=10000,
                )

                accent = page.evaluate(
                    "() => getComputedStyle(document.body).getPropertyValue('--member-accent').trim().toLowerCase()"
                )
                assert accent, f"Expected non-empty --member-accent for {member_id}"
                distinct_accents.add(accent)

                milestones = page.locator("#member-milestones-list .member-milestone")
                milestone_count = milestones.count()
                assert milestone_count >= 5, f"Expected >=5 milestones for {member_id}, got {milestone_count}"
                for idx in range(milestone_count):
                    assert milestones.nth(idx).inner_text().strip() != ""

                credits = page.locator("#member-credits-list .member-credit-row")
                credit_count = credits.count()
                assert credit_count >= 4, f"Expected >=4 credit rows for {member_id}, got {credit_count}"
                for idx in range(credit_count):
                    assert credits.nth(idx).inner_text().strip() != ""

                stages_grid = page.locator("#member-stages-grid")
                stages_grid.scroll_into_view_if_needed()
                stages = stages_grid.locator(".member-stage-card")
                expect(stages).to_have_count(2)
                for idx in range(2):
                    stages.nth(idx).scroll_into_view_if_needed()
                    assert stages.nth(idx).inner_text().strip() != ""

                member_stage_photos = stages_grid.locator("img.member-stage-card__photo")
                expect(member_stage_photos).to_have_count(2)
                page.wait_for_function(
                    """() => {
                        const imgs = Array.from(document.querySelectorAll('#member-stages-grid img.member-stage-card__photo'));
                        return imgs.length === 2 && imgs.every((img) => img.complete);
                    }""",
                    timeout=10000,
                )
                member_stage_photo_meta = member_stage_photos.evaluate_all(
                    """(imgs) => imgs.map((img) => ({
                        src: img.getAttribute('src') || '',
                        complete: img.complete,
                        naturalWidth: img.naturalWidth,
                    }))"""
                )
                assert len(member_stage_photo_meta) == 2
                for item in member_stage_photo_meta:
                    assert "/assets/images/stages/" in item["src"], (
                        f"Expected /assets/images/stages/ in member stage photo src for {member_id}, got {item}"
                    )
                    assert (
                        item["complete"] is True and item["naturalWidth"] > 0
                    ), f"Broken member stage photo for {member_id}: {item}"

                minive_card = page.locator("#member-minive-card")
                expect(minive_card).to_be_visible()
                assert minive_card.inner_text().strip() != ""

            assert len(distinct_accents) == 6, f"Expected 6 distinct --member-accent values, got {distinct_accents}"
            log_pass("All 6 /members/<id> routes render with HTTP 200, portraits, distinct accents, milestones, credits, stages, and MINIVE")

            # 3. #member-switcher SPA switching (pushState + popstate)
            prev_url = page.url
            prev_name = page.locator("#member-name-en").inner_text().strip()
            page.evaluate("() => { window.__atelierSpaMarker = 'alive'; }")
            page.locator('#member-switcher a[data-member-id="wonyoung"]').click()
            expect(page).to_have_url(re.compile(r"/members/wonyoung$"))
            expect(page.locator("#member-name-en")).to_have_text("JANG WONYOUNG")
            page.wait_for_load_state("networkidle")
            assert page.evaluate("() => window.__atelierSpaMarker") == "alive", "Expected pushState SPA transition without reload"
            settle_lazy_images_and_network(page)

            page.go_back()
            expect(page).to_have_url(prev_url)
            expect(page.locator("#member-name-en")).to_have_text(prev_name)
            page.wait_for_load_state("networkidle")
            assert page.evaluate("() => window.__atelierSpaMarker") == "alive", "Expected popstate restore without reload"
            settle_lazy_images_and_network(page)
            log_pass("#member-switcher SPA pushState switching and popstate go_back() verified")

            # 4. Bias synchronization (/members/rei -> /)
            page.goto(f"{origin_url}/members/rei", wait_until="networkidle")
            bias_btn = page.locator("#member-bias-btn")
            bias_btn.click()
            expect(bias_btn).to_have_attribute("aria-pressed", "true")
            expect(bias_btn).to_have_class(re.compile(r"\bis-active\b"))
            expect(page.locator("#member-header-bias-badge")).to_contain_text("直井怜")

            settle_lazy_images_and_network(page)
            page.goto(base_url, wait_until="networkidle")
            expect(page.locator("#bias-indicator-text")).to_contain_text("直井怜")
            log_pass("Member Bias synchronization from /members/rei to homepage #bias-indicator-text verified")

            # 5. Quote cycling (/members/liz)
            page.goto(f"{origin_url}/members/liz", wait_until="networkidle")
            quote_card = page.locator("#member-quote-card")
            initial_quote_text = quote_card.inner_text().strip()
            assert initial_quote_text != ""
            page.locator("#member-next-quote-btn").click()
            expect(quote_card).not_to_have_text(initial_quote_text)
            assert quote_card.inner_text().strip() != ""
            page.locator("#member-stages-grid").scroll_into_view_if_needed()
            page.wait_for_function(
                """() => {
                    const imgs = Array.from(document.querySelectorAll('#member-stages-grid img.member-stage-card__photo'));
                    return imgs.length === 2 && imgs.every((img) => img.complete && img.naturalWidth > 0);
                }""",
                timeout=10000,
            )
            settle_lazy_images_and_network(page)
            log_pass("Quote cycling via #member-next-quote-btn verified on /members/liz")

            # 6. Live backend /api/letters integration on /members/gaeul & cross-view on /
            gaeul_url = f"{origin_url}/members/gaeul"
            page.goto(gaeul_url, wait_until="networkidle")
            expect(page.locator("#member-letters-sync-status")).to_have_class(re.compile(r"\bis-live\b"))
            expect(page.locator("#member-letters-sync-status")).to_contain_text("LIVE ARCHIVE")

            gaeul_author = "E2E Gaeul DIVE"
            gaeul_body = "秋天大姊〈Odd〉太迷人了，五週年快樂！"
            page.locator("#member-letter-author").fill(gaeul_author)
            page.locator("#member-letter-body").fill(gaeul_body)
            expect(page.locator("#member-letter-char-count")).to_have_text(f"{len(gaeul_body)} / 260")
            page.locator("#member-letter-submit").click()

            created_card = page.locator("#member-letters-list .member-letter-card--own").first
            expect(created_card).to_be_visible()
            expect(created_card).to_contain_text(gaeul_author)
            expect(created_card).to_contain_text(gaeul_body)
            expect(created_card.locator(".delete-note-btn")).to_be_visible()
            gaeul_letter_id = created_card.get_attribute("data-letter-id")
            assert gaeul_letter_id, "Expected data-letter-id on created member letter"

            settle_lazy_images_and_network(page)
            page.reload(wait_until="networkidle")
            expect(page.locator("#member-letters-sync-status")).to_have_class(re.compile(r"\bis-live\b"))
            reloaded_gaeul_card = page.locator(
                f'#member-letters-list .member-letter-card--own[data-letter-id="{gaeul_letter_id}"]'
            )
            expect(reloaded_gaeul_card).to_be_visible()
            expect(reloaded_gaeul_card).to_contain_text(gaeul_author)
            expect(reloaded_gaeul_card.locator(".delete-note-btn")).to_be_visible()

            # Creator's letter starts liked (1); toggle off -> 0, then toggle on -> 1 and verify persistence across reload
            gaeul_heart_btn = reloaded_gaeul_card.locator(".heart-btn")
            expect(gaeul_heart_btn).to_have_attribute("aria-pressed", "true")
            expect(gaeul_heart_btn).to_contain_text("1")
            gaeul_heart_btn.click()
            expect(gaeul_heart_btn).to_have_attribute("aria-pressed", "false")
            expect(gaeul_heart_btn).to_contain_text("0")
            gaeul_heart_btn.click()
            expect(gaeul_heart_btn).to_have_attribute("aria-pressed", "true")
            expect(gaeul_heart_btn).to_contain_text("1")

            settle_lazy_images_and_network(page)
            page.reload(wait_until="networkidle")
            expect(page.locator("#member-letters-sync-status")).to_have_class(re.compile(r"\bis-live\b"))
            persisted_heart_btn = page.locator(
                f'#member-letters-list .member-letter-card--own[data-letter-id="{gaeul_letter_id}"] .heart-btn'
            )
            expect(persisted_heart_btn).to_have_attribute("aria-pressed", "true")
            expect(persisted_heart_btn).to_contain_text("1")

            # Verify letter appears on homepage / under #sanctuary #tab-letters filtered to gaeul
            settle_lazy_images_and_network(page)
            page.goto(base_url, wait_until="networkidle")
            page.locator("#sanctuary").scroll_into_view_if_needed()
            page.locator("#tab-letters").click()
            expect(page.locator("#letters-sync-status")).to_have_class(re.compile(r"\bis-live\b"))
            page.locator("#letter-filter-select").select_option("gaeul")
            home_gaeul_note = page.locator(
                f'#letters-wall-grid .letter-note[data-letter-id="{gaeul_letter_id}"]'
            )
            expect(home_gaeul_note).to_be_visible()
            expect(home_gaeul_note).to_contain_text(gaeul_author)
            expect(home_gaeul_note).to_contain_text(gaeul_body)

            # Return to /members/gaeul, delete created letter, and verify persistence across reload
            settle_lazy_images_and_network(page)
            page.goto(gaeul_url, wait_until="networkidle")
            expect(page.locator("#member-letters-sync-status")).to_have_class(re.compile(r"\bis-live\b"))
            page.locator(
                f'#member-letters-list .member-letter-card--own[data-letter-id="{gaeul_letter_id}"] .delete-note-btn'
            ).click()
            expect(
                page.locator(
                    f'#member-letters-list .member-letter-card[data-letter-id="{gaeul_letter_id}"]'
                )
            ).to_have_count(0)

            settle_lazy_images_and_network(page)
            page.reload(wait_until="networkidle")
            expect(page.locator("#member-letters-sync-status")).to_have_class(re.compile(r"\bis-live\b"))
            expect(
                page.locator(
                    f'#member-letters-list .member-letter-card[data-letter-id="{gaeul_letter_id}"]'
                )
            ).to_have_count(0)
            log_pass("Live /api/letters submission, heart persistence, homepage sync, and deletion verified on /members/gaeul")

            # 7. Touch-enabled Mobile E2E (390x844 and 375x667)
            mobile_ctx_f = browser.new_context(
                viewport={"width": 390, "height": 844},
                has_touch=True,
                is_mobile=True,
            )
            page_mf = mobile_ctx_f.new_page()
            attach_network_and_error_guards(
                page_mf,
                page_errors,
                console_errors,
                failed_requests,
                bad_local_responses,
            )

            page_mf.goto(base_url, wait_until="networkidle")
            page_mf.locator("#mobile-menu-toggle").tap()
            expect(page_mf.locator("#mobile-nav")).to_have_class(re.compile(r"\bis-open\b"))
            drawer_pills = page_mf.locator("#mobile-nav .mobile-nav__muse-pill")
            expect(drawer_pills).to_have_count(6)
            wonyoung_pill = page_mf.locator('#mobile-nav .mobile-nav__muse-pill[href="/members/wonyoung"]')
            wonyoung_pill.tap()
            expect(page_mf).to_have_url(re.compile(r"/members/wonyoung$"))
            page_mf.wait_for_load_state("networkidle")
            expect(page_mf.locator("h1#member-name-en")).to_have_text("JANG WONYOUNG")
            log_pass("Mobile drawer 6 member pills & touch tap navigation to /members/wonyoung verified")

            member_sections = [
                "#member-hero",
                "#member-story",
                "#member-music",
                "#member-minive",
                "#member-letters",
                "#member-adjacent",
                ".member-colophon",
            ]
            for vp_w, vp_h in [(390, 844), (375, 667)]:
                page_mf.set_viewport_size({"width": vp_w, "height": vp_h})
                page_mf.wait_for_timeout(150)

                folio_box_m = page_mf.locator(".folio-bar").bounding_box()
                assert (
                    folio_box_m and folio_box_m["height"] <= 44
                ), f"Mobile {vp_w}x{vp_h}: expected single-line .folio-bar <= 44px, got {folio_box_m}"

                for sec_sel in member_sections:
                    page_mf.locator(sec_sel).scroll_into_view_if_needed()
                    assert_no_horizontal_overflow(page_mf, f"Member mobile {vp_w}x{vp_h} ({sec_sel})")

                for target_sel in ["#member-bias-btn", "#member-next-quote-btn", "#member-letter-submit"]:
                    btn_loc = page_mf.locator(target_sel)
                    btn_loc.scroll_into_view_if_needed()
                    box = btn_loc.bounding_box()
                    assert (
                        box and box["height"] >= 44
                    ), f"Mobile {vp_w}x{vp_h}: expected {target_sel} height >= 44px, got {box}"

                switcher_pills = page_mf.locator("#member-switcher a")
                expect(switcher_pills).to_have_count(6)
                for idx in range(6):
                    pill_box = switcher_pills.nth(idx).bounding_box()
                    assert (
                        pill_box and pill_box["height"] >= 44
                    ), f"Mobile {vp_w}x{vp_h}: expected #member-switcher a[{idx}] height >= 44px, got {pill_box}"

                letter_input_fonts = page_mf.evaluate(
                    """() => ['member-letter-author', 'member-letter-body'].map(
                        id => parseFloat(getComputedStyle(document.getElementById(id)).fontSize)
                    )"""
                )
                assert all(
                    sz >= 16 for sz in letter_input_fonts
                ), f"Mobile {vp_w}x{vp_h}: expected >=16px font-size on member letter inputs, got {letter_input_fonts}"

                page_mf.evaluate("() => window.scrollTo(0, 720)")
                page_mf.wait_for_function("() => window.scrollY > 500", timeout=5000)
                expect(page_mf.locator("#member-back-to-top")).to_be_visible()
                page_mf.locator("#member-back-to-top").tap()
                page_mf.wait_for_function("() => window.scrollY < 100", timeout=5000)

            page_mf.locator("#member-stages-grid").scroll_into_view_if_needed()
            page_mf.wait_for_function(
                """() => {
                    const imgs = Array.from(document.querySelectorAll('#member-stages-grid img.member-stage-card__photo'));
                    return imgs.length === 2 && imgs.every((img) => img.complete && img.naturalWidth > 0);
                }""",
                timeout=10000,
            )
            settle_lazy_images_and_network(page_mf)
            mobile_ctx_f.close()
            log_pass("Touch-enabled mobile E2E on /members/wonyoung passed at 390x844 & 375x667")

            # ------------------------------------------------------------------
            # G. Security Defense & Updated Yujin Portrait E2E
            # ------------------------------------------------------------------
            # 1. Verify security headers, /robots.txt, 403 FORBIDDEN_ORIGIN, and 415 UNSUPPORTED_MEDIA_TYPE
            #    using context.request so page response/console error listeners stay clean.
            for route_label, route_url in [
                ("GET /", base_url),
                ("GET /members/yujin", f"{origin_url}/members/yujin"),
            ]:
                sec_resp = context.request.get(route_url)
                assert sec_resp.status == 200, f"{route_label}: expected 200, got {sec_resp.status}"
                sec_headers = {k.lower(): v for k, v in sec_resp.headers.items()}
                assert sec_headers.get("content-security-policy"), (
                    f"{route_label}: missing content-security-policy"
                )
                assert sec_headers.get("x-frame-options") == "DENY", (
                    f"{route_label}: expected x-frame-options == 'DENY', got {sec_headers.get('x-frame-options')!r}"
                )
                assert sec_headers.get("x-content-type-options") == "nosniff", (
                    f"{route_label}: expected x-content-type-options == 'nosniff', got {sec_headers.get('x-content-type-options')!r}"
                )
                assert sec_headers.get("referrer-policy"), f"{route_label}: missing referrer-policy"
                assert sec_headers.get("permissions-policy"), f"{route_label}: missing permissions-policy"

            robots_resp = context.request.get(f"{origin_url}/robots.txt")
            assert robots_resp.status == 200, f"GET /robots.txt: expected 200, got {robots_resp.status}"
            assert "Disallow: /api/" in robots_resp.text(), (
                f"Expected 'Disallow: /api/' in /robots.txt, got {robots_resp.text()!r}"
            )

            cross_origin_resp = context.request.post(
                f"{origin_url}/api/letters",
                headers={
                    "Origin": "https://evil-attacker.example",
                    "Content-Type": "application/json",
                    "X-Atelier-Client": "atelier-ive-web",
                    "X-Atelier-Device-Token": "e2e_sec_probe_token_0123456789",
                },
                data='{"to":"OT6","author":"Attacker","body":"Cross origin probe","website":""}',
            )
            assert cross_origin_resp.status == 403, (
                f"Expected 403 for cross-origin POST /api/letters, got {cross_origin_resp.status}"
            )
            assert cross_origin_resp.json()["error"]["code"] == "FORBIDDEN_ORIGIN"

            plain_ct_resp = context.request.post(
                f"{origin_url}/api/letters",
                headers={
                    "Origin": origin_url,
                    "Content-Type": "text/plain",
                    "X-Atelier-Client": "atelier-ive-web",
                    "X-Atelier-Device-Token": "e2e_sec_probe_token_0123456789",
                },
                data='{"to":"OT6","author":"Tester","body":"Plain text probe","website":""}',
            )
            assert plain_ct_resp.status == 415, (
                f"Expected 415 for text/plain POST /api/letters, got {plain_ct_resp.status}"
            )
            assert plain_ct_resp.json()["error"]["code"] == "UNSUPPORTED_MEDIA_TYPE"
            log_pass("Security headers, /robots.txt, 403 FORBIDDEN_ORIGIN, and 415 UNSUPPORTED_MEDIA_TYPE verified")

            # 2. Homepage #letters-security-badge, client-side XSS spam guard, and Yujin 460x613 portrait
            page.set_viewport_size({"width": 1440, "height": 900})
            page.goto(base_url, wait_until="networkidle")
            page.locator("#sanctuary").scroll_into_view_if_needed()
            page.locator("#tab-letters").click()
            expect(page.locator("#letters-sync-status")).to_have_class(re.compile(r"\bis-live\b"))
            expect(page.locator("#letters-wall-grid .letter-note")).to_have_count(4)
            expect(page.locator("#letters-security-badge")).to_be_visible()

            page.locator("#letter-author-input").fill("XSS Test")
            page.locator("#letter-body-input").fill("<script>alert(1)</script> test")
            page.locator("#letter-submit-btn").click()
            expect(page.locator("#atelier-toast")).to_be_visible()
            expect(page.locator("#atelier-toast")).to_have_class(re.compile(r"\bis-visible\b"))
            expect(page.locator("#letters-wall-grid .letter-note")).to_have_count(4)

            yujin_card_img = page.locator('#muses .muse-card[data-member-id="yujin"] img')
            yujin_card_img.scroll_into_view_if_needed()
            page.wait_for_function(
                """() => {
                    const img = document.querySelector('#muses .muse-card[data-member-id="yujin"] img');
                    return Boolean(img && img.complete && img.naturalWidth > 0);
                }""",
                timeout=10000,
            )
            yujin_home_dims = yujin_card_img.evaluate(
                "el => ({ complete: el.complete, naturalWidth: el.naturalWidth, naturalHeight: el.naturalHeight })"
            )
            assert (
                yujin_home_dims["complete"]
                and yujin_home_dims["naturalWidth"] == 460
                and yujin_home_dims["naturalHeight"] == 613
            ), f"Expected homepage Yujin portrait 460x613, got {yujin_home_dims}"
            log_pass("Homepage #letters-security-badge, client XSS spam guard, and Yujin 460x613 portrait verified")

            # 3. /members/yujin security badge, 460x613 portrait, and mobile 390x844 overflow checks
            settle_lazy_images_and_network(page)
            page.goto(f"{origin_url}/members/yujin", wait_until="networkidle")
            expect(page.locator("#member-letters-security-badge")).to_be_visible()
            page.wait_for_function(
                """() => {
                    const img = document.getElementById('member-portrait-img');
                    return Boolean(img && img.complete && img.naturalWidth > 0);
                }""",
                timeout=10000,
            )
            yujin_member_dims = page.locator("#member-portrait-img").evaluate(
                "el => ({ complete: el.complete, naturalWidth: el.naturalWidth, naturalHeight: el.naturalHeight })"
            )
            assert (
                yujin_member_dims["complete"]
                and yujin_member_dims["naturalWidth"] == 460
                and yujin_member_dims["naturalHeight"] == 613
            ), f"Expected /members/yujin #member-portrait-img 460x613, got {yujin_member_dims}"

            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(150)
            page.locator("#member-letters-security-badge").scroll_into_view_if_needed()
            expect(page.locator("#member-letters-security-badge")).to_be_visible()
            assert_no_horizontal_overflow(page, "Section G Mobile 390x844 (/members/yujin #member-letters)")

            settle_lazy_images_and_network(page)
            page.goto(base_url, wait_until="networkidle")
            page.locator("#sanctuary").scroll_into_view_if_needed()
            page.locator("#tab-letters").click()
            expect(page.locator("#letters-wall-grid")).to_be_visible()
            page.locator("#letters-security-badge").scroll_into_view_if_needed()
            expect(page.locator("#letters-security-badge")).to_be_visible()
            assert_no_horizontal_overflow(page, "Section G Mobile 390x844 (/ #letters-wall-grid)")
            log_pass("Section G /members/yujin 460x613 portrait, #member-letters-security-badge, and mobile 390x844 overflow verified")

            settle_lazy_images_and_network(page)

            # ------------------------------------------------------------------
            # H. 演唱會專區 / Concert Vault (/concerts) E2E
            # ------------------------------------------------------------------
            run_concert_vault_suite(
                browser,
                origin_url,
                attach_network_and_error_guards,
                page_errors,
                console_errors,
                failed_requests,
                bad_local_responses,
            )

            # ------------------------------------------------------------------
            # I. Motion layer (Anime.js) guardrails E2E
            # ------------------------------------------------------------------
            run_motion_suite(
                browser,
                origin_url,
                attach_network_and_error_guards,
                page_errors,
                console_errors,
                failed_requests,
                bad_local_responses,
            )

            browser.close()

        failed_requests[:] = [item for item in failed_requests if "ERR_ABORTED" not in item]

        assert not page_errors, f"Uncaught page errors: {page_errors}"
        assert not console_errors, f"Console errors: {console_errors}"
        assert not failed_requests, f"Failed requests: {failed_requests}"
        assert not bad_local_responses, f"Non-2xx local responses: {bad_local_responses}"
        log_pass("Zero pageerrors, zero console errors, and all local responses HTTP 2xx")
        return 0

    except Exception as exc:
        print(f"[FAIL] {exc}", file=sys.stderr)
        if page_errors:
            print(f"Page errors: {page_errors}", file=sys.stderr)
        if console_errors:
            print(f"Console errors: {console_errors}", file=sys.stderr)
        if failed_requests:
            print(f"Failed requests: {failed_requests}", file=sys.stderr)
        if bad_local_responses:
            print(f"Bad local responses: {bad_local_responses}", file=sys.stderr)
        return 1
    finally:
        if server_proc.poll() is None:
            server_proc.terminate()
            try:
                server_proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                server_proc.kill()
                server_proc.wait(timeout=2)
        shutil.rmtree(tmpdir, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
