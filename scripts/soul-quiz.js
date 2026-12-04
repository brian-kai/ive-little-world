/* ==========================================================================
   ATELIER IVE — L'Examen DIVE (Soul Era & Muse Quiz Engine)
   Pure Testable Scoring Helpers + Vanilla DOM & Canvas PNG Export
   ========================================================================== */

(function (root) {
  "use strict";

  const QUIZ_STORAGE_KEY = "atelier_ive_quiz_v1";
  const OPTION_LETTERS = ["A", "B", "C", "D"];

  function fallbackEscapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeHtml(str) {
    if (
      typeof window !== "undefined" &&
      window.ATELIER_API &&
      typeof window.ATELIER_API.escapeHtml === "function"
    ) {
      return window.ATELIER_API.escapeHtml(str);
    }
    return fallbackEscapeHtml(str);
  }

  function showToast(message) {
    if (
      typeof window !== "undefined" &&
      window.ATELIER_API &&
      typeof window.ATELIER_API.showToast === "function"
    ) {
      window.ATELIER_API.showToast(message);
    }
  }

  function loadQuizStorage() {
    if (typeof localStorage === "undefined") return null;
    try {
      const raw = localStorage.getItem(QUIZ_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveQuizStorage(payload) {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota / restricted mode storage errors
    }
  }

  function clearQuizStorage() {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.removeItem(QUIZ_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  /* --------------------------------------------------------------------------
     Pure Testable Functions
     -------------------------------------------------------------------------- */

  function getQuizProgress(answers, totalQuestions) {
    const total =
      typeof totalQuestions === "number" &&
      Number.isFinite(totalQuestions) &&
      totalQuestions > 0
        ? Math.floor(totalQuestions)
        : 0;

    if (total === 0) {
      return {
        answeredCount: 0,
        total: 0,
        percent: 0,
        isComplete: false
      };
    }

    const list = Array.isArray(answers) ? answers : [];
    let answeredCount = 0;
    for (let i = 0; i < total; i += 1) {
      const val = list[i];
      if (typeof val === "number" && Number.isInteger(val) && val >= 0) {
        answeredCount += 1;
      }
    }

    const percent = Math.min(
      100,
      Math.max(0, Math.round((answeredCount / total) * 100))
    );

    return {
      answeredCount,
      total,
      percent,
      isComplete: answeredCount >= total
    };
  }

  function normalizeResultsList(results) {
    if (Array.isArray(results)) {
      return results.slice();
    }
    if (results && typeof results === "object") {
      return Object.values(results);
    }
    return [];
  }

  function computeQuizResult(answers, questions, results, members) {
    const questionsList = Array.isArray(questions) ? questions : [];
    const resultsList = normalizeResultsList(results);
    const membersList = Array.isArray(members) ? members.slice() : [];
    const answersList = Array.isArray(answers) ? answers : [];

    const eraScores = {};
    resultsList.forEach((res) => {
      if (res && res.eraId) {
        eraScores[res.eraId] = 0;
      }
    });

    const museScores = {};
    membersList.forEach((member) => {
      if (member && member.id) {
        museScores[member.id] = 0;
      }
    });

    for (let i = 0; i < questionsList.length; i += 1) {
      const optIdx = answersList[i];
      if (typeof optIdx !== "number" || !Number.isInteger(optIdx) || optIdx < 0) {
        continue;
      }
      const question = questionsList[i];
      const option =
        question && Array.isArray(question.options)
          ? question.options[optIdx]
          : null;
      if (!option) continue;

      if (option.eraWeights && typeof option.eraWeights === "object") {
        Object.entries(option.eraWeights).forEach(([eraId, weight]) => {
          if (typeof weight === "number" && Number.isFinite(weight)) {
            eraScores[eraId] = (eraScores[eraId] || 0) + weight;
          }
        });
      }

      if (option.museWeights && typeof option.museWeights === "object") {
        Object.entries(option.museWeights).forEach(([museId, weight]) => {
          if (typeof weight === "number" && Number.isFinite(weight)) {
            museScores[museId] = (museScores[museId] || 0) + weight;
          }
        });
      }
    }

    const rankedEras = resultsList.map((res, index) => ({
      res,
      index,
      score: res && res.eraId ? eraScores[res.eraId] || 0 : 0
    }));

    rankedEras.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.index - b.index;
    });

    const winningResult = rankedEras.length > 0 ? rankedEras[0].res : null;

    const rankedMuses = membersList.map((member, index) => ({
      member,
      index,
      score: member && member.id ? museScores[member.id] || 0 : 0
    }));

    rankedMuses.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.index - b.index;
    });

    let matchedMuse = null;
    const topMuseScore = rankedMuses.length > 0 ? rankedMuses[0].score : 0;
    if (topMuseScore > 0) {
      matchedMuse = rankedMuses[0].member;
    } else if (winningResult && winningResult.defaultMuseId) {
      matchedMuse =
        membersList.find((m) => m.id === winningResult.defaultMuseId) ||
        membersList[0] ||
        null;
    } else {
      matchedMuse = membersList[0] || null;
    }

    const totalEraScore = rankedEras.reduce(
      (sum, entry) => sum + Math.max(0, entry.score),
      0
    );
    const topEraScore = rankedEras.length > 0 ? Math.max(0, rankedEras[0].score) : 0;

    const matchPercent =
      totalEraScore > 0 && topEraScore > 0
        ? Math.min(99, Math.max(50, Math.round(58 + (topEraScore / totalEraScore) * 41)))
        : 0;

    const eraBreakdown = rankedEras.slice(0, 3).map((entry) => {
      const percent =
        totalEraScore > 0 && topEraScore > 0 && entry.score > 0
          ? Math.min(
              99,
              Math.max(1, Math.round(matchPercent * (entry.score / topEraScore)))
            )
          : 0;
      return {
        eraId: entry.res.eraId,
        eraTitle: entry.res.eraTitle,
        year: entry.res.year,
        score: entry.score,
        percent,
        accent: entry.res.accent
      };
    });

    return {
      result: winningResult,
      matchedMuse,
      eraBreakdown,
      matchPercent
    };
  }

  function validateQuizData(quizData, atelierData) {
    const errors = [];

    if (!quizData || typeof quizData !== "object") {
      return { valid: false, errors: ["quizData must be a non-null object"] };
    }

    const resultsList = normalizeResultsList(quizData.results);
    if (resultsList.length !== 6) {
      errors.push(`Expected exactly 6 results, got ${resultsList.length}`);
    }

    const validMemberIds =
      atelierData && Array.isArray(atelierData.members)
        ? new Set(atelierData.members.map((m) => m.id))
        : null;
    const validDiscographyIds =
      atelierData && Array.isArray(atelierData.discography)
        ? new Set(atelierData.discography.map((d) => d.id))
        : null;
    const validSoundtrackIds =
      atelierData && Array.isArray(atelierData.soundtrack)
        ? new Set(atelierData.soundtrack.map((s) => s.id))
        : null;

    const resultEraIds = new Set();
    resultsList.forEach((res, idx) => {
      if (!res || typeof res !== "object") {
        errors.push(`Result[${idx}] must be an object`);
        return;
      }
      if (!res.eraId || typeof res.eraId !== "string") {
        errors.push(`Result[${idx}] is missing a valid eraId`);
      } else {
        if (resultEraIds.has(res.eraId)) {
          errors.push(`Duplicate result eraId: "${res.eraId}"`);
        }
        resultEraIds.add(res.eraId);
        if (validDiscographyIds && !validDiscographyIds.has(res.eraId)) {
          errors.push(
            `Result "${res.eraId}" has eraId not found in ATELIER_DATA.discography`
          );
        }
      }

      if (!res.trackId || typeof res.trackId !== "string") {
        errors.push(`Result "${res.eraId || idx}" is missing trackId`);
      } else if (validSoundtrackIds && !validSoundtrackIds.has(res.trackId)) {
        errors.push(
          `Result "${res.eraId || idx}" has invalid trackId "${res.trackId}"`
        );
      }

      if (!res.defaultMuseId || typeof res.defaultMuseId !== "string") {
        errors.push(`Result "${res.eraId || idx}" is missing defaultMuseId`);
      } else if (validMemberIds && !validMemberIds.has(res.defaultMuseId)) {
        errors.push(
          `Result "${res.eraId || idx}" has invalid defaultMuseId "${res.defaultMuseId}"`
        );
      }
    });

    const questionsList = Array.isArray(quizData.questions)
      ? quizData.questions
      : [];
    if (questionsList.length !== 6) {
      errors.push(`Expected exactly 6 questions, got ${questionsList.length}`);
    }

    const seenQuestionIds = new Set();
    questionsList.forEach((q, qIdx) => {
      if (!q || typeof q !== "object") {
        errors.push(`Question[${qIdx}] must be an object`);
        return;
      }
      if (!q.id || typeof q.id !== "string") {
        errors.push(`Question[${qIdx}] is missing a string id`);
      } else if (seenQuestionIds.has(q.id)) {
        errors.push(`Duplicate question id: "${q.id}"`);
      } else {
        seenQuestionIds.add(q.id);
      }

      if (!q.title || typeof q.title !== "string") {
        errors.push(`Question "${q.id || qIdx}" is missing a title`);
      }

      if (!Array.isArray(q.options) || q.options.length !== 4) {
        const count = Array.isArray(q.options) ? q.options.length : 0;
        errors.push(
          `Question "${q.id || qIdx}" must have exactly 4 options, got ${count}`
        );
        return;
      }

      q.options.forEach((opt, optIdx) => {
        if (!opt || typeof opt !== "object") {
          errors.push(`Question "${q.id || qIdx}" option[${optIdx}] must be an object`);
          return;
        }
        if (!opt.label || typeof opt.label !== "string") {
          errors.push(`Question "${q.id || qIdx}" option[${optIdx}] is missing label`);
        }

        if (!opt.eraWeights || typeof opt.eraWeights !== "object") {
          errors.push(
            `Question "${q.id || qIdx}" option[${optIdx}] is missing eraWeights`
          );
        } else {
          Object.entries(opt.eraWeights).forEach(([eraId, weight]) => {
            if (!resultEraIds.has(eraId)) {
              errors.push(
                `Question "${q.id || qIdx}" option[${optIdx}] has unknown eraWeights key "${eraId}"`
              );
            }
            if (validDiscographyIds && !validDiscographyIds.has(eraId)) {
              errors.push(
                `Question "${q.id || qIdx}" option[${optIdx}] eraWeights key "${eraId}" is missing from discography`
              );
            }
            if (typeof weight !== "number" || !Number.isFinite(weight) || weight < 0) {
              errors.push(
                `Question "${q.id || qIdx}" option[${optIdx}] eraWeights["${eraId}"] must be a finite non-negative number`
              );
            }
          });
        }

        if (!opt.museWeights || typeof opt.museWeights !== "object") {
          errors.push(
            `Question "${q.id || qIdx}" option[${optIdx}] is missing museWeights`
          );
        } else {
          Object.entries(opt.museWeights).forEach(([museId, weight]) => {
            if (validMemberIds && !validMemberIds.has(museId)) {
              errors.push(
                `Question "${q.id || qIdx}" option[${optIdx}] has invalid museWeights key "${museId}"`
              );
            }
            if (typeof weight !== "number" || !Number.isFinite(weight) || weight < 0) {
              errors.push(
                `Question "${q.id || qIdx}" option[${optIdx}] museWeights["${museId}"] must be a finite non-negative number`
              );
            }
          });
        }
      });
    });

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /* --------------------------------------------------------------------------
     Offscreen Canvas PNG Certificate Export (1200 x 740)
     -------------------------------------------------------------------------- */

  function wrapCanvasText(ctx, text, x, startY, maxWidth, lineHeight, maxLines) {
    const chars = Array.from(String(text || ""));
    const lines = [];
    let currentLine = "";

    for (let i = 0; i < chars.length; i += 1) {
      const ch = chars[i];
      const testLine = currentLine + ch;
      if (ctx.measureText(testLine).width > maxWidth && currentLine.length > 0) {
        lines.push(currentLine);
        currentLine = ch;
        if (maxLines && lines.length >= maxLines) break;
      } else {
        currentLine = testLine;
      }
    }

    if (currentLine && (!maxLines || lines.length < maxLines)) {
      lines.push(currentLine);
    } else if (maxLines && lines.length === maxLines && currentLine) {
      const last = lines[maxLines - 1];
      lines[maxLines - 1] = last.slice(0, Math.max(0, last.length - 1)) + "…";
    }

    lines.forEach((line, idx) => {
      ctx.fillText(line, x, startY + idx * lineHeight);
    });

    return startY + lines.length * lineHeight;
  }

  function downloadQuizCertificatePng(computed) {
    if (typeof document === "undefined" || !computed || !computed.result) return;
    const { result, matchedMuse, eraBreakdown, matchPercent } = computed;

    const width = 1200;
    const height = 740;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const palettes = {
      ivory: {
        bg: "#FFFDF9",
        ink: "#171513",
        muted: "#6F665D",
        gold: "#B39058",
        track: "rgba(23, 21, 19, 0.1)",
        border: "rgba(23, 21, 19, 0.2)"
      },
      obsidian: {
        bg: "#171412",
        ink: "#FAF7F2",
        muted: "#B4AA9E",
        gold: "#CFB17F",
        track: "rgba(250, 247, 242, 0.12)",
        border: "rgba(207, 177, 127, 0.36)"
      },
      rose: {
        bg: "#61202C",
        ink: "#FAF7F2",
        muted: "#E4CBD0",
        gold: "#DFC394",
        track: "rgba(250, 247, 242, 0.14)",
        border: "rgba(223, 195, 148, 0.38)"
      }
    };

    const p = palettes[result.recommendedTheme] || palettes.ivory;

    // Background fill
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle champagne corner glow
    const rad = ctx.createRadialGradient(
      width * 0.86,
      height * 0.16,
      20,
      width * 0.86,
      height * 0.16,
      500
    );
    rad.addColorStop(0, "rgba(199, 167, 115, 0.14)");
    rad.addColorStop(1, "rgba(199, 167, 115, 0)");
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, width, height);

    // Double editorial hairline frames
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, width - 56, height - 56);
    ctx.strokeStyle = p.gold;
    ctx.lineWidth = 1;
    ctx.strokeRect(42, 42, width - 84, height - 84);

    // Header
    ctx.textAlign = "left";
    ctx.fillStyle = p.ink;
    ctx.font = '500 34px "Cormorant Garamond", Georgia, serif';
    ctx.fillText("ATELIER IVE", 84, 116);

    ctx.textAlign = "right";
    ctx.fillStyle = p.gold;
    ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText("L'EXAMEN DIVE · SOUL ERA CERTIFICATE", width - 84, 108);
    ctx.fillStyle = p.muted;
    ctx.font = '400 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText("5TH ANNIVERSARY ARCHIVE · 2021–2026", width - 84, 134);

    // Horizontal header rule
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(84, 158);
    ctx.lineTo(width - 84, 158);
    ctx.stroke();

    // Left Column — Era Certificate Reading
    ctx.textAlign = "left";
    ctx.fillStyle = p.gold;
    ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `SIGNATURE ERA · ${result.year} · ${matchPercent}% RESONANCE`,
      84,
      214
    );

    ctx.fillStyle = p.ink;
    ctx.font = '400 64px "Cormorant Garamond", "Noto Serif TC", Georgia, serif';
    ctx.fillText(result.eraTitle, 84, 286);

    ctx.fillStyle = p.muted;
    ctx.font = '500 21px "Noto Serif TC", "Plus Jakarta Sans", serif';
    ctx.fillText(result.archetypeTitle, 84, 330);

    ctx.font = 'italic 20px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(result.archetypeEn, 84, 360);

    ctx.fillStyle = p.ink;
    ctx.font = '400 18px "Noto Sans TC", "Plus Jakarta Sans", sans-serif';
    const nextY = wrapCanvasText(ctx, result.reading, 84, 412, 620, 30, 4);

    ctx.fillStyle = p.gold;
    ctx.font = '400 17px "Noto Serif TC", Georgia, serif';
    wrapCanvasText(ctx, result.luckyNote, 84, Math.min(nextY + 24, 548), 620, 26, 2);

    // Vertical divider
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(748, 194);
    ctx.lineTo(748, 576);
    ctx.stroke();

    // Right Column — Emblem, Muse & Top-3 Era Bars
    ctx.save();
    ctx.translate(width - 154, 248);
    ctx.strokeStyle = p.gold;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(7, -7);
    ctx.lineTo(34, 0);
    ctx.lineTo(7, 7);
    ctx.lineTo(0, 34);
    ctx.lineTo(-7, 7);
    ctx.lineTo(-34, 0);
    ctx.lineTo(-7, -7);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = "left";
    ctx.fillStyle = p.gold;
    ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText("SOUL MUSE", 784, 214);

    const museLabel = matchedMuse
      ? `${matchedMuse.nameTc} · ${matchedMuse.nameEn}`
      : result.defaultMuseId.toUpperCase();
    ctx.fillStyle = p.ink;
    ctx.font = '500 24px "Noto Serif TC", "Cormorant Garamond", serif';
    ctx.fillText(museLabel, 784, 248);

    if (matchedMuse && matchedMuse.frenchTitle) {
      ctx.fillStyle = p.muted;
      ctx.font = 'italic 17px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(matchedMuse.frenchTitle, 784, 276);
    }

    ctx.fillStyle = p.muted;
    ctx.font = '400 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`SONG — ${result.signatureSong}`, 784, 314);

    // Top 3 Resonance Bars
    ctx.fillStyle = p.gold;
    ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText("TOP 3 ERA RESONANCE", 784, 370);

    (eraBreakdown || []).slice(0, 3).forEach((item, idx) => {
      const yBase = 408 + idx * 58;
      ctx.textAlign = "left";
      ctx.fillStyle = p.ink;
      ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${item.eraTitle} (${item.year})`, 784, yBase);

      ctx.textAlign = "right";
      ctx.fillStyle = p.gold;
      ctx.fillText(`${item.percent}%`, width - 84, yBase);

      const barX = 784;
      const barY = yBase + 12;
      const barW = width - 84 - barX;
      const barH = 8;

      ctx.fillStyle = p.track;
      ctx.fillRect(barX, barY, barW, barH);

      ctx.fillStyle = p.gold;
      ctx.fillRect(barX, barY, Math.round((barW * item.percent) / 100), barH);
    });

    // Footer Rule
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(84, height - 122);
    ctx.lineTo(width - 84, height - 122);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = p.muted;
    ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText("DIVE INTO IVE · EST. 2021.12.01", 84, height - 78);

    const museSlug = matchedMuse && matchedMuse.id ? matchedMuse.id : result.defaultMuseId;
    ctx.textAlign = "right";
    ctx.fillStyle = p.gold;
    ctx.font = 'italic 24px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(
      `CERT. ${result.eraId.toUpperCase()} · ${String(museSlug).toUpperCase()}`,
      width - 84,
      height - 76
    );

    const link = document.createElement("a");
    link.download = "ATELIER-IVE-SOUL-ERA.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
    showToast("已匯出專屬 ATELIER IVE 靈魂測驗典藏卡 (PNG)");
  }

  /* --------------------------------------------------------------------------
     Interactive Quiz Controller (#soul-quiz-root)
     -------------------------------------------------------------------------- */

  function initSoulQuiz(options) {
    if (typeof document === "undefined") return null;

    const rootEl = document.getElementById("soul-quiz-root");
    if (!rootEl) return null;

    const quizData =
      (options && options.quizData) ||
      (typeof window !== "undefined" ? window.ATELIER_QUIZ_DATA : null);
    const atelierData =
      (options && options.atelierData) ||
      (typeof window !== "undefined" ? window.ATELIER_DATA : null);

    if (
      !quizData ||
      !Array.isArray(quizData.questions) ||
      quizData.questions.length === 0
    ) {
      return null;
    }

    const questions = quizData.questions;
    const results = quizData.results || [];
    const members = atelierData && Array.isArray(atelierData.members) ? atelierData.members : [];

    const state = {
      answers: Array(questions.length).fill(null),
      currentStep: 0,
      completed: false
    };

    const saved = loadQuizStorage();
    if (saved && typeof saved === "object" && Array.isArray(saved.answers)) {
      const normalized = Array(questions.length).fill(null);
      for (let i = 0; i < questions.length; i += 1) {
        const val = saved.answers[i];
        if (
          typeof val === "number" &&
          Number.isInteger(val) &&
          val >= 0 &&
          val < (questions[i].options ? questions[i].options.length : 0)
        ) {
          normalized[i] = val;
        }
      }
      state.answers = normalized;

      if (
        typeof saved.currentStep === "number" &&
        Number.isInteger(saved.currentStep)
      ) {
        state.currentStep = Math.min(
          questions.length - 1,
          Math.max(0, saved.currentStep)
        );
      }

      const savedProgress = getQuizProgress(state.answers, questions.length);
      if (saved.completed === true && savedProgress.isComplete) {
        state.completed = true;
      }
    }

    function persistState() {
      saveQuizStorage({
        answers: state.answers,
        currentStep: state.currentStep,
        completed: state.completed
      });
    }

    function renderQuestionnaire() {
      const q = questions[state.currentStep] || questions[0];
      const progress = getQuizProgress(state.answers, questions.length);
      const qNum = String(state.currentStep + 1).padStart(2, "0");
      const totalNum = String(questions.length).padStart(2, "0");
      const selectedOpt = state.answers[state.currentStep];

      rootEl.innerHTML = `
        <div class="quiz-stage">
          <div class="quiz-header">
            <span class="kicker" id="quiz-progress-label">QUESTION ${qNum} / ${totalNum}</span>
            <span class="kicker-muted">${progress.percent}% COMPLETE</span>
          </div>
          <div class="quiz-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress.percent}">
            <div class="quiz-progress__fill" id="quiz-progress-bar" style="width: ${progress.percent}%"></div>
          </div>

          <div class="quiz-question-kicker">${escapeHtml(q.kicker || "")}</div>
          <h3 class="quiz-question__title" id="quiz-question-title">${escapeHtml(q.title)}</h3>
          <p class="quiz-question__sub">${escapeHtml(q.subtitle || "")}</p>

          <div class="quiz-options" id="quiz-options-list">
            ${(q.options || [])
              .map((opt, idx) => {
                const isSelected = selectedOpt === idx;
                const letter = OPTION_LETTERS[idx] || String(idx + 1);
                return `
                  <button
                    type="button"
                    class="quiz-option ${isSelected ? "is-selected" : ""}"
                    data-option-index="${idx}"
                    aria-pressed="${isSelected}"
                  >
                    <span class="quiz-option__letter">${letter}</span>
                    <span class="quiz-option__content">
                      <span class="quiz-option__text">${escapeHtml(opt.label)}</span>
                      <span class="quiz-option__en">${escapeHtml(opt.en || "")}</span>
                    </span>
                  </button>
                `;
              })
              .join("")}
          </div>

          <div class="quiz-nav">
            <button
              type="button"
              class="btn-outline"
              id="quiz-prev-btn"
              ${state.currentStep === 0 ? "disabled" : ""}
            >← 上一題</button>
            <span class="quiz-nav__hint">
              ${
                state.currentStep === questions.length - 1
                  ? "選擇最終題選項即可揭曉你的命定時代"
                  : "點選任一選項將自動前往下一題"
              }
            </span>
          </div>
        </div>
      `;

      const optionBtns = rootEl.querySelectorAll(".quiz-option");
      optionBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.getAttribute("data-option-index"));
          if (!Number.isInteger(idx) || idx < 0) return;

          state.answers[state.currentStep] = idx;
          if (state.currentStep < questions.length - 1) {
            state.currentStep += 1;
            state.completed = false;
            persistState();
            renderQuestionnaire();
          } else {
            state.completed = true;
            persistState();
            renderResultSpread();
          }
        });
      });

      const prevBtn = document.getElementById("quiz-prev-btn");
      if (prevBtn) {
        prevBtn.addEventListener("click", () => {
          if (state.currentStep <= 0) return;
          state.currentStep -= 1;
          state.completed = false;
          persistState();
          renderQuestionnaire();
        });
      }
    }

    function renderResultSpread() {
      const computed = computeQuizResult(
        state.answers,
        questions,
        results,
        members
      );
      const { result, matchedMuse, eraBreakdown, matchPercent } = computed;
      if (!result) {
        renderQuestionnaire();
        return;
      }

      const musePhoto = matchedMuse && matchedMuse.photo ? matchedMuse.photo : "";
      const museName = matchedMuse
        ? `${matchedMuse.nameTc} (${matchedMuse.nameEn})`
        : result.defaultMuseId;
      const museFrench = matchedMuse ? matchedMuse.frenchTitle : "";
      const museSolo = matchedMuse ? matchedMuse.soloTrack : "";
      const museAlt = matchedMuse && matchedMuse.photoAlt ? matchedMuse.photoAlt : museName;

      const luckyText = String(result.luckyNote || "").replace(/^Lucky Note\s*·\s*/i, "");

      rootEl.innerHTML = `
        <div class="quiz-result" id="quiz-result-card">
          <div class="quiz-result__certificate">
            <div class="quiz-result__kicker">
              L'EXAMEN DIVE · ${escapeHtml(result.year)} · 契合度 ${matchPercent}%
            </div>
            <h3 class="quiz-result__era" id="quiz-result-era">${escapeHtml(result.eraTitle)}</h3>
            <div class="quiz-result__archetype" id="quiz-result-archetype">
              ${escapeHtml(result.archetypeTitle)}
              <span>${escapeHtml(result.archetypeEn)}</span>
            </div>
            <p class="quiz-result__reading">${escapeHtml(result.reading)}</p>
            <div class="quiz-result__lucky">
              <strong>LUCKY NOTE · 今日指引</strong>
              ${escapeHtml(luckyText)}
            </div>
            <div class="quiz-result__song">
              <span class="kicker-muted">SIGNATURE TRACK · 命定主題曲</span>
              <span>♪ 〈${escapeHtml(result.signatureSong)}〉</span>
            </div>
          </div>

          <div class="quiz-result__panel">
            <div class="quiz-result__muse-card">
              ${
                musePhoto
                  ? `<img src="${escapeHtml(musePhoto)}" alt="${escapeHtml(museAlt)}" class="quiz-result__muse-img" />`
                  : ""
              }
              <div>
                <div class="kicker">SOUL MUSE · 靈魂共鳴繆思</div>
                <div class="quiz-result__muse-name" id="quiz-result-muse">${escapeHtml(museName)}</div>
                <div class="quiz-result__muse-french">${escapeHtml(museFrench)}</div>
                ${
                  museSolo
                    ? `<div class="quiz-result__muse-track">Solo · ${escapeHtml(museSolo)}</div>`
                    : ""
                }
              </div>
            </div>

            <div class="quiz-result__bars" id="quiz-result-bars">
              ${eraBreakdown
                .map(
                  (item) => `
                  <div class="quiz-bar-row">
                    <div class="quiz-bar-top">
                      <span class="quiz-bar-label">${escapeHtml(item.eraTitle)} (${escapeHtml(item.year)})</span>
                      <span class="quiz-bar-pct">${item.percent}%</span>
                    </div>
                    <div class="quiz-bar-track">
                      <div class="quiz-bar-fill" style="width: ${item.percent}%"></div>
                    </div>
                  </div>`
                )
                .join("")}
            </div>

            <div class="quiz-result__actions">
              <button type="button" class="btn-primary" id="quiz-play-song-btn">
                ▶ 播放命定主打歌
              </button>
              <button type="button" class="btn-outline" id="quiz-apply-pass-btn">
                ✦ 套用至 DIVE 會員卡
              </button>
              <button type="button" class="btn-outline" id="quiz-visit-salon-btn">
                ◎ 前往黑膠沙龍品讀
              </button>
              <button type="button" class="btn-outline" id="quiz-download-card-btn">
                ↓ 下載測驗典藏卡 PNG
              </button>
              <button type="button" class="btn-editorial-sm" id="quiz-retake-btn">
                ↺ 重新測驗
              </button>
            </div>
          </div>
        </div>
      `;

      const playSongBtn = document.getElementById("quiz-play-song-btn");
      if (playSongBtn) {
        playSongBtn.addEventListener("click", () => {
          if (
            typeof window !== "undefined" &&
            window.ATELIER_API &&
            typeof window.ATELIER_API.playSoundtrackById === "function"
          ) {
            window.ATELIER_API.playSoundtrackById(result.trackId, true);
          }
        });
      }

      const applyPassBtn = document.getElementById("quiz-apply-pass-btn");
      if (applyPassBtn) {
        applyPassBtn.addEventListener("click", () => {
          if (
            typeof window !== "undefined" &&
            window.ATELIER_API &&
            typeof window.ATELIER_API.applyQuizResultToPass === "function"
          ) {
            window.ATELIER_API.applyQuizResultToPass({
              memberId: matchedMuse ? matchedMuse.id : result.defaultMuseId,
              eraId: result.eraId,
              theme: result.recommendedTheme
            });
          }
        });
      }

      const visitSalonBtn = document.getElementById("quiz-visit-salon-btn");
      if (visitSalonBtn) {
        visitSalonBtn.addEventListener("click", () => {
          if (
            typeof window !== "undefined" &&
            window.ATELIER_API &&
            typeof window.ATELIER_API.selectEraById === "function"
          ) {
            window.ATELIER_API.selectEraById(result.eraId, true);
          }
        });
      }

      const downloadBtn = document.getElementById("quiz-download-card-btn");
      if (downloadBtn) {
        downloadBtn.addEventListener("click", () => {
          downloadQuizCertificatePng(computed);
        });
      }

      const retakeBtn = document.getElementById("quiz-retake-btn");
      if (retakeBtn) {
        retakeBtn.addEventListener("click", () => {
          state.answers = Array(questions.length).fill(null);
          state.currentStep = 0;
          state.completed = false;
          clearQuizStorage();
          renderQuestionnaire();
        });
      }
    }

    if (state.completed) {
      renderResultSpread();
    } else {
      renderQuestionnaire();
    }

    return {
      renderQuestionnaire,
      renderResultSpread
    };
  }

  const ATELIER_QUIZ = {
    QUIZ_STORAGE_KEY,
    getQuizProgress,
    computeQuizResult,
    validateQuizData,
    initSoulQuiz
  };

  if (typeof window !== "undefined") {
    window.ATELIER_QUIZ = ATELIER_QUIZ;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = ATELIER_QUIZ;
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => initSoulQuiz());
    } else {
      initSoulQuiz();
    }
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
