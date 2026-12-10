import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { forAll, genInt } from "./_lib/prop.mjs";
import { DISTANCE, DURATION, LIMITS, SCALE, SCROLL, STAGGER, cappedStaggerStep } from "../../scripts/motion/tokens.js";
import cards from "../../scripts/motion/cards.js";
import {
  BUTTON_LIFT_PX, CARD_SELECTOR, ENTER_RATIO, FEEDBACK, GRID_SPECS, HOVER_BUTTON_SELECTOR, NEVER_SELECTOR, PRESS_SELECTOR,
  TAB_KEY_ATTRS, TAB_SELECTOR, TILT_MAX_DEG, classifyBox, directChildSelector, feedbackTarget, gridColumns, intersectsViewport, maxGridDistance, newItemFlags,
  newItemIds, parseEnterRatio, readInlineMotion, shouldAnimateBatch, staggerPlan, textKey, tiltFor
} from "../../scripts/motion/cards-helpers.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const read = (rel) => fs.readFileSync(path.join(repoRoot, rel), "utf8");
/** Split a selector list on top-level commas (keeps `:is(a, b)` intact). */
const selectorList = (list) => {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const ch of list) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
};

test("cards module keeps its contract name and touches no DOM at import time", () => {
  assert.equal(cards.name, "cards");
  assert.deepEqual([...cards.pages].sort(), ["concerts", "home", "member"]);
  assert.equal(typeof cards.setup, "function");
  assert.equal(typeof globalThis.document, "undefined", "importing the module must not need a DOM");
});

test("entrance line comes from SCROLL.enter", () => {
  assert.equal(parseEnterRatio(SCROLL.enter), 0.88);
  assert.equal(ENTER_RATIO, parseEnterRatio(SCROLL.enter));
  assert.equal(parseEnterRatio("top bottom"), 1);
  assert.equal(parseEnterRatio("150% top"), 1);
  assert.equal(parseEnterRatio(undefined), 1);
});

test("gridColumns counts the items sharing the first row", () => {
  assert.equal(gridColumns([]), 0);
  assert.equal(gridColumns([12]), 1);
  assert.equal(gridColumns([0, 0, 0, 320, 320, 640]), 3);
  assert.equal(gridColumns([0, 0.4, 0.9, 210]), 3, "sub-pixel offsets stay in one row");
  assert.equal(gridColumns([5, 5, 5, 5]), 4);
  assert.equal(gridColumns([0, 300, 600]), 1, "a list is one column");
});

test("maxGridDistance measures the farthest cell from the first one", () => {
  assert.equal(maxGridDistance(0, 3), 0);
  assert.equal(maxGridDistance(1, 3), 0);
  assert.equal(maxGridDistance(3, 3), 2);
  assert.equal(maxGridDistance(6, 3), Math.sqrt(5));
  assert.equal(maxGridDistance(4, 2), Math.sqrt(2));
  assert.equal(maxGridDistance(5, 1), 4);
});

test("staggerPlan never exceeds STAGGER.maxTotal nor LIMITS.maxStaggerItems (property)", async () => {
  await forAll(
    "stagger plan budget",
    (rng) => [genInt(0, 80)(rng), genInt(1, 12)(rng), genInt(0, 240)(rng)],
    ([count, cols, step]) => {
      const plan = staggerPlan(count, { cols, step });
      if (count < 1) return plan === null;
      if (!plan) return false;
      const fits = plan.cols * plan.rows >= plan.animated && plan.cols <= plan.animated;
      return plan.animated === Math.min(count, LIMITS.maxStaggerItems)
        && plan.spread <= STAGGER.maxTotal
        && plan.step <= step
        && plan.step >= 0
        && fits
        && plan.spread + DURATION.base <= LIMITS.maxEntranceMs;
    },
    { runs: 400 }
  );
});

test("staggerPlan matches cappedStaggerStep for lists and is skipped under reduced motion", () => {
  for (const n of [1, 2, 6, 9, 24]) {
    const plan = staggerPlan(n, { cols: n });
    assert.ok(plan);
    assert.ok(Math.abs(plan.step - cappedStaggerStep(n)) < 0.001, `n=${n}`);
  }
  const big = staggerPlan(40);
  assert.equal(big?.animated, LIMITS.maxStaggerItems);
  assert.equal(staggerPlan(8, { reduced: true }), null);
  assert.equal(staggerPlan(0), null);
  const grid = staggerPlan(8, { cols: 4, step: STAGGER.base });
  assert.deepEqual([grid?.cols, grid?.rows], [4, 2]);
  assert.equal(grid?.step, STAGGER.base, "small grids keep the base rhythm");
});

test("shouldAnimateBatch respects LIMITS.maxStaggerItems", () => {
  assert.equal(shouldAnimateBatch(0), false);
  assert.equal(shouldAnimateBatch(1), true);
  assert.equal(shouldAnimateBatch(LIMITS.maxStaggerItems), true);
  assert.equal(shouldAnimateBatch(LIMITS.maxStaggerItems + 1), false);
});

