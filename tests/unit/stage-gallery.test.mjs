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

function loadAtelierData() {
  const code = fs.readFileSync(path.join(repoRoot, "scripts/data.js"), "utf8");
  const context = { window: {} };
  vm.runInNewContext(code, context, { filename: "scripts/data.js" });
  return context.window.ATELIER_DATA;
}

const atelierData = loadAtelierData();
const stageData = require("../../scripts/stage-data.js");
const stageGallery = require("../../scripts/stage-gallery.js");

const {
  filterStages,
  getStageStats,
  toggleSavedStage,
  getAdjacentStageIndex,
  validateStageData
} = stageGallery;

test("ATELIER_DATA and stageData load with expected shape", () => {
  assert.ok(atelierData && Array.isArray(atelierData.discography));
  assert.ok(Array.isArray(atelierData.soundtrack));
  assert.ok(stageData && Array.isArray(stageData.stages));
  assert.equal(stageData.stages.length, 8);
});

test("filterStages handles 'all', category filters, savedOnly, and combined intersection", () => {
  const stages = stageData.stages;

  const allStages = filterStages(stages, "all", false, []);
  assert.equal(allStages.length, 8);

  const categories = ["tour", "festival", "awards", "showcase"];
  let categoryTotal = 0;
  const byCat = {};

  for (const cat of categories) {
    const filtered = filterStages(stages, cat, false, []);
    assert.ok(filtered.length > 0, `Expected at least 1 stage for category "${cat}"`);
    assert.ok(
      filtered.every((s) => s.category === cat),
      `Every filtered stage must have category "${cat}"`
    );
    byCat[cat] = filtered;
    categoryTotal += filtered.length;
  }

  assert.equal(categoryTotal, stages.length);

  const tourId = byCat.tour[0].id;
  const festivalId = byCat.festival[0].id;
  const savedIds = [tourId, festivalId];

  const savedAll = filterStages(stages, "all", true, savedIds);
  assert.deepEqual(
    savedAll.map((s) => s.id),
    stages.filter((s) => savedIds.includes(s.id)).map((s) => s.id)
  );
  assert.equal(savedAll.length, 2);

  const savedTour = filterStages(stages, "tour", true, savedIds);
  assert.deepEqual(
    savedTour.map((s) => s.id),
    [tourId]
  );

  const savedAwards = filterStages(stages, "awards", true, savedIds);
  assert.deepEqual(savedAwards, []);

  const savedEmpty = filterStages(stages, "all", true, []);
  assert.deepEqual(savedEmpty, []);
});

test("getStageStats returns accurate total, savedCount, and byCategory counts", () => {
  const stages = stageData.stages;

  const emptyStats = getStageStats(stages, []);
  assert.equal(emptyStats.total, 8);
  assert.equal(emptyStats.savedCount, 0);
  assert.deepEqual(emptyStats.byCategory, {
    tour: stages.filter((s) => s.category === "tour").length,
    festival: stages.filter((s) => s.category === "festival").length,
    awards: stages.filter((s) => s.category === "awards").length,
    showcase: stages.filter((s) => s.category === "showcase").length
  });

  const savedIds = [stages[0].id, stages[3].id, stages[6].id];
  const savedStats = getStageStats(stages, savedIds);
  assert.equal(savedStats.total, 8);
  assert.equal(savedStats.savedCount, 3);
  assert.equal(
    savedStats.byCategory.tour +
      savedStats.byCategory.festival +
      savedStats.byCategory.awards +
      savedStats.byCategory.showcase,
    savedStats.total
  );
});

test("toggleSavedStage is pure and toggles stage IDs cleanly", () => {
  const idA = stageData.stages[0].id;
  const idB = stageData.stages[1].id;
  const initial = [idA];

  const afterAdd = toggleSavedStage(initial, idB);
  assert.deepEqual(initial, [idA], "input array must not be mutated when adding");
  assert.notStrictEqual(afterAdd, initial);
  assert.deepEqual(afterAdd, [idA, idB]);

  const afterRemove = toggleSavedStage(afterAdd, idA);
  assert.deepEqual(afterAdd, [idA, idB], "input array must not be mutated when removing");
  assert.notStrictEqual(afterRemove, afterAdd);
  assert.deepEqual(afterRemove, [idB]);
});

test("getAdjacentStageIndex wraps forward and backward and handles total <= 0", () => {
  assert.equal(getAdjacentStageIndex(0, 1, 8), 1);
  assert.equal(getAdjacentStageIndex(7, 1, 8), 0);
  assert.equal(getAdjacentStageIndex(0, -1, 8), 7);
  assert.equal(getAdjacentStageIndex(3, -1, 8), 2);
  assert.equal(getAdjacentStageIndex(0, 1, 1), 0);
  assert.equal(getAdjacentStageIndex(0, -1, 1), 0);
  assert.equal(getAdjacentStageIndex(0, 1, 0), -1);
  assert.equal(getAdjacentStageIndex(0, -1, -4), -1);
});

test("validateStageData passes on real data and flags invalid eraId and trackId", () => {
  const validResult = validateStageData(stageData, atelierData);
  assert.deepEqual(validResult, { valid: true, errors: [] });

  const badEraData = {
    ...stageData,
    stages: stageData.stages.map((s, idx) =>
      idx === 0 ? { ...s, eraId: "non-existent-era" } : { ...s }
    )
  };
  const badEraResult = validateStageData(badEraData, atelierData);
  assert.equal(badEraResult.valid, false);
  assert.ok(badEraResult.errors.length > 0);

  const badTrackData = {
    ...stageData,
    stages: stageData.stages.map((s, idx) =>
      idx === 0 ? { ...s, trackId: "non-existent-track" } : { ...s }
    )
  };
  const badTrackResult = validateStageData(badTrackData, atelierData);
  assert.equal(badTrackResult.valid, false);
  assert.ok(badTrackResult.errors.length > 0);
});
