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
const quizData = require("../../scripts/quiz-data.js");
const soulQuiz = require("../../scripts/soul-quiz.js");

const { getQuizProgress, computeQuizResult, validateQuizData } = soulQuiz;

const TARGET_ERAS = [
  "love-dive",
  "ive-ive",
  "ive-empathy",
  "ive-switch",
  "revive-plus",
  "looks-can-kill"
];

function pickAnswersForEra(questions, targetEra) {
  return questions.map((q) => {
    let bestIdx = 0;
    let bestScore = -Infinity;
    let bestMargin = -Infinity;

    q.options.forEach((opt, idx) => {
      const weights = opt.eraWeights || {};
      const targetWeight = typeof weights[targetEra] === "number" ? weights[targetEra] : 0;
      const otherWeights = Object.entries(weights)
        .filter(([key]) => key !== targetEra)
        .map(([, val]) => (typeof val === "number" ? val : 0));
      const maxOther = otherWeights.length > 0 ? Math.max(...otherWeights) : 0;
      const margin = targetWeight - maxOther;

      if (targetWeight > bestScore || (targetWeight === bestScore && margin > bestMargin)) {
        bestScore = targetWeight;
        bestMargin = margin;
        bestIdx = idx;
      }
    });

    return bestIdx;
  });
}

test("getQuizProgress handles empty, partial, sparse, and complete answer arrays", () => {
  const empty = getQuizProgress([], 6);
  assert.equal(empty.answeredCount, 0);
  assert.equal(empty.total, 6);
  assert.equal(empty.percent, 0);
  assert.equal(empty.isComplete, false);

  const partial = getQuizProgress([0, 1, 2], 6);
  assert.equal(partial.answeredCount, 3);
  assert.equal(partial.total, 6);
  assert.equal(partial.percent, 50);
  assert.equal(partial.isComplete, false);

  const sparse = getQuizProgress([0, null, undefined, 3], 6);
  assert.equal(sparse.answeredCount, 2);
  assert.equal(sparse.total, 6);
  assert.equal(sparse.percent, 33);
  assert.equal(sparse.isComplete, false);

  const complete = getQuizProgress([0, 1, 2, 3, 0, 1], 6);
  assert.equal(complete.answeredCount, 6);
  assert.equal(complete.total, 6);
  assert.equal(complete.percent, 100);
  assert.equal(complete.isComplete, true);
});

test("computeQuizResult is deterministic and tie-breaks consistently", () => {
  const allZeroAnswers = [0, 0, 0, 0, 0, 0];
  const firstRun = computeQuizResult(
    allZeroAnswers,
    quizData.questions,
    quizData.results,
    atelierData.members
  );
  const secondRun = computeQuizResult(
    allZeroAnswers,
    quizData.questions,
    quizData.results,
    atelierData.members
  );

  assert.deepEqual(firstRun, secondRun);
  assert.ok(firstRun.result && firstRun.result.eraId);
  assert.ok(
    atelierData.members.some((m) => m.id === firstRun.matchedMuse.id),
    "matchedMuse must be a valid member from ATELIER_DATA.members"
  );

  // Synthetic exact tie test: first entry in results/members order should win deterministically
  const syntheticQuestions = [
    {
      id: "tie-q1",
      options: [
        {
          eraWeights: { "ive-ive": 2, "love-dive": 2 },
          museWeights: { gaeul: 2, yujin: 2 }
        }
      ]
    }
  ];
  const syntheticResults = [
    { eraId: "ive-ive", eraTitle: "I've IVE", defaultMuseId: "gaeul" },
    { eraId: "love-dive", eraTitle: "LOVE DIVE", defaultMuseId: "yujin" },
    { eraId: "ive-switch", eraTitle: "IVE SWITCH", defaultMuseId: "rei" }
  ];
  const syntheticMembers = [
    atelierData.members.find((m) => m.id === "gaeul"),
    atelierData.members.find((m) => m.id === "yujin")
  ];

  const tieOutput = computeQuizResult([0], syntheticQuestions, syntheticResults, syntheticMembers);
  assert.equal(tieOutput.result.eraId, "ive-ive");
  assert.equal(tieOutput.matchedMuse.id, "gaeul");
});

