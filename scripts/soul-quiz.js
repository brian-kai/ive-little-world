/* ==========================================================================
   ATELIER IVE — L'Examen DIVE (Soul Era & Muse Quiz Engine)
   ========================================================================== */

(function () {
  "use strict";

  const QUIZ_STORAGE_KEY = "atelier_ive_quiz_v1";
  const OPTION_LETTERS = ["A", "B", "C", "D"];
  const S =
    (typeof window !== "undefined" && window.ATELIER_SHARED) ||
    (typeof require === "function" ? require("./shared.js") : null);

  const escapeHtml = (str) =>
    (typeof window !== "undefined" && window.ATELIER_API?.escapeHtml
      ? window.ATELIER_API.escapeHtml(str)
      : S ? S.escapeHtml(str) : String(str ?? ""));
  const showToast = (msg) => {
    if (typeof window !== "undefined" && window.ATELIER_API?.showToast) window.ATELIER_API.showToast(msg);
    else if (S) S.showToast(msg);
  };

  function getQuizProgress(answers, totalQuestions) {
    const total = typeof totalQuestions === "number" && Number.isFinite(totalQuestions) && totalQuestions > 0 ? Math.floor(totalQuestions) : 0;
    if (total === 0) return { answeredCount: 0, total: 0, percent: 0, isComplete: false };
    const list = Array.isArray(answers) ? answers : [];
    let answeredCount = 0;
    for (let i = 0; i < total; i += 1) {
      if (typeof list[i] === "number" && Number.isInteger(list[i]) && list[i] >= 0) answeredCount += 1;
    }
    return { answeredCount, total, percent: Math.min(100, Math.max(0, Math.round((answeredCount / total) * 100))), isComplete: answeredCount >= total };
  }

  const normalizeResultsList = (results) =>
    Array.isArray(results) ? results.slice() : results && typeof results === "object" ? Object.values(results) : [];

  function computeQuizResult(answers, questions, results, members) {
    const qList = Array.isArray(questions) ? questions : [];
    const rList = normalizeResultsList(results);
    const mList = Array.isArray(members) ? members.slice() : [];
    const aList = Array.isArray(answers) ? answers : [];

    const eraScores = Object.create(null);
    for (const r of rList) if (r?.eraId) eraScores[r.eraId] = 0;
    const museScores = Object.create(null);
    for (const m of mList) if (m?.id) museScores[m.id] = 0;

    for (let i = 0; i < qList.length; i += 1) {
      const optIdx = aList[i];
      if (typeof optIdx !== "number" || !Number.isInteger(optIdx) || optIdx < 0) continue;
      const opt = qList[i]?.options?.[optIdx];
      if (!opt) continue;
      if (opt.eraWeights && typeof opt.eraWeights === "object") {
        for (const [k, w] of Object.entries(opt.eraWeights)) if (typeof w === "number" && Number.isFinite(w)) eraScores[k] = (eraScores[k] || 0) + w;
      }
      if (opt.museWeights && typeof opt.museWeights === "object") {
        for (const [k, w] of Object.entries(opt.museWeights)) if (typeof w === "number" && Number.isFinite(w)) museScores[k] = (museScores[k] || 0) + w;
      }
    }

    const rankedEras = rList.map((res, index) => ({ res, index, score: res?.eraId ? eraScores[res.eraId] || 0 : 0 }))
      .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index));
    const winningResult = rankedEras[0]?.res || null;

    const rankedMuses = mList.map((member, index) => ({ member, index, score: member?.id ? museScores[member.id] || 0 : 0 }))
      .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index));
    const matchedMuse = (rankedMuses[0]?.score || 0) > 0
      ? rankedMuses[0].member
      : (winningResult?.defaultMuseId && mList.find((m) => m.id === winningResult.defaultMuseId)) || mList[0] || null;

    const totalEraScore = rankedEras.reduce((sum, e) => sum + Math.max(0, e.score), 0);
    const topEraScore = Math.max(0, rankedEras[0]?.score || 0);
    const matchPercent = totalEraScore > 0 && topEraScore > 0 ? Math.min(99, Math.max(50, Math.round(58 + (topEraScore / totalEraScore) * 41))) : 0;

    const eraBreakdown = rankedEras.slice(0, 3).map((entry) => ({
      eraId: entry.res.eraId,
      eraTitle: entry.res.eraTitle,
      year: entry.res.year,
      score: entry.score,
      percent: totalEraScore > 0 && topEraScore > 0 && entry.score > 0 ? Math.min(99, Math.max(1, Math.round(matchPercent * (entry.score / topEraScore)))) : 0,
      accent: entry.res.accent
    }));

    return { result: winningResult, matchedMuse, eraBreakdown, matchPercent };
  }

  function validateQuizData(quizData, atelierData) {
    const errors = [];
    if (!quizData || typeof quizData !== "object") return { valid: false, errors: ["quizData must be a non-null object"] };

    const resultsList = normalizeResultsList(quizData.results);
    if (resultsList.length !== 6) errors.push(`Expected exactly 6 results, got ${resultsList.length}`);

    const idSet = (arr) => (Array.isArray(arr) ? new Set(arr.map((x) => x.id)) : null);
    const validMemberIds = atelierData ? idSet(atelierData.members) : null;
    const validDiscographyIds = atelierData ? idSet(atelierData.discography) : null;
    const validSoundtrackIds = atelierData ? idSet(atelierData.soundtrack) : null;
    const resultEraIds = new Set();

    resultsList.forEach((res, idx) => {
      if (!res || typeof res !== "object") return errors.push(`Result[${idx}] must be an object`);
      if (!res.eraId || typeof res.eraId !== "string") errors.push(`Result[${idx}] is missing a valid eraId`);
      else {
        if (resultEraIds.has(res.eraId)) errors.push(`Duplicate result eraId: "${res.eraId}"`);
        resultEraIds.add(res.eraId);
        if (validDiscographyIds && !validDiscographyIds.has(res.eraId)) errors.push(`Result "${res.eraId}" has eraId not found in ATELIER_DATA.discography`);
      }
      if (!res.trackId || typeof res.trackId !== "string") errors.push(`Result "${res.eraId || idx}" is missing trackId`);
      else if (validSoundtrackIds && !validSoundtrackIds.has(res.trackId)) errors.push(`Result "${res.eraId || idx}" has invalid trackId "${res.trackId}"`);
      if (!res.defaultMuseId || typeof res.defaultMuseId !== "string") errors.push(`Result "${res.eraId || idx}" is missing defaultMuseId`);
      else if (validMemberIds && !validMemberIds.has(res.defaultMuseId)) errors.push(`Result "${res.eraId || idx}" has invalid defaultMuseId "${res.defaultMuseId}"`);
    });

    const qList = Array.isArray(quizData.questions) ? quizData.questions : [];
    if (qList.length !== 6) errors.push(`Expected exactly 6 questions, got ${qList.length}`);
    const seenQ = new Set();

    qList.forEach((q, qIdx) => {
      if (!q || typeof q !== "object") return errors.push(`Question[${qIdx}] must be an object`);
      if (!q.id || typeof q.id !== "string") errors.push(`Question[${qIdx}] is missing a string id`);
      else if (seenQ.has(q.id)) errors.push(`Duplicate question id: "${q.id}"`);
      else seenQ.add(q.id);
      if (!q.title || typeof q.title !== "string") errors.push(`Question "${q.id || qIdx}" is missing a title`);
      if (!Array.isArray(q.options) || q.options.length !== 4) {
        return errors.push(`Question "${q.id || qIdx}" must have exactly 4 options, got ${Array.isArray(q.options) ? q.options.length : 0}`);
      }
      q.options.forEach((opt, optIdx) => {
        if (!opt || typeof opt !== "object") return errors.push(`Question "${q.id || qIdx}" option[${optIdx}] must be an object`);
        if (!opt.label || typeof opt.label !== "string") errors.push(`Question "${q.id || qIdx}" option[${optIdx}] is missing label`);
        for (const [field, validSet, extraMsg] of [
          ["eraWeights", resultEraIds, "unknown eraWeights key"],
          ["museWeights", validMemberIds, "invalid museWeights key"]
        ]) {
          if (!opt[field] || typeof opt[field] !== "object") errors.push(`Question "${q.id || qIdx}" option[${optIdx}] is missing ${field}`);
          else {
            for (const [k, w] of Object.entries(opt[field])) {
              if (validSet && !validSet.has(k)) errors.push(`Question "${q.id || qIdx}" option[${optIdx}] has ${extraMsg} "${k}"`);
              if (field === "eraWeights" && validDiscographyIds && !validDiscographyIds.has(k)) {
                errors.push(`Question "${q.id || qIdx}" option[${optIdx}] eraWeights key "${k}" is missing from discography`);
              }
              if (typeof w !== "number" || !Number.isFinite(w) || w < 0) {
                errors.push(`Question "${q.id || qIdx}" option[${optIdx}] ${field}["${k}"] must be a finite non-negative number`);
              }
            }
          }
        }
      });
    });

    return { valid: errors.length === 0, errors };
  }

  function wrapCanvasText(ctx, text, x, startY, maxWidth, lineHeight, maxLines) {
    const chars = Array.from(String(text || ""));
    const lines = [];
    let currentLine = "";
    for (const ch of chars) {
      const testLine = currentLine + ch;
      if (ctx.measureText(testLine).width > maxWidth && currentLine.length > 0) {
        lines.push(currentLine);
        currentLine = ch;
        if (maxLines && lines.length >= maxLines) break;
      } else currentLine = testLine;
    }
    if (currentLine && (!maxLines || lines.length < maxLines)) lines.push(currentLine);
    else if (maxLines && lines.length === maxLines && currentLine) {
      lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + "…";
    }
    lines.forEach((line, idx) => ctx.fillText(line, x, startY + idx * lineHeight));
    return startY + lines.length * lineHeight;
  }

  function downloadQuizCertificatePng(computed) {
    if (typeof document === "undefined" || !computed?.result) return;
    const { result, matchedMuse, eraBreakdown, matchPercent } = computed;
    const width = 1200, height = 740;
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const palettes = {
      ivory: { bg: "#FFFDF9", ink: "#171513", muted: "#6F665D", gold: "#B39058", track: "rgba(23, 21, 19, 0.1)", border: "rgba(23, 21, 19, 0.2)" },
      obsidian: { bg: "#171412", ink: "#FAF7F2", muted: "#B4AA9E", gold: "#CFB17F", track: "rgba(250, 247, 242, 0.12)", border: "rgba(207, 177, 127, 0.36)" },
      rose: { bg: "#61202C", ink: "#FAF7F2", muted: "#E4CBD0", gold: "#DFC394", track: "rgba(250, 247, 242, 0.14)", border: "rgba(223, 195, 148, 0.38)" }
    };
    const p = palettes[result.recommendedTheme] || palettes.ivory;
    ctx.fillStyle = p.bg; ctx.fillRect(0, 0, width, height);

    const rad = ctx.createRadialGradient(width * 0.86, height * 0.16, 20, width * 0.86, height * 0.16, 500);
    rad.addColorStop(0, "rgba(199, 167, 115, 0.14)"); rad.addColorStop(1, "rgba(199, 167, 115, 0)");
    ctx.fillStyle = rad; ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = p.border; ctx.lineWidth = 2; ctx.strokeRect(28, 28, width - 56, height - 56);
    ctx.strokeStyle = p.gold; ctx.lineWidth = 1; ctx.strokeRect(42, 42, width - 84, height - 84);

    ctx.textAlign = "left"; ctx.fillStyle = p.ink; ctx.font = '500 34px "Cormorant Garamond", Georgia, serif'; ctx.fillText("ATELIER IVE", 84, 116);
    ctx.textAlign = "right"; ctx.fillStyle = p.gold; ctx.font = '500 16px "Plus Jakarta Sans", sans-serif'; ctx.fillText("L'EXAMEN DIVE · SOUL ERA CERTIFICATE", width - 84, 108);
    ctx.fillStyle = p.muted; ctx.font = '400 15px "Plus Jakarta Sans", sans-serif'; ctx.fillText("5TH ANNIVERSARY ARCHIVE · 2021–2026", width - 84, 134);

    ctx.strokeStyle = p.border; ctx.beginPath(); ctx.moveTo(84, 158); ctx.lineTo(width - 84, 158); ctx.stroke();

    ctx.textAlign = "left"; ctx.fillStyle = p.gold; ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`SIGNATURE ERA · ${result.year} · ${matchPercent}% RESONANCE`, 84, 214);
    ctx.fillStyle = p.ink; ctx.font = '400 64px "Cormorant Garamond", "Noto Serif TC", Georgia, serif'; ctx.fillText(result.eraTitle, 84, 286);
    ctx.fillStyle = p.muted; ctx.font = '500 21px "Noto Serif TC", "Plus Jakarta Sans", serif'; ctx.fillText(result.archetypeTitle, 84, 330);
    ctx.font = 'italic 20px "Cormorant Garamond", Georgia, serif'; ctx.fillText(result.archetypeEn, 84, 360);
    ctx.fillStyle = p.ink; ctx.font = '400 18px "Noto Sans TC", "Plus Jakarta Sans", sans-serif';
    const nextY = wrapCanvasText(ctx, result.reading, 84, 412, 620, 30, 4);
    ctx.fillStyle = p.gold; ctx.font = '400 17px "Noto Serif TC", Georgia, serif';
    wrapCanvasText(ctx, result.luckyNote, 84, Math.min(nextY + 24, 548), 620, 26, 2);

    ctx.strokeStyle = p.border; ctx.beginPath(); ctx.moveTo(748, 194); ctx.lineTo(748, 576); ctx.stroke();

    ctx.save(); ctx.translate(width - 154, 248); ctx.strokeStyle = p.gold; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(0, 0, 46, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(7, -7); ctx.lineTo(34, 0); ctx.lineTo(7, 7); ctx.lineTo(0, 34); ctx.lineTo(-7, 7); ctx.lineTo(-34, 0); ctx.lineTo(-7, -7); ctx.closePath(); ctx.stroke();
    ctx.restore();

    ctx.textAlign = "left"; ctx.fillStyle = p.gold; ctx.font = '500 14px "Plus Jakarta Sans", sans-serif'; ctx.fillText("SOUL MUSE", 784, 214);
    const museLabel = matchedMuse ? `${matchedMuse.nameTc} · ${matchedMuse.nameEn}` : result.defaultMuseId.toUpperCase();
    ctx.fillStyle = p.ink; ctx.font = '500 24px "Noto Serif TC", "Cormorant Garamond", serif'; ctx.fillText(museLabel, 784, 248);
    if (matchedMuse?.frenchTitle) { ctx.fillStyle = p.muted; ctx.font = 'italic 17px "Cormorant Garamond", Georgia, serif'; ctx.fillText(matchedMuse.frenchTitle, 784, 276); }
    ctx.fillStyle = p.muted; ctx.font = '400 15px "Plus Jakarta Sans", sans-serif'; ctx.fillText(`SONG — ${result.signatureSong}`, 784, 314);
    ctx.fillStyle = p.gold; ctx.font = '500 14px "Plus Jakarta Sans", sans-serif'; ctx.fillText("TOP 3 ERA RESONANCE", 784, 370);

    (eraBreakdown || []).slice(0, 3).forEach((item, idx) => {
      const yBase = 408 + idx * 58;
      ctx.textAlign = "left"; ctx.fillStyle = p.ink; ctx.font = '500 16px "Plus Jakarta Sans", sans-serif'; ctx.fillText(`${item.eraTitle} (${item.year})`, 784, yBase);
      ctx.textAlign = "right"; ctx.fillStyle = p.gold; ctx.fillText(`${item.percent}%`, width - 84, yBase);
      ctx.fillStyle = p.track; ctx.fillRect(784, yBase + 12, width - 868, 8);
      ctx.fillStyle = p.gold; ctx.fillRect(784, yBase + 12, Math.round(((width - 868) * item.percent) / 100), 8);
    });

    ctx.strokeStyle = p.border; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(84, height - 122); ctx.lineTo(width - 84, height - 122); ctx.stroke();
    ctx.textAlign = "left"; ctx.fillStyle = p.muted; ctx.font = '400 16px "Plus Jakarta Sans", sans-serif'; ctx.fillText("DIVE INTO IVE · EST. 2021.12.01", 84, height - 78);
    const museSlug = matchedMuse?.id || result.defaultMuseId;
    ctx.textAlign = "right"; ctx.fillStyle = p.gold; ctx.font = 'italic 24px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(`CERT. ${result.eraId.toUpperCase()} · ${String(museSlug).toUpperCase()}`, width - 84, height - 76);

    const link = document.createElement("a");
    link.download = "ATELIER-IVE-SOUL-ERA.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
    showToast("已匯出專屬 ATELIER IVE 靈魂測驗典藏卡 (PNG)");
  }

  function initSoulQuiz(options) {
    if (typeof document === "undefined") return null;
    const rootEl = document.getElementById("soul-quiz-root");
    const quizData = options?.quizData || (typeof window !== "undefined" ? window.ATELIER_QUIZ_DATA : null);
    const atelierData = options?.atelierData || (typeof window !== "undefined" ? window.ATELIER_DATA : null);
    if (!rootEl || !Array.isArray(quizData?.questions) || quizData.questions.length === 0) return null;

    const questions = quizData.questions;
    const results = quizData.results || [];
    const members = Array.isArray(atelierData?.members) ? atelierData.members : [];
    const state = { answers: Array(questions.length).fill(null), currentStep: 0, completed: false };

    const saved = S ? S.safeStorageGet(QUIZ_STORAGE_KEY, null) : null;
    if (saved && typeof saved === "object" && Array.isArray(saved.answers)) {
      state.answers = questions.map((q, i) => {
        const val = saved.answers[i];
        return typeof val === "number" && Number.isInteger(val) && val >= 0 && val < (q.options?.length || 0) ? val : null;
      });
      if (typeof saved.currentStep === "number" && Number.isInteger(saved.currentStep)) {
        state.currentStep = Math.min(questions.length - 1, Math.max(0, saved.currentStep));
      }
      if (saved.completed === true && getQuizProgress(state.answers, questions.length).isComplete) state.completed = true;
    }

    const persistState = () => S?.safeStorageSet(QUIZ_STORAGE_KEY, state);

    function renderQuestionnaire() {
      const q = questions[state.currentStep] || questions[0];
      const progress = getQuizProgress(state.answers, questions.length);
      const selectedOpt = state.answers[state.currentStep];
      rootEl.innerHTML = `
        <div class="quiz-stage">
          <div class="quiz-header">
            <span class="kicker" id="quiz-progress-label">QUESTION ${String(state.currentStep + 1).padStart(2, "0")} / ${String(questions.length).padStart(2, "0")}</span>
            <span class="kicker-muted">${progress.percent}% COMPLETE</span>
          </div>
          <div class="quiz-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress.percent}">
            <div class="quiz-progress__fill" id="quiz-progress-bar" style="width: ${progress.percent}%"></div>
          </div>
          <div class="quiz-question-kicker">${escapeHtml(q.kicker || "")}</div>
          <h3 class="quiz-question__title" id="quiz-question-title">${escapeHtml(q.title)}</h3>
          <p class="quiz-question__sub">${escapeHtml(q.subtitle || "")}</p>
          <div class="quiz-options" id="quiz-options-list">
            ${(q.options || []).map((opt, idx) => {
              const isSelected = selectedOpt === idx;
              return `
                <button type="button" class="quiz-option ${isSelected ? "is-selected" : ""}" data-option-index="${idx}" aria-pressed="${isSelected}">
                  <span class="quiz-option__letter">${OPTION_LETTERS[idx] || String(idx + 1)}</span>
                  <span class="quiz-option__content">
                    <span class="quiz-option__text">${escapeHtml(opt.label)}</span>
                    <span class="quiz-option__en">${escapeHtml(opt.en || "")}</span>
                  </span>
                </button>`;
            }).join("")}
          </div>
          <div class="quiz-nav">
            <button type="button" class="btn-outline" id="quiz-prev-btn" ${state.currentStep === 0 ? "disabled" : ""}>← 上一題</button>
            <span class="quiz-nav__hint">${state.currentStep === questions.length - 1 ? "選擇最終題選項即可揭曉你的命定時代" : "點選任一選項將自動前往下一題"}</span>
          </div>
        </div>`;

      rootEl.querySelectorAll(".quiz-option").forEach((btn) => btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-option-index"));
        if (!Number.isInteger(idx) || idx < 0) return;
        state.answers[state.currentStep] = idx;
        if (state.currentStep < questions.length - 1) {
          state.currentStep += 1; state.completed = false; persistState(); renderQuestionnaire();
        } else {
          state.completed = true; persistState(); renderResultSpread();
        }
      }));
      document.getElementById("quiz-prev-btn")?.addEventListener("click", () => {
        if (state.currentStep > 0) { state.currentStep -= 1; state.completed = false; persistState(); renderQuestionnaire(); }
      });
    }

    function renderResultSpread() {
      const computed = computeQuizResult(state.answers, questions, results, members);
      const { result, matchedMuse, eraBreakdown, matchPercent } = computed;
      if (!result) return renderQuestionnaire();
      const museName = matchedMuse ? `${matchedMuse.nameTc} (${matchedMuse.nameEn})` : result.defaultMuseId;
      const luckyText = String(result.luckyNote || "").replace(/^Lucky Note\s*·\s*/i, "");

      rootEl.innerHTML = `
        <div class="quiz-result" id="quiz-result-card">
          <div class="quiz-result__certificate">
            <div class="quiz-result__kicker">L'EXAMEN DIVE · ${escapeHtml(result.year)} · 契合度 ${matchPercent}%</div>
            <h3 class="quiz-result__era" id="quiz-result-era">${escapeHtml(result.eraTitle)}</h3>
            <div class="quiz-result__archetype" id="quiz-result-archetype">${escapeHtml(result.archetypeTitle)}<span>${escapeHtml(result.archetypeEn)}</span></div>
            <p class="quiz-result__reading">${escapeHtml(result.reading)}</p>
            <div class="quiz-result__lucky"><strong>LUCKY NOTE · 今日指引</strong>${escapeHtml(luckyText)}</div>
            <div class="quiz-result__song"><span class="kicker-muted">SIGNATURE TRACK · 命定主題曲</span><span>♪ 〈${escapeHtml(result.signatureSong)}〉</span></div>
          </div>
          <div class="quiz-result__panel">
            <div class="quiz-result__muse-card">
              ${matchedMuse?.photo ? `<img src="${escapeHtml(matchedMuse.photo)}" alt="${escapeHtml(matchedMuse.photoAlt || museName)}" class="quiz-result__muse-img" />` : ""}
              <div>
                <div class="kicker">SOUL MUSE · 靈魂共鳴繆思</div>
                <div class="quiz-result__muse-name" id="quiz-result-muse">${escapeHtml(museName)}</div>
                <div class="quiz-result__muse-french">${escapeHtml(matchedMuse?.frenchTitle || "")}</div>
                ${matchedMuse?.soloTrack ? `<div class="quiz-result__muse-track">Solo · ${escapeHtml(matchedMuse.soloTrack)}</div>` : ""}
              </div>
            </div>
            <div class="quiz-result__bars" id="quiz-result-bars">
              ${eraBreakdown.map((item) => `
                <div class="quiz-bar-row">
                  <div class="quiz-bar-top"><span class="quiz-bar-label">${escapeHtml(item.eraTitle)} (${escapeHtml(item.year)})</span><span class="quiz-bar-pct">${item.percent}%</span></div>
                  <div class="quiz-bar-track"><div class="quiz-bar-fill" style="width: ${item.percent}%"></div></div>
                </div>`).join("")}
            </div>
            <div class="quiz-result__actions">
              <button type="button" class="btn-primary" id="quiz-play-song-btn">▶ 播放命定主打歌</button>
              <button type="button" class="btn-outline" id="quiz-apply-pass-btn">✦ 套用至 DIVE 會員卡</button>
              <button type="button" class="btn-outline" id="quiz-visit-salon-btn">◎ 前往黑膠沙龍品讀</button>
              <button type="button" class="btn-outline" id="quiz-download-card-btn">↓ 下載測驗典藏卡 PNG</button>
              <button type="button" class="btn-editorial-sm" id="quiz-retake-btn">↺ 重新測驗</button>
            </div>
          </div>
        </div>`;

      document.getElementById("quiz-play-song-btn")?.addEventListener("click", () => window.ATELIER_API?.playSoundtrackById?.(result.trackId, true));
      document.getElementById("quiz-apply-pass-btn")?.addEventListener("click", () => window.ATELIER_API?.applyQuizResultToPass?.({
        memberId: matchedMuse ? matchedMuse.id : result.defaultMuseId, eraId: result.eraId, theme: result.recommendedTheme
      }));
      document.getElementById("quiz-visit-salon-btn")?.addEventListener("click", () => window.ATELIER_API?.selectEraById?.(result.eraId, true));
      document.getElementById("quiz-download-card-btn")?.addEventListener("click", () => downloadQuizCertificatePng(computed));
      document.getElementById("quiz-retake-btn")?.addEventListener("click", () => {
        state.answers = Array(questions.length).fill(null); state.currentStep = 0; state.completed = false;
        try { localStorage?.removeItem?.(QUIZ_STORAGE_KEY); } catch {}
        renderQuestionnaire();
      });
    }

    state.completed ? renderResultSpread() : renderQuestionnaire();
    return { renderQuestionnaire, renderResultSpread };
  }

  const ATELIER_QUIZ = { QUIZ_STORAGE_KEY, getQuizProgress, computeQuizResult, validateQuizData, initSoulQuiz };
  if (typeof window !== "undefined") window.ATELIER_QUIZ = ATELIER_QUIZ;
  if (typeof module !== "undefined" && module.exports) module.exports = ATELIER_QUIZ;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => initSoulQuiz());
    else initSoulQuiz();
  }
})();
