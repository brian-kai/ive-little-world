/* ==========================================================================
   ATELIER IVE — Shared 5th Anniversary Letters Wall Client
   ========================================================================== */

(function () {
  "use strict";

  const S =
    (typeof window !== "undefined" && window.ATELIER_SHARED) ||
    (typeof require === "function" ? require("./shared.js") : null);

  const {
    DEVICE_TOKEN_KEY,
    LOCAL_LETTERS_KEY,
    LOCAL_LIKED_KEY,
    MAX_BODY_CHARS,
    INVISIBLE_BIDI_REGEX,
    DEFAULT_SECURITY_BADGE_TEXT,
    RECIPIENT_LABEL_MAP,
    escapeHtml,
    showToast,
    loadJsonArray,
    saveJsonArray,
    getOrCreateDeviceToken,
    buildLettersApiUrl,
    formatSyncStatus,
    formatDateFromTimestamp,
    normalizeLetter,
    sortAndFilterLocalLetters,
    hasSuspiciousClientContent,
    sanitizeAndValidateClientInput,
    parseRetryAfterSeconds,
    resolveApiErrorMessage,
    buildApiHeaders,
    buildOfflineLetters,
    createCooldownController
  } = S;

  const DEFAULT_PAGE_LIMIT = 50;
  const DEFAULT_MEMBERS_FALLBACK = [
    { id: "yujin", nameTc: "安俞真", nameEn: "AN YUJIN" },
    { id: "gaeul", nameTc: "金秋天", nameEn: "GAEUL" },
    { id: "rei", nameTc: "直井怜", nameEn: "REI" },
    { id: "wonyoung", nameTc: "張員瑛", nameEn: "JANG WONYOUNG" },
    { id: "liz", nameTc: "金志垣", nameEn: "LIZ" },
    { id: "leeseo", nameTc: "李賢瑞", nameEn: "LEESEO" }
  ];

  const notify = (msg) =>
    typeof window !== "undefined" && window.ATELIER_API?.showToast
      ? window.ATELIER_API.showToast(msg)
      : showToast(msg);

  const safeHtml = (str) =>
    typeof window !== "undefined" && window.ATELIER_API?.escapeHtml
      ? window.ATELIER_API.escapeHtml(str)
      : escapeHtml(str);

  function initLettersWall() {
    if (typeof document === "undefined") return null;
    const form = document.getElementById("letter-form");
    const grid = document.getElementById("letters-wall-grid");
    if (!form || !grid || form.dataset.lettersBound === "true") return null;
    form.dataset.lettersBound = "true";

    const byId = (id) => document.getElementById(id);
    const toSelect = byId("letter-to-input");
    const authorInput = byId("letter-author-input");
    const bodyInput = byId("letter-body-input");
    const websiteInput = byId("letter-website-input");
    const charCountEl = byId("letter-char-count");
    const submitBtn = byId("letter-submit-btn");
    const syncStatusEl = byId("letters-sync-status");
    const storageNoteEl = byId("letters-storage-note");
    const securityBadgeEl = byId("letters-security-badge");
    const countEl = byId("letters-count");
    const filterSelect = byId("letter-filter-select");
    const sortSelect = byId("letter-sort-select");
    const refreshBtn = byId("letters-refresh-btn");
    const bannerEl = byId("letters-status-banner");
    const loadMoreBtn = byId("letters-load-more-btn");

    const data = typeof window !== "undefined" ? window.ATELIER_DATA || null : null;
    const members = data?.members?.length ? data.members : DEFAULT_MEMBERS_FALLBACK;
    const defaultLetters = Array.isArray(data?.defaultLetters) ? data.defaultLetters : [];
    const recipientOptions = [
      { value: "OT6", label: "致 IVE 全體 (OT6)" },
      ...members.map((m) => ({ value: m.id, label: `致 ${m.nameTc} (${m.nameEn})` }))
    ];

    const state = {
      mode: "local",
      storageType: "local",
      deviceToken: getOrCreateDeviceToken(),
      filter: "all",
      sort: "newest",
      limit: DEFAULT_PAGE_LIMIT,
      letters: [],
      total: 0,
      hasMore: false,
      countsByRecipient: null,
      localLetters: loadJsonArray(LOCAL_LETTERS_KEY),
      localLikedIds: loadJsonArray(LOCAL_LIKED_KEY).map(String),
      isSubmitting: false,
      isLoading: false,
      isLoadingMore: false,
      inFlightLikes: new Set(),
      inFlightDeletes: new Set(),
      requestGeneration: 0
    };

    const defaultSubmitText = submitBtn ? submitBtn.textContent.trim() : "封緘並貼上短箋牆 →";
    const defaultLoadMoreText = loadMoreBtn ? loadMoreBtn.textContent.trim() : "載入更多短箋 · LOAD MORE";
    const defaultRefreshText = refreshBtn ? refreshBtn.textContent.trim() : "↻ 重新整理";
    const defaultSecurityBadgeText = securityBadgeEl ? securityBadgeEl.textContent.trim() : DEFAULT_SECURITY_BADGE_TEXT;
    const headers = (extra) => buildApiHeaders(state.deviceToken, extra);

    const cooldown = createCooldownController(
      (sec) => {
        if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = `冷卻中（請稍候 ${sec} 秒）`; }
        if (securityBadgeEl) {
          securityBadgeEl.classList.add("is-cooldown");
          securityBadgeEl.textContent = `⛨ 已觸發頻率保護冷卻，請於 ${sec} 秒後再送出`;
        }
      },
      () => {
        if (submitBtn && !state.isSubmitting) { submitBtn.disabled = false; submitBtn.textContent = defaultSubmitText; }
        if (securityBadgeEl) { securityBadgeEl.classList.remove("is-cooldown"); securityBadgeEl.textContent = defaultSecurityBadgeText; }
      }
    );

    const optHtml = recipientOptions.map((o) => `<option value="${safeHtml(o.value)}">${safeHtml(o.label)}</option>`).join("");
    if (toSelect) toSelect.innerHTML = optHtml;
    if (filterSelect) {
      filterSelect.innerHTML = `<option value="all">全部短箋</option>${optHtml}`;
      filterSelect.value = state.filter;
    }
    if (sortSelect) {
      if (sortSelect.options.length === 0) {
        sortSelect.innerHTML = '<option value="newest">最新留言 · Newest</option><option value="popular">最多愛心 · Most Loved</option>';
      }
      sortSelect.value = state.sort;
    }

    function updateCharCounter() {
      if (!charCountEl) return;
      const len = bodyInput ? String(bodyInput.value || "").length : 0;
      charCountEl.textContent = `${len} / ${MAX_BODY_CHARS}`;
      charCountEl.classList.toggle("is-near-limit", len >= 220 && len < MAX_BODY_CHARS);
      charCountEl.classList.toggle("is-at-limit", len >= MAX_BODY_CHARS);
    }

    function updateSyncStatusUI() {
      const info = formatSyncStatus(state.mode, state.storageType);
      if (syncStatusEl) {
        syncStatusEl.classList.remove("is-live", "is-local");
        syncStatusEl.classList.add(info.badgeClass);
        syncStatusEl.innerHTML = `<span class="letters-sync-pill__dot" aria-hidden="true"></span><span>${safeHtml(info.label)}</span>`;
      }
      if (storageNoteEl) storageNoteEl.textContent = info.note;
    }

    const setBanner = (msg, variant = "info") => {
      if (!bannerEl) return;
      bannerEl.hidden = false;
      bannerEl.className = `letters-banner is-${variant}`;
      bannerEl.textContent = msg;
    };
    const clearBanner = () => {
      if (!bannerEl) return;
      bannerEl.hidden = true;
      bannerEl.className = "letters-banner";
      bannerEl.textContent = "";
    };

    function renderSkeletons() {
      grid.setAttribute("aria-busy", "true");
      grid.innerHTML = Array.from({ length: 4 }, () => `
        <article class="letter-note letter-note--skeleton" aria-hidden="true">
          <div>
            <div class="letter-note__head"><span class="letter-note__skel-line letter-note__skel-line--short"></span><span class="letter-note__skel-line letter-note__skel-line--tiny"></span></div>
            <div class="letter-note__skel-stack"><span class="letter-note__skel-line letter-note__skel-line--long"></span><span class="letter-note__skel-line letter-note__skel-line--long"></span><span class="letter-note__skel-line letter-note__skel-line--med"></span></div>
          </div>
          <div class="letter-note__foot"><span class="letter-note__skel-line letter-note__skel-line--short"></span><span class="letter-note__skel-line letter-note__skel-line--tiny"></span></div>
        </article>`).join("");
      if (loadMoreBtn) loadMoreBtn.hidden = true;
    }

    function getDisplayListAndTotal() {
      if (state.mode === "remote") {
        const list = state.letters.slice();
        return { list, total: Number.isFinite(state.total) ? state.total : list.length };
      }
      const sorted = sortAndFilterLocalLetters(
        buildOfflineLetters(state.localLetters, state.localLikedIds, defaultLetters),
        state.filter,
        state.sort
      );
      return { list: sorted, total: sorted.length };
    }

    function renderWall() {
      grid.setAttribute("aria-busy", "false");
      const { list, total } = getDisplayListAndTotal();
      if (countEl) countEl.textContent = `共收錄 ${total} 封短箋`;
      if (loadMoreBtn) {
        loadMoreBtn.hidden = !(state.mode === "remote" && state.hasMore === true);
        loadMoreBtn.disabled = state.isLoadingMore;
        loadMoreBtn.textContent = state.isLoadingMore ? "載入更多中…" : defaultLoadMoreText;
      }
      if (list.length === 0) {
        grid.innerHTML = '<p class="letters-wall__empty">此分類尚無短箋，成為第一位寫下祝福的 DIVE 吧。</p>';
        return;
      }
      grid.innerHTML = list.map((note) => {
        const isLiked = Boolean(note.likedByMe);
        const hearts = Math.max(0, Number(note.hearts) || 0);
        const canDelete = note.canDelete === true;
        return `
          <article class="letter-note${canDelete ? " letter-note--own" : ""}" data-letter-id="${safeHtml(note.id)}">
            <div>
              <div class="letter-note__head">
                <span class="letter-note__recipient">${safeHtml(note.toLabel)}</span>
                <span class="letter-note__meta">${canDelete ? '<span class="letter-note__own-badge">我的短箋</span>' : ""}<span>${safeHtml(note.date)}</span></span>
              </div>
              <p class="letter-note__body" style="margin-top:0.7rem;">${safeHtml(note.body)}</p>
            </div>
            <div class="letter-note__foot">
              <span class="letter-note__author">— ${safeHtml(note.author)}</span>
              <div class="letter-note__actions">
                <button type="button" class="heart-btn${isLiked ? " is-liked" : ""}" data-heart-id="${safeHtml(note.id)}" aria-pressed="${isLiked}" aria-label="點亮愛心" ${state.inFlightLikes.has(note.id) ? "disabled" : ""}>
                  <span aria-hidden="true">${isLiked ? "♥" : "♡"}</span><span>${hearts}</span>
                </button>
                ${canDelete ? `<button type="button" class="delete-note-btn" data-delete-id="${safeHtml(note.id)}" aria-label="刪除此則短箋" ${state.inFlightDeletes.has(note.id) ? "disabled" : ""}>移除</button>` : ""}
              </div>
            </div>
          </article>`;
      }).join("");
    }

    function switchToLocalFallback() {
      state.mode = "local";
      state.storageType = "local";
      state.hasMore = false;
      state.localLetters = loadJsonArray(LOCAL_LETTERS_KEY);
      state.localLikedIds = loadJsonArray(LOCAL_LIKED_KEY).map(String);
      updateSyncStatusUI();
      renderWall();
    }

    const canRemote = () => typeof fetch === "function" && !(typeof window !== "undefined" && window.location?.protocol === "file:");

    async function fetchLetters({ showSkeleton = true } = {}) {
      const reqId = ++state.requestGeneration;
      state.isLoading = true;
      if (refreshBtn) { refreshBtn.disabled = true; refreshBtn.classList.add("is-refreshing"); refreshBtn.textContent = "同步中…"; }
      if (showSkeleton) renderSkeletons();

      if (!canRemote()) {
        state.isLoading = false;
        if (refreshBtn) { refreshBtn.disabled = false; refreshBtn.classList.remove("is-refreshing"); refreshBtn.textContent = defaultRefreshText; }
        switchToLocalFallback();
        return false;
      }

      try {
        const url = buildLettersApiUrl("/api/letters", { to: state.filter, sort: state.sort, limit: state.limit, offset: 0 });
        const res = await fetch(url, { method: "GET", mode: "same-origin", credentials: "same-origin", headers: headers(), cache: "no-store" });
        if (!res.ok) {
          if (res.status === 403 || res.status === 415 || res.status === 429) {
            const errPayload = await res.json().catch(() => null);
            const code = errPayload?.error?.code;
            if (res.status === 429 || code === "FORBIDDEN_ORIGIN" || code === "UNSUPPORTED_MEDIA_TYPE") {
              notify(resolveApiErrorMessage(res, errPayload, "無法載入短箋，請稍後再試"));
            }
          }
          throw new Error(`HTTP ${res.status}`);
        }
        const payload = await res.json();
        if (!payload?.ok || !Array.isArray(payload.letters)) throw new Error("Invalid letters payload");
        if (reqId !== state.requestGeneration) return true;

        state.mode = "remote";
        state.storageType = typeof payload.storage === "string" && payload.storage ? payload.storage : "file";
        state.letters = payload.letters.map(normalizeLetter);
        state.total = Number.isFinite(Number(payload.total)) ? Math.max(0, Math.trunc(Number(payload.total))) : state.letters.length;
        state.hasMore = Boolean(payload.hasMore);
        state.countsByRecipient = payload.countsByRecipient && typeof payload.countsByRecipient === "object" ? payload.countsByRecipient : null;
        clearBanner();
        updateSyncStatusUI();
        renderWall();
        return true;
      } catch {
        if (reqId !== state.requestGeneration) return false;
        switchToLocalFallback();
        return false;
      } finally {
        if (reqId === state.requestGeneration) {
          state.isLoading = false;
          if (refreshBtn) { refreshBtn.disabled = false; refreshBtn.classList.remove("is-refreshing"); refreshBtn.textContent = defaultRefreshText; }
        }
      }
    }

    async function handleLoadMore() {
      if (state.mode !== "remote" || !state.hasMore || state.isLoadingMore) return;
      state.isLoadingMore = true;
      if (loadMoreBtn) { loadMoreBtn.disabled = true; loadMoreBtn.textContent = "載入更多中…"; }
      try {
        const url = buildLettersApiUrl("/api/letters", { to: state.filter, sort: state.sort, limit: state.limit, offset: state.letters.length });
        const res = await fetch(url, { method: "GET", mode: "same-origin", credentials: "same-origin", headers: headers(), cache: "no-store" });
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.ok || !Array.isArray(payload.letters)) {
          const msg = resolveApiErrorMessage(res, payload, "無法載入更多短箋，請稍後再試");
          notify(msg); setBanner(msg, "error"); return;
        }
        const seen = new Set(state.letters.map((n) => n.id));
        state.letters = [...state.letters, ...payload.letters.map(normalizeLetter).filter((n) => n.id && !seen.has(n.id))];
        if (Number.isFinite(Number(payload.total))) state.total = Math.max(state.letters.length, Math.trunc(Number(payload.total)));
        state.hasMore = Boolean(payload.hasMore);
        clearBanner();
      } catch {
        const msg = "連線不穩，暫時無法載入更多短箋";
        notify(msg); setBanner(msg, "error");
      } finally {
        state.isLoadingMore = false;
        renderWall();
      }
    }

    async function handleLikeClick(id, btn) {
      if (!id || state.inFlightLikes.has(id)) return;
      if (state.mode === "local") {
        state.localLikedIds = state.localLikedIds.includes(id)
          ? state.localLikedIds.filter((x) => x !== id)
          : [...state.localLikedIds, id];
        saveJsonArray(LOCAL_LIKED_KEY, state.localLikedIds);
        return renderWall();
      }
      state.inFlightLikes.add(id);
      if (btn) btn.disabled = true;
      try {
        const res = await fetch(`/api/letters/${encodeURIComponent(id)}/like`, { method: "POST", mode: "same-origin", credentials: "same-origin", headers: headers() });
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.ok) return notify(resolveApiErrorMessage(res, payload, "無法更新愛心狀態，請稍後再試"));
        state.letters = state.letters.map((n) => n.id !== id ? n : {
          ...n,
          likedByMe: Boolean(payload.liked),
          hearts: Number.isFinite(Number(payload.hearts)) ? Math.max(0, Math.trunc(Number(payload.hearts))) : n.hearts
        });
      } catch { notify("連線失敗，無法點亮愛心"); }
      finally { state.inFlightLikes.delete(id); renderWall(); }
    }

    async function handleDeleteClick(id, btn) {
      if (!id || state.inFlightDeletes.has(id)) return;
      if (state.mode === "local") {
        state.localLetters = state.localLetters.filter((n) => String(n.id) !== id);
        state.localLikedIds = state.localLikedIds.filter((x) => x !== id);
        saveJsonArray(LOCAL_LETTERS_KEY, state.localLetters);
        saveJsonArray(LOCAL_LIKED_KEY, state.localLikedIds);
        renderWall();
        return notify("已移除該則短箋");
      }
      state.inFlightDeletes.add(id);
      if (btn) btn.disabled = true;
      try {
        const res = await fetch(`/api/letters/${encodeURIComponent(id)}`, { method: "DELETE", mode: "same-origin", credentials: "same-origin", headers: headers() });
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.ok) {
          const msg = resolveApiErrorMessage(res, payload, "無法移除該則短箋，請稍後再試");
          notify(msg); setBanner(msg, "error"); return;
        }
        state.letters = state.letters.filter((n) => n.id !== id);
        state.total = Math.max(0, state.total - 1);
        clearBanner(); notify("已移除該則短箋");
      } catch { notify("連線失敗，無法移除短箋"); }
      finally { state.inFlightDeletes.delete(id); renderWall(); }
    }

    async function handleSubmit(e) {
      e.preventDefault();
      if (state.isSubmitting || cooldown.getRemaining() > 0) return;

      const to = toSelect?.value || "OT6";
      const rawAuthor = authorInput ? authorInput.value : "";
      const rawBody = bodyInput ? bodyInput.value : "";
      const website = websiteInput ? websiteInput.value : "";
      const validated = sanitizeAndValidateClientInput(rawAuthor, rawBody);
      if (!validated.ok) {
        notify(validated.message);
        const cleanAuthor = String(rawAuthor || "").replace(INVISIBLE_BIDI_REGEX, "").trim();
        if ((validated.message.includes("署名") || hasSuspiciousClientContent(cleanAuthor)) && authorInput) authorInput.focus();
        else if (bodyInput) bodyInput.focus();
        return;
      }

      const { author, body } = validated;
      clearBanner();

      if (state.mode === "local") {
        const now = new Date();
        const found = recipientOptions.find((o) => o.value === to);
        const newNote = {
          id: `user-${Date.now()}`,
          to,
          toLabel: RECIPIENT_LABEL_MAP[to] || (found ? found.label.split(" (")[0] : "致 IVE 全體"),
          author,
          date: formatDateFromTimestamp(now),
          createdAt: now.toISOString(),
          body,
          hearts: 0,
          userCreated: true,
          canDelete: true,
          isSeed: false
        };
        state.localLetters = [newNote, ...state.localLetters];
        if (!state.localLikedIds.includes(newNote.id)) state.localLikedIds = [...state.localLikedIds, newNote.id];
        saveJsonArray(LOCAL_LETTERS_KEY, state.localLetters);
        saveJsonArray(LOCAL_LIKED_KEY, state.localLikedIds);
        state.filter = "all"; state.sort = "newest";
        if (filterSelect) filterSelect.value = "all";
        if (sortSelect) sortSelect.value = "newest";
        form.reset(); updateCharCounter(); renderWall();
        return notify("已將你的五週年短箋收錄進 ATELIER 手札");
      }

      state.isSubmitting = true;
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "封緘傳送中…"; }
      try {
        const res = await fetch("/api/letters", {
          method: "POST",
          mode: "same-origin",
          credentials: "same-origin",
          headers: headers({ "Content-Type": "application/json" }),
          body: JSON.stringify({ to, author, body, website })
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.ok || !payload.letter) {
          if (res.status === 429) {
            const retrySec = parseRetryAfterSeconds(res, 15);
            const msg = resolveApiErrorMessage(res, payload, `送出過於頻繁，請於 ${retrySec} 秒後再試`);
            cooldown.start(retrySec); notify(msg); setBanner(msg, "error"); return;
          }
          const msg = resolveApiErrorMessage(res, payload, "無法送出短箋，請稍後再試");
          notify(msg); setBanner(msg, "error"); return;
        }
        const created = normalizeLetter(payload.letter);
        form.reset(); updateCharCounter();
        state.filter = "all"; state.sort = "newest";
        if (filterSelect) filterSelect.value = "all";
        if (sortSelect) sortSelect.value = "newest";
        if (!(await fetchLetters({ showSkeleton: false }))) {
          state.mode = "remote";
          state.letters = [created, ...state.letters.filter((item) => item.id !== created.id)];
          state.total += 1;
          updateSyncStatusUI(); renderWall();
        }
        notify("已將你的五週年短箋收錄進 ATELIER 共享牆");
      } catch {
        const msg = "暫時無法連線至共享手札伺服器，請稍後再試";
        notify(msg); setBanner(msg, "error");
      } finally {
        state.isSubmitting = false;
        if (submitBtn) {
          const rem = cooldown.getRemaining();
          submitBtn.disabled = rem > 0;
          submitBtn.textContent = rem > 0 ? `冷卻中（請稍候 ${rem} 秒）` : defaultSubmitText;
        }
      }
    }

    if (bodyInput) bodyInput.addEventListener("input", updateCharCounter);
    updateCharCounter();
    form.addEventListener("reset", () => setTimeout(updateCharCounter, 0));
    form.addEventListener("submit", handleSubmit);

    if (filterSelect) filterSelect.addEventListener("change", () => {
      state.filter = filterSelect.value || "all";
      clearBanner();
      state.mode === "remote" ? fetchLetters({ showSkeleton: true }) : renderWall();
    });
    if (sortSelect) sortSelect.addEventListener("change", () => {
      state.sort = sortSelect.value === "popular" ? "popular" : "newest";
      clearBanner();
      state.mode === "remote" ? fetchLetters({ showSkeleton: true }) : renderWall();
    });
    if (refreshBtn) refreshBtn.addEventListener("click", () => { clearBanner(); fetchLetters({ showSkeleton: true }); });
    if (loadMoreBtn) loadMoreBtn.addEventListener("click", handleLoadMore);

    grid.addEventListener("click", (e) => {
      const target = e.target;
      if (!target || typeof target.closest !== "function") return;
      const heartBtn = target.closest(".heart-btn");
      if (heartBtn && grid.contains(heartBtn)) return handleLikeClick(heartBtn.getAttribute("data-heart-id"), heartBtn);
      const delBtn = target.closest(".delete-note-btn");
      if (delBtn && grid.contains(delBtn)) handleDeleteClick(delBtn.getAttribute("data-delete-id"), delBtn);
    });

    updateSyncStatusUI();
    fetchLetters({ showSkeleton: true });

    return {
      refresh: () => fetchLetters({ showSkeleton: true }),
      getState: () => ({ mode: state.mode, storageType: state.storageType, filter: state.filter, sort: state.sort, total: state.total, hasMore: state.hasMore })
    };
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => initLettersWall());
    else initLettersWall();
  }

  const exportedApi = {
    DEVICE_TOKEN_KEY,
    LOCAL_LETTERS_KEY,
    LOCAL_LIKED_KEY,
    getOrCreateDeviceToken,
    buildLettersApiUrl,
    formatSyncStatus,
    normalizeLetter,
    sortAndFilterLocalLetters,
    sanitizeAndValidateClientInput,
    initLettersWall
  };
  if (typeof window !== "undefined") window.ATELIER_LETTERS = window.ATELIER_LETTERS_CLIENT = exportedApi;
  if (typeof module !== "undefined" && module.exports) module.exports = exportedApi;
})();