test("newItemIds / newItemFlags diff renders as multisets", () => {
  assert.deepEqual(newItemIds([], ["a", "b"]), ["a", "b"]);
  assert.deepEqual(newItemIds(["a", "b", "c"], ["c", "a", "b"]), [], "sorting adds nothing");
  assert.deepEqual(newItemIds(["a", "b", "c"], ["b"]), [], "filtering adds nothing");
  assert.deepEqual(newItemIds(["b"], ["a", "b", "c"]), ["a", "c"]);
  assert.deepEqual(newItemFlags(["x"], ["x", "x"]), [false, true], "duplicates are counted");
  assert.deepEqual(newItemFlags(["new", "a"], ["new2", "new", "a"]), [true, false, false]);
});

test("newItemIds is empty for any permutation and bounded below by growth (property)", async () => {
  await forAll(
    "render diff",
    (rng) => [genInt(0, 12)(rng), genInt(0, 12)(rng), genInt(1, 9999)(rng)],
    ([a, b, seed]) => {
      const prev = Array.from({ length: a }, (_, i) => `k${(i * seed) % 7}`);
      const next = Array.from({ length: b }, (_, i) => `k${(i * (seed + 3)) % 9}`);
      const shuffled = [...prev].reverse();
      return newItemIds(prev, shuffled).length === 0 && newItemIds(prev, next).length >= next.length - prev.length;
    },
    { runs: 300 }
  );
});

test("classifyBox / intersectsViewport place grids against the entrance line", () => {
  const vh = 1000;
  assert.equal(classifyBox(null, vh), "hidden");
  assert.equal(classifyBox({ top: 0, bottom: 0, hidden: true }, vh), "hidden");
  assert.equal(classifyBox({ top: -900, bottom: -1 }, vh), "above");
  assert.equal(classifyBox({ top: -50, bottom: 400 }, vh), "in");
  assert.equal(classifyBox({ top: 879, bottom: 1300 }, vh), "in");
  assert.equal(classifyBox({ top: 880, bottom: 1300 }, vh), "below");
  assert.equal(intersectsViewport({ top: 990, bottom: 1300 }, vh), true);
  assert.equal(intersectsViewport({ top: 1000, bottom: 1300 }, vh), false);
  assert.equal(intersectsViewport({ top: -400, bottom: 0 }, vh), false);
  assert.equal(intersectsViewport({ top: 10, bottom: 20, hidden: true }, vh), false);
});

test("readInlineMotion continues from the values Anime.js inlined", () => {
  const start = { opacity: 0, y: DISTANCE.md, scale: SCALE.enter };
  assert.deepEqual(readInlineMotion("", "", start), start);
  assert.deepEqual(readInlineMotion("0.42", "translateY(9.5px) scale(0.985)", start), { opacity: 0.42, y: 9.5, scale: 0.985 });
  assert.deepEqual(readInlineMotion("1.4", "translateY(-2px)", start), { opacity: 1, y: -2, scale: SCALE.enter });
});

test("feedback targets and tilt are derived from tokens and stay restrained", () => {
  assert.deepEqual(feedbackTarget({}), { y: 0, scale: 1 });
  assert.deepEqual(feedbackTarget({ hover: true }), { y: -DISTANCE.xs, scale: SCALE.hover });
  assert.deepEqual(feedbackTarget({ hover: true, press: true }), { y: 0, scale: SCALE.press });
  assert.ok(FEEDBACK.popPeak > 1 && FEEDBACK.popPeak < SCALE.pop);
  assert.equal(TILT_MAX_DEG, DISTANCE.xs / 2);
  assert.equal(tiltFor(0), 0);
  assert.equal(tiltFor(Number.NaN), 0);
  assert.equal(tiltFor(1e6), TILT_MAX_DEG);
  assert.equal(tiltFor(-1e6), -TILT_MAX_DEG);
  assert.ok(tiltFor(DISTANCE.xs / 2) > 0 && tiltFor(DISTANCE.xs / 2) < TILT_MAX_DEG);
});

test("button hover target: legacy 1px lift, press wins, cards stay the default kind", () => {
  assert.equal(BUTTON_LIFT_PX, 1);
  assert.deepEqual(FEEDBACK.buttonHover, { y: -BUTTON_LIFT_PX, scale: 1 });
  assert.ok(Object.isFrozen(FEEDBACK.buttonHover));
  assert.ok(Math.abs(FEEDBACK.buttonHover.y) < Math.abs(FEEDBACK.hover.y), "buttons rise less than cards");
  for (const kind of ["card", "button", undefined]) {
    for (const hover of [false, true]) {
      for (const press of [false, true]) {
        const expected = press ? FEEDBACK.press
          : hover ? (kind === "button" ? FEEDBACK.buttonHover : FEEDBACK.hover)
            : FEEDBACK.rest;
        assert.equal(feedbackTarget({ hover, press, kind }), expected, `hover=${hover} press=${press} kind=${kind}`);
      }
    }
  }
});