test("computeQuizResult reaches all 6 target eras with valid muse and sorted integer breakdown", () => {
  const validMemberIds = new Set(atelierData.members.map((m) => m.id));

  for (const targetEra of TARGET_ERAS) {
    const answers = pickAnswersForEra(quizData.questions, targetEra);
    const output = computeQuizResult(
      answers,
      quizData.questions,
      quizData.results,
      atelierData.members
    );

    assert.equal(
      output.result.eraId,
      targetEra,
      `Expected target era "${targetEra}" to be reachable, got "${output.result.eraId}"`
    );
    assert.ok(
      validMemberIds.has(output.matchedMuse.id),
      `matchedMuse "${output.matchedMuse?.id}" must exist in ATELIER_DATA.members`
    );

    assert.ok(Array.isArray(output.eraBreakdown), "eraBreakdown must be an array");
    assert.equal(output.eraBreakdown.length, 3, "eraBreakdown must have length 3");

    for (let i = 0; i < output.eraBreakdown.length; i += 1) {
      const row = output.eraBreakdown[i];
      assert.ok(
        Number.isInteger(row.percent) && row.percent >= 0 && row.percent <= 100,
        `eraBreakdown[${i}].percent must be integer in 0..100, got ${row.percent}`
      );
      if (i > 0) {
        assert.ok(
          output.eraBreakdown[i - 1].percent >= row.percent,
          "eraBreakdown must be sorted descending by percent"
        );
      }
    }
  }
});

test("validateQuizData passes on real data and flags malformed IDs and weights", () => {
  const valid = validateQuizData(quizData, atelierData);
  assert.deepEqual(valid, { valid: true, errors: [] });

  const resultsList = Array.isArray(quizData.results)
    ? quizData.results
    : Object.values(quizData.results);

  const badEraResultData = {
    ...quizData,
    results: resultsList.map((r, idx) =>
      idx === 0 ? { ...r, eraId: "bogus-era-id" } : { ...r }
    )
  };
  const badEraCheck = validateQuizData(badEraResultData, atelierData);
  assert.equal(badEraCheck.valid, false);
  assert.ok(badEraCheck.errors.length > 0);

  const badTrackResultData = {
    ...quizData,
    results: resultsList.map((r, idx) =>
      idx === 0 ? { ...r, trackId: "bogus-track-id" } : { ...r }
    )
  };
  const badTrackCheck = validateQuizData(badTrackResultData, atelierData);
  assert.equal(badTrackCheck.valid, false);
  assert.ok(badTrackCheck.errors.length > 0);

  const badMuseResultData = {
    ...quizData,
    results: resultsList.map((r, idx) =>
      idx === 0 ? { ...r, defaultMuseId: "bogus-member-id" } : { ...r }
    )
  };
  const badMuseCheck = validateQuizData(badMuseResultData, atelierData);
  assert.equal(badMuseCheck.valid, false);
  assert.ok(badMuseCheck.errors.length > 0);

  const badWeightKeyData = {
    ...quizData,
    questions: quizData.questions.map((q, qIdx) =>
      qIdx === 0
        ? {
            ...q,
            options: q.options.map((opt, oIdx) =>
              oIdx === 0
                ? {
                    ...opt,
                    eraWeights: { ...opt.eraWeights, "unknown-era-key": 3 }
                  }
                : opt
            )
          }
        : q
    )
  };
  const badWeightKeyCheck = validateQuizData(badWeightKeyData, atelierData);
  assert.equal(badWeightKeyCheck.valid, false);
  assert.ok(badWeightKeyCheck.errors.length > 0);

  const badWeightTypeData = {
    ...quizData,
    questions: quizData.questions.map((q, qIdx) =>
      qIdx === 0
        ? {
            ...q,
            options: q.options.map((opt, oIdx) =>
              oIdx === 0
                ? {
                    ...opt,
                    museWeights: { ...opt.museWeights, yujin: "invalid-weight" }
                  }
                : opt
            )
          }
        : q
    )
  };
  const badWeightTypeCheck = validateQuizData(badWeightTypeData, atelierData);
  assert.equal(badWeightTypeCheck.valid, false);
  assert.ok(badWeightTypeCheck.errors.length > 0);
});
