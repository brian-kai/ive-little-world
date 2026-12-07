/* ==========================================================================
   ATELIER IVE — Concert Vault Engine · 演唱會專區播放器與篩選引擎
   Pure logic exports for Node unit tests + safe DOM controller
   ========================================================================== */

(function () {
  "use strict";

  const VALID_CATEGORIES = ["full-show", "fancam", "festival", "vlog"];
  const VALID_SORT_MODES = ["newest", "oldest", "title"];
  const YT_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
  const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
  const DURATION_REGEX = /^(?:\d{1,2}:[0-5]\d:[0-5]\d|\d{1,2}:[0-5]\d)$/;
  const TITLE_COLLATOR = typeof Intl !== "undefined" && typeof Intl.Collator === "function"
    ? new Intl.Collator("zh-Hant-TW", { numeric: true, sensitivity: "base" })
    : null;
  const ALLOWED_YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com", "youtu.be", "www.youtu.be"]);

  function isSafeRelativeAssetPath(value) {
    if (typeof value !== "string") return false;
    const trimmed = value.trim();
    if (!trimmed || trimmed.startsWith("/") || trimmed.startsWith("\\") || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || /[\u0000-\u001f\u007f]/.test(trimmed)) return false;
    return !trimmed.replace(/\\/g, "/").split("/").some((seg) => seg === ".." || seg === ".");
  }

  function isValidIsoDate(value) {
    if (typeof value !== "string" || !DATE_REGEX.test(value)) return false;
    const [year, month, day] = value.split("-").map(Number);
    if (month < 1 || month > 12 || day < 1 || day > 31) return false;
    const p = new Date(0);
    p.setUTCFullYear(year, month - 1, day);
    return p.getUTCFullYear() === year && p.getUTCMonth() === month - 1 && p.getUTCDate() === day;
  }

  function parseYouTubeId(urlOrId) {
    if (typeof urlOrId !== "string") return null;
    const trimmed = urlOrId.trim();
    if (!trimmed) return null;
    if (YT_ID_REGEX.test(trimmed)) return trimmed;
    let candidate = trimmed;
    if (/^(www\.|m\.|music\.)?(youtube\.com|youtube-nocookie\.com|youtu\.be)\//i.test(candidate)) candidate = "https://" + candidate;
    let parsed;
    try { parsed = new URL(candidate); } catch { return null; }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_YT_HOSTS.has(host)) return null;
    const segs = parsed.pathname.split("/").filter(Boolean);
    let id = "";
    if (host === "youtu.be" || host === "www.youtu.be") id = segs[0] || "";
    else if (segs[0] === "watch" || parsed.searchParams.has("v")) id = parsed.searchParams.get("v") || "";
    else if (segs.length >= 2 && ["embed", "shorts", "live", "v"].includes(segs[0])) id = segs[1] || "";
    return YT_ID_REGEX.test(id) ? id : null;
  }

  function buildEmbedUrl(id) {
    const parsedId = parseYouTubeId(id);
    return parsedId ? `https://www.youtube-nocookie.com/embed/${parsedId}?rel=0` : null;
  }

  function filterConcerts(list, categoryId = "all") {
    const items = Array.isArray(list) ? list : [];
    const cat = typeof categoryId === "string" && categoryId.trim() ? categoryId.trim() : "all";
    return items.filter((item) => item && typeof item === "object" && (cat === "all" || item.category === cat));
  }

  function searchConcerts(list, query = "") {
    const valid = (Array.isArray(list) ? list : []).filter((item) => item && typeof item === "object");
    const norm = typeof query === "string" ? query.trim().toLowerCase() : "";
    if (!norm) return valid;
    const hasMatch = (v) => typeof v === "string" && v.toLowerCase().includes(norm);
    return valid.filter((it) => hasMatch(it.title) || hasMatch(it.venue) || hasMatch(it.city) || (Array.isArray(it.tags) && it.tags.some(hasMatch)) || (Array.isArray(it.setlist) && it.setlist.some(hasMatch)));
  }

  function sortConcerts(list, sortBy = "newest") {
    const items = (Array.isArray(list) ? list : []).filter((item) => item && typeof item === "object");
    const mode = VALID_SORT_MODES.includes(sortBy) ? sortBy : "newest";
    if (mode === "title") {
      const n = items.length;
      const dec = new Array(n);
      for (let i = 0; i < n; i += 1) {
        const t = typeof items[i].title === "string" ? items[i].title : "";
        let numStart = -1;
        for (let j = 0; j < t.length; j += 1) { const c = t.charCodeAt(j); if (c >= 48 && c <= 57) { numStart = j; break; } }
        if (numStart !== -1) {
          let end = numStart + 1, num = t.charCodeAt(numStart) - 48;
          while (end < t.length) { const c = t.charCodeAt(end); if (c < 48 || c > 57) break; num = num * 10 + (c - 48); end += 1; }
          dec[i] = { item: items[i], t, pfx: t.slice(0, numStart), num, sfx: t.slice(end) };
        } else dec[i] = { item: items[i], t, pfx: t, num: -1, sfx: "" };
      }
      dec.sort((a, b) => {
        if (a.pfx === b.pfx && a.num >= 0 && b.num >= 0) {
          if (a.num !== b.num) return a.num - b.num;
          if (a.sfx === b.sfx && a.t === b.t) return 0;
        }
        return TITLE_COLLATOR ? TITLE_COLLATOR.compare(a.t, b.t) : (a.t < b.t ? -1 : a.t > b.t ? 1 : 0);
      });
      const out = new Array(n);
      for (let i = 0; i < n; i += 1) out[i] = dec[i].item;
      return out;
    }
    return items.slice().sort((a, b) => {
      const da = typeof a.date === "string" ? a.date : "", db = typeof b.date === "string" ? b.date : "";
      if (da === db) return 0;
      return mode === "oldest" ? (da < db ? -1 : 1) : (da > db ? -1 : 1);
    });
  }

  function getVisibleConcerts(list, options = {}) {
    const opts = options && typeof options === "object" ? options : {};
    return sortConcerts(searchConcerts(filterConcerts(list, opts.category || "all"), opts.query || ""), opts.sort || "newest");
  }

  const isValidPosterValue = (val, isYt) => {
    const str = String(val).trim();
    return isSafeRelativeAssetPath(str) || str.startsWith("blob:") || str.startsWith("data:") || (isYt && /^https:\/\/i\.ytimg\.com\/vi\/[A-Za-z0-9_-]{11}\//.test(str));
  };

  function validateConcert(obj) {
    const errors = [];
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { valid: false, errors: ["concert entry must be an object"] };
    const isCloud = obj.origin === "cloud";
    const nonEmpty = (v) => typeof v === "string" && v.trim();
    if (!nonEmpty(obj.id)) errors.push("id must be a non-empty string");
    if (!nonEmpty(obj.title)) errors.push("title must be a non-empty string");
    if (obj.subtitle !== undefined && typeof obj.subtitle !== "string") errors.push("subtitle must be a string when provided");
    if (!isValidIsoDate(obj.date)) errors.push("date must be a valid YYYY-MM-DD calendar date");
    if (!nonEmpty(obj.venue)) errors.push("venue must be a non-empty string");
    if (typeof obj.city !== "string" || (!isCloud && !obj.city.trim())) errors.push("city must be a non-empty string");
    if (typeof obj.category !== "string" || !VALID_CATEGORIES.includes(obj.category)) errors.push(`category must be one of: ${VALID_CATEGORIES.join(", ")}`);

    if (!obj.source || typeof obj.source !== "object" || Array.isArray(obj.source)) errors.push("source must be an object with type and src");
    else {
      const { type, src, poster, posterUrl } = obj.source;
      const isYt = type === "youtube";
      if (type !== "local" && !isYt && type !== "blob") errors.push('source.type must be "local", "youtube", or "blob"');
      else if (isYt && (!nonEmpty(src) || !parseYouTubeId(src))) errors.push("source.src must be a valid YouTube URL or 11-character video id");
      else if (type === "local" && (!nonEmpty(src) || !isSafeRelativeAssetPath(src))) errors.push("source.src for local videos must be a safe relative path");
      if (poster && !isValidPosterValue(poster, isYt)) errors.push("source.poster must be a safe relative path or blob/data url when provided");
      if (posterUrl && !isValidPosterValue(posterUrl, isYt)) errors.push("source.posterUrl must be a safe relative path or blob/data url when provided");
    }

    if (typeof obj.duration !== "string" || ((obj.duration.trim() || !isCloud) && !DURATION_REGEX.test(obj.duration.trim()))) errors.push('duration must match "MM:SS" or "H:MM:SS"');
    if (typeof obj.description !== "string" || (!isCloud && !obj.description.trim())) errors.push("description must be a non-empty string");
    if (!Array.isArray(obj.setlist) || (!isCloud && obj.setlist.length === 0) || obj.setlist.some((t) => typeof t !== "string" || !t.trim())) errors.push("setlist must be a non-empty array of strings");
    if (!Array.isArray(obj.tags) || obj.tags.some((t) => typeof t !== "string" || !t.trim())) errors.push("tags must be an array of non-empty strings");
    return { valid: errors.length === 0, errors };
  }

  function getConcertThumbnail(concert) {
    if (!concert || !concert.source || typeof concert.source !== "object") return "";
    const { type, src, poster, posterUrl } = concert.source;
    if (posterUrl && (typeof posterUrl === "string" || String(posterUrl).startsWith("blob:") || String(posterUrl).startsWith("data:"))) return String(posterUrl).trim();
    if (poster && (isSafeRelativeAssetPath(poster) || String(poster).startsWith("blob:") || String(poster).startsWith("data:"))) return String(poster).trim();
    if (type === "youtube") {
      const ytId = parseYouTubeId(src);
      if (ytId) return `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
    }
    return concert.origin === "local-upload" || type === "blob" ? "assets/videos/poster-showcase-rehearsal.jpg" : "";
  }

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k === "onClick") node.addEventListener("click", v);
        else node.setAttribute(k, v === true ? "" : String(v));
      }
    }
    for (const c of children) if (c) node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    return node;
  }

  function initConcertVault() {
    if (typeof document === "undefined") return;
    if (!globalThis.ATELIER_CONCERT_UPLOAD) {
      try { document.head.appendChild(el("script", { src: "/scripts/concert-upload.js" })); } catch {}
    }

    const byId = (id) => document.getElementById(id);
    const rootSection = byId("concert-vault");
    if (!rootSection) return;
    const dataSource = (typeof window !== "undefined" && window.CONCERT_DATA) || (typeof CONCERT_DATA !== "undefined" ? CONCERT_DATA : null);
    let allConcerts = Array.isArray(dataSource?.concerts) ? dataSource.concerts.slice() : [];
    const categories = Array.isArray(dataSource?.categories) ? dataSource.categories : [
      { id: "full-show", label: "FULL SHOW · 完整場次" }, { id: "fancam", label: "FANCAM · 直拍" },
      { id: "festival", label: "FESTIVAL · 音樂節" }, { id: "vlog", label: "VLOG · 追星紀錄" }
    ];
    const categoryLabelMap = new Map(categories.map((c) => [c.id, c.label]));
    const [filtersEl, searchInput, sortSelect, gridEl, countEl, emptyEl, modalEl, stageEl, modalTitleEl, modalMetaEl, modalDescEl, modalSetlistEl, closeBtn, prevBtn, nextBtn] = [
      "concert-filters", "concert-search", "concert-sort", "concert-grid", "concert-count", "concert-empty",
      "concert-player-modal", "concert-player-stage", "concert-player-title", "concert-player-meta",
      "concert-player-description", "concert-player-setlist", "concert-player-close", "concert-player-prev", "concert-player-next"
    ].map(byId);

    const state = {
      category: "all", query: "",
      sort: sortSelect && VALID_SORT_MODES.includes(sortSelect.value) ? sortSelect.value : "newest",
      visibleConcerts: [], activeIndex: -1, lastFocusedElement: null
    };
    let activePlayerVideoUrl = null;

    if (dataSource?.intro) {
      const setIntro = (sel, txt) => { const node = rootSection.querySelector(sel); if (node && txt) node.textContent = txt; };
      setIntro("[data-concert-intro-eyebrow]", dataSource.intro.eyebrow);
      setIntro("[data-concert-intro-title]", dataSource.intro.title);
      setIntro("[data-concert-intro-lede]", dataSource.intro.lede);
    }

    function syncFilterButtons() {
      filtersEl?.querySelectorAll("button[data-concert-filter]").forEach((btn) => {
        const active = btn.getAttribute("data-concert-filter") === state.category;
        btn.classList.toggle("is-active", active); btn.setAttribute("aria-pressed", String(active));
      });
    }

    function renderFilterButtons() {
      if (!filtersEl) return;
      const frag = document.createDocumentFragment();
      for (const def of [{ id: "all", label: "ALL · 全部影像" }, ...categories]) {
        if (!def || typeof def.id !== "string") continue;
        const active = state.category === def.id;
        frag.appendChild(el("button", { type: "button", class: `concert-filter-btn${active ? " is-active" : ""}`, "data-concert-filter": def.id, "aria-pressed": String(active), text: def.label || def.id }));
      }
      filtersEl.replaceChildren(frag);
    }

    function buildConcertCard(c) {
      const thumbUrl = getConcertThumbnail(c);
      const isLocalBlob = c.origin === "local-upload" || c.source?.type === "blob";
      const badgeCls = isLocalBlob || c.origin === "local-youtube" ? "concert-card__badge--local" : c.origin === "cloud" ? "concert-card__badge--cloud" : "";
      const badgeText = isLocalBlob ? "本機上傳" : c.origin === "cloud" ? "雲端收錄" : c.origin === "local-youtube" ? "本機連結" : (c.source?.type === "youtube" ? "YOUTUBE" : "LOCAL");
      const media = el("div", { class: "concert-card__media" },
        thumbUrl && el("img", { class: "concert-card__thumb", src: thumbUrl, alt: c.title ? `${c.title} 影像縮圖` : "演唱會影像縮圖", loading: "lazy", decoding: "async" }),
        el("span", { class: `concert-card__badge${badgeCls ? ` ${badgeCls}` : ""}`, text: badgeText }),
        c.duration && el("span", { class: "concert-card__duration", text: c.duration })
      );
      const tagsUl = Array.isArray(c.tags) && c.tags.length > 0
        ? el("ul", { class: "concert-card__tags" }, ...c.tags.slice(0, 4).map((t) => el("li", { class: "concert-card__tag", text: `#${t}` })))
        : null;
      const footer = el("div", { class: "concert-card__footer" },
        tagsUl,
        el("button", { type: "button", class: "concert-card__play-btn", "aria-label": `播放 ${c.title || "影像"}`, text: "播放影像 · Play" }),
        c.canDelete === true && el("button", { type: "button", class: "concert-card__delete-btn", "data-concert-delete": c.id, "aria-label": `刪除 ${c.title || "影像"}`, text: "刪除", onClick: (e) => { e.stopPropagation(); removeConcert(c.id); } })
      );
      const meta = [c.date, c.venue, c.city, categoryLabelMap.get(c.category) || c.category].filter(Boolean).join(" · ");
      const body = el("div", { class: "concert-card__body" },
        el("p", { class: "concert-card__meta", text: meta }),
        el("h3", { class: "concert-card__title", text: c.title || "" }),
        c.subtitle && el("p", { class: "concert-card__subtitle", text: c.subtitle }),
        c.description && el("p", { class: "concert-card__desc", text: c.description }),
        footer
      );
      return el("article", { class: "concert-card", "data-concert-id": c.id || "", "data-concert-category": c.category || "" }, media, body);
    }

    function renderGrid() {
      const visible = getVisibleConcerts(allConcerts, { category: state.category, query: state.query, sort: state.sort });
      state.visibleConcerts = visible;
      if (countEl) countEl.textContent = String(visible.length);
      if (emptyEl) emptyEl.hidden = visible.length > 0;
      if (!gridEl) return;
      const frag = document.createDocumentFragment();
      for (const c of visible) frag.appendChild(buildConcertCard(c));
      gridEl.replaceChildren(frag);
    }

    function clearPlayerStage() {
      if (activePlayerVideoUrl) { try { URL.revokeObjectURL(activePlayerVideoUrl); } catch {} activePlayerVideoUrl = null; }
      if (!stageEl) return;
      const vid = stageEl.querySelector("video");
      if (vid) { try { vid.pause(); vid.removeAttribute("src"); vid.load(); } catch {} }
      stageEl.replaceChildren();
    }

    function renderPlayerAtIndex(index) {
      if (!modalEl || state.visibleConcerts.length === 0) return;
      const len = state.visibleConcerts.length;
      state.activeIndex = ((index % len) + len) % len;
      const c = state.visibleConcerts[state.activeIndex];
      if (!c) return;
      clearPlayerStage();

      if (stageEl && c.source) {
        const { type, src, videoBlob, blobUrl } = c.source;
        if (type === "blob" || videoBlob || blobUrl || (type === "local" && isSafeRelativeAssetPath(src))) {
          const rawBlob = videoBlob || c.videoBlob;
          const videoSrc = (type === "blob" || rawBlob || blobUrl)
            ? (rawBlob ? (activePlayerVideoUrl = URL.createObjectURL(rawBlob)) : blobUrl)
            : src.trim();
          const thumb = getConcertThumbnail(c);
          const video = el("video", { class: "concert-player__video", controls: true, playsinline: "", preload: "metadata", src: videoSrc, ...(thumb ? { poster: thumb } : {}), text: "您的瀏覽器不支援 HTML5 影片播放。" });
          video.playsInline = true;
          stageEl.appendChild(video);
        } else if (type === "youtube") {
          const embedUrl = buildEmbedUrl(src);
          if (embedUrl) {
            const iframe = el("iframe", { class: "concert-player__iframe", src: embedUrl, title: c.title || "YouTube 演唱會影像", allow: "autoplay; encrypted-media; picture-in-picture", allowfullscreen: "" });
            iframe.allowFullscreen = true; iframe.referrerPolicy = "strict-origin-when-cross-origin";
            stageEl.appendChild(iframe);
          }
        }
      }

      if (modalTitleEl) modalTitleEl.textContent = c.title || "";
      if (modalMetaEl) modalMetaEl.textContent = [c.date, c.venue, c.city, c.duration].filter(Boolean).join(" · ");
      if (modalDescEl) modalDescEl.textContent = c.description || "";
      if (modalSetlistEl) {
        const frag = document.createDocumentFragment();
        for (const t of Array.isArray(c.setlist) ? c.setlist : []) frag.appendChild(el("li", { class: "concert-player__track", text: t }));
        modalSetlistEl.replaceChildren(frag);
      }
      let delBtn = byId("concert-player-delete-btn");
      if (!delBtn && modalEl) {
        delBtn = el("button", { type: "button", id: "concert-player-delete-btn", class: "btn-editorial-sm concert-player__delete-btn" });
        (modalEl.querySelector(".concert-player__topbar") || modalEl).appendChild(delBtn);
      }
      if (delBtn) {
        delBtn.hidden = c.canDelete !== true;
        delBtn.textContent = c.canDelete === true ? "刪除此影像" : "";
        delBtn.onclick = c.canDelete === true ? () => removeConcert(c.id) : null;
      }
      const disableNav = state.visibleConcerts.length <= 1;
      if (prevBtn) prevBtn.disabled = disableNav;
      if (nextBtn) nextBtn.disabled = disableNav;
    }

    function openPlayer(concertId, triggerEl) {
      const idx = state.visibleConcerts.findIndex((c) => c?.id === concertId);
      if (!modalEl || idx === -1) return;
      state.lastFocusedElement = triggerEl || document.activeElement;
      renderPlayerAtIndex(idx);
      modalEl.classList.add("is-open"); modalEl.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
      closeBtn?.focus?.();
    }

    function closePlayer() {
      if (!modalEl || !modalEl.classList.contains("is-open")) return;
      modalEl.classList.remove("is-open"); modalEl.setAttribute("aria-hidden", "true");
      document.body.style.overflow = ""; clearPlayerStage(); state.activeIndex = -1;
      const ret = state.lastFocusedElement; state.lastFocusedElement = null;
      if (ret && ret.isConnected) ret.focus?.();
    }

    const addConcert = (entry) => {
      if (!entry || typeof entry !== "object" || !entry.id) return;
      const idx = allConcerts.findIndex((c) => c?.id === entry.id);
      if (idx !== -1) allConcerts[idx] = entry;
      else allConcerts.unshift(entry);
      renderGrid();
    };

    async function removeConcert(id) {
      if (!id) return;
      const target = allConcerts.find((c) => c?.id === id);
      const up = globalThis.ATELIER_CONCERT_UPLOAD;
      if (target?.canDelete && up) {
        if (target.origin === "local-upload" || target.source?.type === "blob") await up.deleteLocalVideo?.(id);
        else if (target.origin === "cloud" || target.origin === "local-youtube") await up.deleteCloudConcert?.(id);
      }
      allConcerts = allConcerts.filter((c) => !c || c.id !== id);
      if (modalEl?.classList.contains("is-open") && state.visibleConcerts[state.activeIndex]?.id === id) closePlayer();
      renderGrid();
      const statusEl = byId("concert-upload-status");
      if (statusEl) { statusEl.textContent = "已成功刪除該筆演唱會影像紀錄。"; statusEl.className = "concert-upload-status is-success"; }
    }

    async function refreshConcerts() {
      const seed = Array.isArray(dataSource?.concerts) ? dataSource.concerts : [];
      const up = globalThis.ATELIER_CONCERT_UPLOAD || (typeof window !== "undefined" ? window.ATELIER_CONCERT_UPLOAD : null);
      const cloud = up?.fetchCloudConcerts ? await up.fetchCloudConcerts() : [];
      const local = up?.listLocalVideos ? await up.listLocalVideos() : [];
      if (up?.mergeConcertLists) allConcerts = up.mergeConcertLists(seed, cloud, local);
      renderGrid();
    }

    filtersEl?.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-concert-filter]");
      const next = btn?.getAttribute("data-concert-filter") || "all";
      if (!btn || next === state.category) return;
      state.category = next; syncFilterButtons(); renderGrid();
    });
    const onSearch = () => { state.query = searchInput.value || ""; renderGrid(); };
    searchInput?.addEventListener("input", onSearch); searchInput?.addEventListener("search", onSearch);
    sortSelect?.addEventListener("change", () => { state.sort = VALID_SORT_MODES.includes(sortSelect.value) ? sortSelect.value : "newest"; renderGrid(); });
    gridEl?.addEventListener("click", (e) => {
      const card = e.target.closest("article.concert-card[data-concert-id]");
      if (!card || e.target.closest("button[data-concert-delete]")) return;
      if (!e.target.closest("button.concert-card__play-btn") && !e.target.closest(".concert-card__media")) return;
      openPlayer(card.getAttribute("data-concert-id"), card.querySelector("button.concert-card__play-btn") || e.target);
    });
    modalEl?.addEventListener("click", (e) => { if (e.target.hasAttribute("data-concert-close") || e.target.closest("#concert-player-close")) closePlayer(); });
    prevBtn?.addEventListener("click", () => { if (modalEl?.classList.contains("is-open") && state.visibleConcerts.length) renderPlayerAtIndex(state.activeIndex - 1); });
    nextBtn?.addEventListener("click", () => { if (modalEl?.classList.contains("is-open") && state.visibleConcerts.length) renderPlayerAtIndex(state.activeIndex + 1); });
    document.addEventListener("keydown", (e) => {
      if (!modalEl?.classList.contains("is-open")) return;
      if (e.key === "Escape") { e.preventDefault(); return closePlayer(); }
      const tag = e.target?.tagName?.toUpperCase() || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft" && state.visibleConcerts.length) { e.preventDefault(); renderPlayerAtIndex(state.activeIndex - 1); }
      else if (e.key === "ArrowRight" && state.visibleConcerts.length) { e.preventDefault(); renderPlayerAtIndex(state.activeIndex + 1); }
    });
    document.addEventListener("atelier:concert-added", (e) => { if (e.detail) addConcert(e.detail); });

    renderFilterButtons(); renderGrid(); refreshConcerts();
    return { addConcert, removeConcert, refreshConcerts };
  }

  function bootConcertVault() {
    const ctrl = initConcertVault();
    if (ctrl) globalThis.CONCERT_VAULT_CONTROLLER = ctrl;
  }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootConcertVault);
    else bootConcertVault();
  }

  const exportedApi = {
    VALID_CATEGORIES, VALID_SORT_MODES, filterConcerts, searchConcerts, sortConcerts,
    parseYouTubeId, buildEmbedUrl, validateConcert, getVisibleConcerts, getConcertThumbnail, initConcertVault,
    addConcert: (entry) => globalThis.CONCERT_VAULT_CONTROLLER?.addConcert?.(entry),
    removeConcert: (id) => globalThis.CONCERT_VAULT_CONTROLLER?.removeConcert?.(id),
    refreshConcerts: () => globalThis.CONCERT_VAULT_CONTROLLER?.refreshConcerts?.()
  };
  if (typeof module !== "undefined" && module.exports) module.exports = exportedApi;
  else if (typeof globalThis !== "undefined") { globalThis.CONCERT_VAULT = globalThis.ATELIER_CONCERT_VAULT = exportedApi; Object.assign(globalThis, exportedApi); }
})();