test("every neutralized legacy hover lift is re-created by a spring (CSS <-> JS parity)", () => {
  const css = read("styles/motion.css");
  const section = css.slice(css.indexOf("/* ===== [cards]"), css.indexOf("/* ===== [/cards]")).replace(/\/\*[\s\S]*?\*\//g, "");
  const neutralized = [...section.matchAll(/([^{}]+)\{\s*transform\s*:\s*none\s*;?\s*\}/g)]
    .flatMap(([, selector]) => selectorList(selector.replace(/@media[^{]*\{/g, "").trim()))
    .filter((part) => part.endsWith(":hover"))
    .map((part) => part.replace(/^html\.motion-ok\s+/, "").replace(/:hover$/, ""));
  const buttons = selectorList(HOVER_BUTTON_SELECTOR);
  const cardsList = selectorList(CARD_SELECTOR);
  assert.ok(neutralized.length > buttons.length, "the [cards] CSS hands legacy hover transforms over");
  for (const sel of neutralized) {
    assert.ok(buttons.includes(sel) || cardsList.some((card) => sel.endsWith(card)), `${sel} lost its hover lift`);
  }
  for (const sel of buttons) assert.ok(neutralized.includes(sel), `${sel} is lifted by JS but its CSS lift is not neutralized`);

  const legacy = ["styles/main.css", "styles/member-page.css"].map(read).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...legacy.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const lift = `translateY(${FEEDBACK.buttonHover.y}px)`;
  for (const sel of buttons) {
    const own = rules.filter(([, selector]) => selectorList(selector.trim()).includes(`${sel}:hover`));
    assert.ok(own.some(([, , body]) => body.includes(lift)), `${sel}:hover legacy lift is ${lift}`);
  }
  const press = selectorList(PRESS_SELECTOR);
  for (const sel of buttons) {
    const bare = sel.replace(/^[a-z]+(?=#)/, "");
    assert.ok(press.includes(bare), `${sel} also gets press feedback`);
  }
});

test("selector lists never target legacy-owned transforms and tabs are pressable", () => {
  const never = selectorList(NEVER_SELECTOR);
  for (const list of [CARD_SELECTOR, HOVER_BUTTON_SELECTOR, PRESS_SELECTOR, TAB_SELECTOR]) {
    for (const sel of selectorList(list)) for (const banned of never) assert.ok(!sel.includes(banned), `${sel} targets ${banned}`);
  }
  const press = new Set(selectorList(PRESS_SELECTOR));
  for (const tab of selectorList(TAB_SELECTOR)) assert.ok(press.has(tab), `${tab} must also get press feedback`);
  assert.ok(!selectorList(CARD_SELECTOR).some((s) => s.includes("member-credit-row")), "hairline rows are not lifted");
  assert.ok(TAB_KEY_ATTRS.includes("data-member-id"), "re-rendered switcher pills are found again");
  assert.equal(directChildSelector(".a, .b[data-x]"), ":scope > .a, :scope > .b[data-x]");
  assert.equal(textKey("  Hello \n  world "), "text:Hello world");
});

test("grid specs point at real containers on the right page", () => {
  const pages = { home: read("index.html"), member: read("member.html"), concerts: read("concerts.html") };
  const ids = new Set();
  for (const spec of GRID_SPECS) {
    assert.ok(!ids.has(spec.id), `duplicate grid id ${spec.id}`);
    ids.add(spec.id);
    const html = pages[spec.page];
    assert.ok(html, `unknown page ${spec.page}`);
    const hook = spec.container.startsWith("#") ? `id="${spec.container.slice(1)}"` : `class="${spec.container.slice(1)}"`;
    assert.ok(html.includes(hook), `${spec.container} missing from ${spec.page}`);
    assert.ok(!spec.items.includes(".reveal"), `${spec.id} must not animate .reveal elements`);
  }
  assert.ok(GRID_SPECS.find((s) => s.id === "letters")?.transient, "letter skeletons are never animated");
});

test("[cards] CSS stays inside its markers and scopes every rule under html.motion-ok", () => {
  const css = read("styles/motion.css");
  const start = css.indexOf("/* ===== [cards]");
  const end = css.indexOf("/* ===== [/cards]");
  assert.ok(start !== -1 && end > start, "cards section markers present");
  const section = css.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks = [...section.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  assert.ok(blocks.length > 0);
  for (const [, rawSelector, body] of blocks) {
    const selector = rawSelector.replace(/@media[^{]*\{/g, "").trim();
    if (!selector) continue;
    for (const part of selectorList(selector)) {
      assert.match(part, /^html\.motion-ok\s/, `unscoped selector "${part}"`);
    }
    assert.ok(!/opacity\s*:\s*0/.test(body), "cards CSS never hides content itself");
  }
  const outside = css.slice(0, start) + css.slice(end);
  assert.ok(!/data-motion-drag|member-adjacent-card|muse-card/.test(outside), "cards selectors only live in the cards section");
});
