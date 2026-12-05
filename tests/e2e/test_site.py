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
        lambda req: failed_requests.append(f"{req.url} ({req.failure})"),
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

    assert len(results) >= 8, f"Expected >= 8 visible local images, got {len(results)}"
    for item in results:
        assert (
            item["complete"] and item["naturalWidth"] > 0
        ), f"Broken local image: {item}"
    return len(results)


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

            page_b.reload(wait_until="load")
            page_b.locator("#sanctuary").scroll_into_view_if_needed()
            page_b.locator("#tab-letters").click()
            expect(page_b.locator("#letters-wall-grid .letter-note")).to_have_count(4)
            expect(
                page_b.locator(
                    f'#letters-wall-grid .letter-note[data-letter-id="{created_letter_id}"]'
                )
            ).to_have_count(0)
            context_b.close()
            log_pass("Letters filter/sort & owner deletion propagate cleanly across visitors")

            # ------------------------------------------------------------------
            # B. Stage Gallery (#stage-gallery)
            # ------------------------------------------------------------------
            page.locator("#stage-gallery").scroll_into_view_if_needed()
            stage_cards = page.locator("#stage-gallery .stage-card")
            expect(stage_cards).to_have_count(8)
            log_pass("Stage Gallery renders 8 cards initially")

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
            first_open_btn = stage_cards.first.locator(".stage-card__open-btn")
            first_open_btn.click()
            stage_modal = page.locator("#stage-modal")
            expect(stage_modal).to_have_attribute("aria-hidden", "false")
            expect(stage_modal).to_have_class(re.compile(r"\bis-open\b"))
            track_count = stage_modal.locator(".stage-playbill__track").count()
            assert track_count > 0, "Expected playbill setlist tracks inside #stage-modal"

            first_modal_title = page.locator("#stage-modal-title").inner_text().strip()
            page.keyboard.press("ArrowRight")
            expect(page.locator("#stage-modal-title")).not_to_have_text(first_modal_title)
            second_modal_title = page.locator("#stage-modal-title").inner_text().strip()
            assert second_modal_title != ""
            log_pass(
                f"Stage Playbill modal opens ({track_count} tracks) & ArrowRight navigates ({first_modal_title} -> {second_modal_title})"
            )

            # Save stage and verify persistence across reload
            before_radio_title = page.locator("#radio-track-title").inner_text().strip()
            page.locator("#stage-modal-save-btn").click()
            expect(page.locator("#stage-saved-count")).to_have_text("1")

            page.keyboard.press("Escape")
            expect(stage_modal).to_have_attribute("aria-hidden", "true")

            page.reload(wait_until="load")
            expect(page.locator("#stage-saved-count")).to_have_text("1")
            log_pass("Saved stage count persists across page reload")

            # Filter by saved toggle & test play button in modal
            page.locator("#stage-gallery").scroll_into_view_if_needed()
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

            mobile_ctx.close()
            browser.close()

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
