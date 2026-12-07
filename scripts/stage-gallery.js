/* ==========================================================================
   ATELIER IVE — Stage Gallery & Playbill Archive Engine
   ========================================================================== */

(function () {
  "use strict";

  const STAGE_STORAGE_KEY = "atelier_ive_saved_stages_v1";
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

  function filterStages(stages, category = "all", savedOnly = false, savedIds = []) {
    const list = Array.isArray(stages) ? stages : [];
    const activeCat = category || "all";
    const savedSet = new Set(Array.isArray(savedIds) ? savedIds : []);
    return list.filter((s) => s && (activeCat === "all" || s.category === activeCat) && (!savedOnly || savedSet.has(s.id)));
  }

  function getStageStats(stages, savedIds = []) {
    const list = Array.isArray(stages) ? stages : [];
    const savedSet = new Set(Array.isArray(savedIds) ? savedIds : []);
    const byCategory = { tour: 0, festival: 0, awards: 0, showcase: 0 };
    let savedCount = 0;
    for (const s of list) {
      if (!s) continue;
      if (Object.prototype.hasOwnProperty.call(byCategory, s.category)) byCategory[s.category] += 1;
      if (savedSet.has(s.id)) savedCount += 1;
    }
    return { total: list.length, savedCount, byCategory };
  }

  function toggleSavedStage(savedIds, stageId) {
    const list = Array.isArray(savedIds) ? savedIds.slice() : [];
    if (!stageId) return list;
    return list.includes(stageId) ? list.filter((id) => id !== stageId) : [...list, stageId];
  }

  function getAdjacentStageIndex(currentIndex, delta, total) {
    if (!Number.isFinite(total) || total <= 0) return -1;
    const len = Math.trunc(total);
    if (len <= 0) return -1;
    const idx = Number.isFinite(currentIndex) ? Math.trunc(currentIndex) : 0;
    const step = Number.isFinite(delta) ? Math.trunc(delta) : 0;
    return (((idx + step) % len) + len) % len;
  }

  function validateStageData(stageData, atelierData) {
    const errors = [];
    if (!stageData || typeof stageData !== "object") return { valid: false, errors: ["stageData must be an object"] };
    const stages = stageData.stages;
    if (!Array.isArray(stages) || stages.length === 0) return { valid: false, errors: ["stageData.stages must be a non-empty array"] };

    const refData = atelierData !== undefined ? atelierData : typeof window !== "undefined" ? window.ATELIER_DATA : undefined;
    const validEraIds = refData && typeof refData === "object"
      ? new Set((Array.isArray(refData.discography) ? refData.discography : []).map((d) => d?.id).filter(Boolean))
      : null;
    const validTrackIds = refData && typeof refData === "object"
      ? new Set((Array.isArray(refData.soundtrack) ? refData.soundtrack : []).map((t) => t?.id).filter(Boolean))
      : null;
    const seenIds = new Set();

    stages.forEach((stage, idx) => {
      const label = stage?.id ? `stage "${stage.id}"` : `stage at index ${idx}`;
      if (!stage || typeof stage !== "object") return errors.push(`${label} must be an object`);
      if (typeof stage.id !== "string" || !stage.id.trim()) errors.push(`stage at index ${idx} is missing a valid id`);
      else if (seenIds.has(stage.id)) errors.push(`duplicate stage id "${stage.id}"`);
      else seenIds.add(stage.id);

      if (typeof stage.eraId !== "string" || !stage.eraId.trim()) errors.push(`${label} is missing eraId`);
      else if (validEraIds && !validEraIds.has(stage.eraId)) errors.push(`${label} references unknown eraId "${stage.eraId}"`);

      if (typeof stage.trackId !== "string" || !stage.trackId.trim()) errors.push(`${label} is missing trackId`);
      else if (validTrackIds && !validTrackIds.has(stage.trackId)) errors.push(`${label} references unknown trackId "${stage.trackId}"`);

      if (!Array.isArray(stage.setlist) || stage.setlist.length === 0 || stage.setlist.some((t) => typeof t !== "string" || !t.trim())) {
        errors.push(`${label} must have a non-empty setlist`);
      }
      for (const req of ["photo", "photoAlt", "photoCredit"]) {
        if (typeof stage[req] !== "string" || !stage[req].trim()) errors.push(`${label} is missing ${req}`);
      }
    });
    return { valid: errors.length === 0, errors };
  }

  function loadSavedStageIds(validIds) {
    const raw = S ? S.loadJsonArray(STAGE_STORAGE_KEY) : [];
    const seen = new Set();
    return raw.filter((id) => {
      if (typeof id !== "string" || seen.has(id) || (validIds && !validIds.has(id))) return false;
      seen.add(id);
      return true;
    });
  }

  let keydownBound = false;
  const galleryState = { activeCategory: "all", savedOnly: false, savedIds: [], modalIndex: -1, lastFocusedElement: null };
  const getStageData = () => (typeof window !== "undefined" ? window.ATELIER_STAGE_DATA || null : null);
  const getAtelierData = () => (typeof window !== "undefined" ? window.ATELIER_DATA || null : null);

  function updateSavedControlsUI() {
    const stages = getStageData()?.stages || [];
    const stats = getStageStats(stages, galleryState.savedIds);
    const countEl = document.getElementById("stage-saved-count");
    if (countEl) countEl.textContent = String(stats.savedCount);
    const toggle = document.getElementById("stage-saved-toggle");
    if (toggle) { toggle.setAttribute("aria-pressed", String(galleryState.savedOnly)); toggle.classList.toggle("is-active", galleryState.savedOnly); }
  }

  function syncFilterButtonsUI() {
    const filtersEl = document.getElementById("stage-gallery-filters");
    if (!filtersEl) return;
    filtersEl.querySelectorAll(".stage-filter-tab").forEach((btn) => {
      const active = btn.getAttribute("data-stage-filter") === galleryState.activeCategory;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
  }

  function handleToggleSave(stageId) {
    const stages = getStageData()?.stages || [];
    const stage = stages.find((s) => s.id === stageId);
    const wasSaved = galleryState.savedIds.includes(stageId);
    galleryState.savedIds = toggleSavedStage(galleryState.savedIds, stageId);
    if (S) S.saveJsonArray(STAGE_STORAGE_KEY, galleryState.savedIds);
    updateSavedControlsUI();
    renderStageGrid();

    const modalSaveBtn = document.getElementById("stage-modal-save-btn");
    if (modalSaveBtn && galleryState.modalIndex >= 0 && stages[galleryState.modalIndex]?.id === stageId) {
      const nowSaved = galleryState.savedIds.includes(stageId);
      modalSaveBtn.setAttribute("aria-pressed", String(nowSaved));
      modalSaveBtn.classList.toggle("is-saved", nowSaved);
      modalSaveBtn.textContent = nowSaved ? "★ 已收藏舞台" : "☆ 收藏此舞台";
    }
    if (stage) showToast(wasSaved ? `已取消收藏「${stage.title}」` : `已收藏「${stage.title}」至舞台典藏`);
  }

  function renderStageModal(stage, focusSelector = null) {
    const visual = document.getElementById("stage-modal-visual");
    const body = document.getElementById("stage-modal-body");
    if (!stage || !visual || !body) return;

    const atelier = getAtelierData();
    const era = atelier?.discography?.find((d) => d.id === stage.eraId);
    const track = atelier?.soundtrack?.find((t) => t.id === stage.trackId);
    const isSaved = galleryState.savedIds.includes(stage.id);
    const hasPhoto = typeof stage.photo === "string" && stage.photo.trim().length > 0;

    visual.style.setProperty("--stage-accent", stage.accent || "#cfb17f");
    visual.style.setProperty("--stage-bg", stage.bg || "#1f1b18");
    visual.style.setProperty("--photo-pos", stage.photoPosition || "center 35%");
    visual.innerHTML = `
      <div class="stage-playbill__plate-code">${escapeHtml(stage.plateNo)} · ${escapeHtml(stage.categoryLabel)}</div>
      <div class="stage-playbill__art${hasPhoto ? " has-photo" : ""}">
        ${hasPhoto ? `<img class="stage-playbill__photo" src="${escapeHtml(stage.photo)}" alt="${escapeHtml(stage.photoAlt || stage.title)}" decoding="async" />` : ""}
        <div class="stage-playbill__art-fallback" aria-hidden="true">${stage.artworkSvg || ""}</div>
      </div>
      <div class="stage-playbill__caption">
        <div>${escapeHtml(stage.city)} · ${escapeHtml(stage.date)}</div>
        <div class="stage-playbill__attendance">${escapeHtml(stage.attendance)}</div>
        <div class="stage-playbill__credit-row">
          <div class="stage-playbill__credit">${escapeHtml(stage.photoCredit || "Wikimedia Commons (CC)")}</div>
          <div class="stage-playbill__seal" aria-hidden="true">${stage.artworkSvg || ""}</div>
        </div>
      </div>`;

    const modalPhoto = visual.querySelector(".stage-playbill__photo");
    if (modalPhoto) {
      modalPhoto.addEventListener("error", () => {
        visual.querySelector(".stage-playbill__art")?.classList.remove("has-photo");
        modalPhoto.remove();
      }, { once: true });
    }

    const fact = (lbl, val) => `<div class="stage-playbill__fact"><div class="stage-playbill__fact-label">${lbl}</div><div class="stage-playbill__fact-val">${escapeHtml(val)}</div></div>`;
    body.innerHTML = `
      <div>
        <div class="stage-playbill__kicker">${escapeHtml(stage.plateNo)} · ${escapeHtml(stage.categoryLabel)}</div>
        <h3 class="stage-playbill__title" id="stage-modal-title">${escapeHtml(stage.title)}</h3>
        <div class="stage-playbill__subtitle">${escapeHtml(stage.subtitle)}</div>
      </div>
      <div class="stage-playbill__facts">
        ${fact("演出日期 Date", stage.date)}
        ${fact("城市與場館 Venue", `${stage.city} · ${stage.venue}`)}
        ${fact("對應時代 Era", era ? `${era.title} (${era.year})` : stage.eraId)}
        ${fact("舞台規模 Scale", stage.attendance)}
      </div>
      <p class="stage-playbill__essay">${escapeHtml(stage.essay)}</p>
      <div>
        <div class="stage-playbill__fact-label">CURATED SETLIST · 精選舞台曲目</div>
        <ol class="stage-playbill__setlist" aria-label="${escapeHtml(stage.title)} 精選曲目">
          ${(Array.isArray(stage.setlist) ? stage.setlist : []).map((song, idx) =>
            `<li class="stage-playbill__track"><span class="stage-playbill__track-num">${String(idx + 1).padStart(2, "0")}</span><span class="stage-playbill__track-name">${escapeHtml(song)}</span></li>`).join("")}
        </ol>
      </div>
      <div class="stage-playbill__actions">
        <button type="button" class="btn-salon" id="stage-modal-play-btn">▶ 播放代表曲〈${escapeHtml(track ? track.title : stage.trackId)}〉</button>
        <button type="button" class="btn-salon btn-salon--ghost ${isSaved ? "is-saved" : ""}" id="stage-modal-save-btn" aria-pressed="${isSaved}">${isSaved ? "★ 已收藏舞台" : "☆ 收藏此舞台"}</button>
        <div class="stage-playbill__nav">
          <button type="button" class="btn-salon btn-salon--ghost" id="stage-modal-prev-btn" aria-label="上一個舞台">← PREV</button>
          <button type="button" class="btn-salon btn-salon--ghost" id="stage-modal-next-btn" aria-label="下一個舞台">NEXT →</button>
        </div>
      </div>`;

    document.getElementById("stage-modal-play-btn")?.addEventListener("click", () => window.ATELIER_API?.playSoundtrackById?.(stage.trackId, true));
    document.getElementById("stage-modal-save-btn")?.addEventListener("click", () => handleToggleSave(stage.id));
    document.getElementById("stage-modal-prev-btn")?.addEventListener("click", () => navigateStageModal(-1, "#stage-modal-prev-btn"));
    document.getElementById("stage-modal-next-btn")?.addEventListener("click", () => navigateStageModal(1, "#stage-modal-next-btn"));
    if (focusSelector) document.querySelector(focusSelector)?.focus?.();
  }

  function navigateStageModal(delta, focusSelector = null) {
    const stages = getStageData()?.stages || [];
    const nextIdx = getAdjacentStageIndex(galleryState.modalIndex, delta, stages.length);
    if (nextIdx >= 0 && stages[nextIdx]) {
      galleryState.modalIndex = nextIdx;
      renderStageModal(stages[nextIdx], focusSelector);
    }
  }

  function openStageModal(stageId) {
    const backdrop = document.getElementById("stage-modal");
    const stages = getStageData()?.stages || [];
    const idx = stages.findIndex((s) => s.id === stageId);
    if (!backdrop || idx < 0) return;
    galleryState.lastFocusedElement = document.activeElement;
    galleryState.modalIndex = idx;
    renderStageModal(stages[idx]);
    backdrop.classList.add("is-open");
    backdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    document.getElementById("stage-modal-close-btn")?.focus?.();
  }

  function closeStageModal() {
    const backdrop = document.getElementById("stage-modal");
    if (!backdrop || !backdrop.classList.contains("is-open")) return;
    backdrop.classList.remove("is-open");
    backdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    galleryState.modalIndex = -1;
    if (galleryState.lastFocusedElement && document.contains(galleryState.lastFocusedElement)) galleryState.lastFocusedElement.focus?.();
    galleryState.lastFocusedElement = null;
  }

  function renderStageGrid() {
    const grid = document.getElementById("stage-gallery-grid");
    const stageData = getStageData();
    if (!grid || !Array.isArray(stageData?.stages)) return;

    const filtered = filterStages(stageData.stages, galleryState.activeCategory, galleryState.savedOnly, galleryState.savedIds);
    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="stage-gallery__empty">
          <p class="stage-gallery__empty-title">目前尚未收藏符合條件的舞台紀實</p>
          <p class="stage-gallery__empty-desc">點選任一舞台卡片上的「☆ 收藏」，或先切換回全部舞台目錄繼續瀏覽。</p>
          <button type="button" class="btn-salon" id="stage-reset-filter-btn">顯示全部舞台 · RESET FILTERS</button>
        </div>`;
      document.getElementById("stage-reset-filter-btn")?.addEventListener("click", () => {
        galleryState.activeCategory = "all"; galleryState.savedOnly = false;
        syncFilterButtonsUI(); updateSavedControlsUI(); renderStageGrid();
      });
      return;
    }

    grid.innerHTML = filtered.map((stage) => {
      const isSaved = galleryState.savedIds.includes(stage.id);
      const hasPhoto = typeof stage.photo === "string" && stage.photo.trim().length > 0;
      const photoPos = stage.photoPosition || "center 35%";
      return `
        <article class="stage-card" data-stage-id="${escapeHtml(stage.id)}" data-stage-category="${escapeHtml(stage.category)}">
          <div class="stage-card__plate${hasPhoto ? " has-photo" : ""}" style="--stage-accent: ${escapeHtml(stage.accent || "#cfb17f")}; --stage-bg: ${escapeHtml(stage.bg || "#1f1b18")}; --photo-pos: ${escapeHtml(photoPos)};">
            ${hasPhoto ? `<img class="stage-card__photo" src="${escapeHtml(stage.photo)}" alt="${escapeHtml(stage.photoAlt || stage.title)}" loading="lazy" decoding="async" /><div class="stage-card__scrim" aria-hidden="true"></div>` : ""}
            <div class="stage-card__plate-top"><span>${escapeHtml(stage.plateNo)}</span><span>${escapeHtml(stage.categoryLabel)}</span></div>
            <div class="stage-card__svg" aria-hidden="true">${stage.artworkSvg || ""}</div>
            <div class="stage-card__plate-foot"><span class="stage-card__plate-loc">${escapeHtml(stage.city)} · ${escapeHtml(stage.date)}</span>${isSaved ? '<span class="stage-card__saved-badge">★ SAVED</span>' : ""}</div>
          </div>
          <div class="stage-card__body">
            <div class="stage-card__meta"><span>${escapeHtml(stage.date)}</span><span>${escapeHtml(stage.city)}</span></div>
            <h3 class="stage-card__title">${escapeHtml(stage.title)}</h3>
            <div class="stage-card__venue">${escapeHtml(stage.venue)}</div>
            <p class="stage-card__highlight">${escapeHtml(stage.highlight)}</p>
            <div class="stage-card__footer">
              <button type="button" class="stage-card__open-btn" data-open-stage="${escapeHtml(stage.id)}">翻閱舞台紀實 →</button>
              <button type="button" class="stage-card__save-btn ${isSaved ? "is-saved" : ""}" data-save-stage="${escapeHtml(stage.id)}" aria-pressed="${isSaved}" aria-label="${isSaved ? "取消收藏" : "收藏"} ${escapeHtml(stage.title)}">${isSaved ? "★ 已收藏" : "☆ 收藏"}</button>
            </div>
          </div>
        </article>`;
    }).join("");

    grid.querySelectorAll(".stage-card__photo").forEach((img) => {
      img.addEventListener("error", () => {
        const plate = img.closest(".stage-card__plate");
        if (plate) { plate.classList.remove("has-photo"); plate.querySelector(".stage-card__scrim")?.remove(); }
        img.remove();
      }, { once: true });
    });

    grid.querySelectorAll(".stage-card").forEach((card) => {
      const stageId = card.getAttribute("data-stage-id");
      [".stage-card__open-btn", ".stage-card__plate", ".stage-card__title"].forEach((sel) => {
        card.querySelector(sel)?.addEventListener("click", () => openStageModal(stageId));
      });
      card.querySelector(".stage-card__save-btn")?.addEventListener("click", (e) => { e.stopPropagation(); handleToggleSave(stageId); });
    });
  }

  function bindStageControls() {
    const filtersEl = document.getElementById("stage-gallery-filters");
    const stageData = getStageData();
    if (filtersEl) {
      if (!filtersEl.querySelector(".stage-filter-tab") && Array.isArray(stageData?.categories)) {
        filtersEl.innerHTML = stageData.categories.map((cat) =>
          `<button type="button" class="stage-filter-tab ${cat.id === galleryState.activeCategory ? "is-active" : ""}" data-stage-filter="${escapeHtml(cat.id)}" role="tab" aria-selected="${cat.id === galleryState.activeCategory}">${escapeHtml(cat.label)}</button>`).join("");
      }
      if (filtersEl.dataset.stageBound !== "true") {
        filtersEl.dataset.stageBound = "true";
        filtersEl.querySelectorAll(".stage-filter-tab").forEach((btn) => btn.addEventListener("click", () => {
          galleryState.activeCategory = btn.getAttribute("data-stage-filter") || "all";
          syncFilterButtonsUI(); renderStageGrid();
        }));
      }
    }

    const savedToggle = document.getElementById("stage-saved-toggle");
    if (savedToggle && savedToggle.dataset.stageBound !== "true") {
      savedToggle.dataset.stageBound = "true";
      savedToggle.addEventListener("click", () => { galleryState.savedOnly = !galleryState.savedOnly; updateSavedControlsUI(); renderStageGrid(); });
    }
    const closeBtn = document.getElementById("stage-modal-close-btn");
    if (closeBtn && closeBtn.dataset.stageBound !== "true") { closeBtn.dataset.stageBound = "true"; closeBtn.addEventListener("click", closeStageModal); }
    const backdrop = document.getElementById("stage-modal");
    if (backdrop && backdrop.dataset.stageBound !== "true") { backdrop.dataset.stageBound = "true"; backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeStageModal(); }); }
    if (!keydownBound && typeof document !== "undefined") {
      keydownBound = true;
      document.addEventListener("keydown", (e) => {
        if (!document.getElementById("stage-modal")?.classList.contains("is-open")) return;
        if (e.key === "Escape") { e.preventDefault(); closeStageModal(); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); navigateStageModal(-1); }
        else if (e.key === "ArrowRight") { e.preventDefault(); navigateStageModal(1); }
      });
    }
  }

  function initStageGallery() {
    if (typeof document === "undefined") return;
    const stageData = getStageData();
    const grid = document.getElementById("stage-gallery-grid");
    if (!Array.isArray(stageData?.stages) || !grid) return;

    galleryState.savedIds = loadSavedStageIds(new Set(stageData.stages.map((s) => s.id)));
    const metricsEl = document.getElementById("stage-gallery-metrics");
    if (metricsEl && Array.isArray(stageData.metrics)) {
      metricsEl.innerHTML = stageData.metrics.map((m) => `
        <div class="stage-metric">
          <div class="stage-metric__val">${escapeHtml(m.value)}</div>
          <div class="stage-metric__label">${escapeHtml(m.label)}</div>
          ${m.sub ? `<div class="stage-metric__sub">${escapeHtml(m.sub)}</div>` : ""}
        </div>`).join("");
    }
    bindStageControls(); syncFilterButtonsUI(); updateSavedControlsUI(); renderStageGrid();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initStageGallery);
    else initStageGallery();
  }

  const exportedApi = { STORAGE_KEY: STAGE_STORAGE_KEY, filterStages, getStageStats, toggleSavedStage, getAdjacentStageIndex, validateStageData, initStageGallery };
  if (typeof window !== "undefined") window.ATELIER_STAGE = exportedApi;
  if (typeof module !== "undefined" && module.exports) module.exports = exportedApi;
})();
