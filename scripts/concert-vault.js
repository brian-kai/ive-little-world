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
  const DURATION_REGEX = /^\d{1,2}:\d{2}(:\d{2})?$/;
  const ALLOWED_YT_HOSTS = new Set([
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtube-nocookie.com",
    "www.youtube-nocookie.com",
    "youtu.be",
    "www.youtu.be"
  ]);

  /* --------------------------------------------------------------------------
     Pure / Testable Logic Functions
     -------------------------------------------------------------------------- */

  function isSafeRelativeAssetPath(value) {
    if (typeof value !== "string") return false;
    const trimmed = value.trim();
    if (!trimmed) return false;
    if (trimmed.startsWith("/") || trimmed.startsWith("\\")) return false;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return false;
    if (/[\u0000-\u001f\u007f]/.test(trimmed)) return false;
    const normalized = trimmed.replace(/\\/g, "/");
    const segments = normalized.split("/");
    if (segments.some((seg) => seg === ".." || seg === ".")) return false;
    return true;
  }

  function isValidIsoDate(value) {
    if (typeof value !== "string" || !DATE_REGEX.test(value)) return false;
    const [yearStr, monthStr, dayStr] = value.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    const day = Number(dayStr);
    if (month < 1 || month > 12 || day < 1 || day > 31) return false;
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    );
  }

  function parseYouTubeId(urlOrId) {
    if (typeof urlOrId !== "string") return null;
    const trimmed = urlOrId.trim();
    if (!trimmed) return null;

    if (YT_ID_REGEX.test(trimmed)) {
      return trimmed;
    }

    let candidateUrl = trimmed;
    if (/^(www\.|m\.|music\.)?(youtube\.com|youtube-nocookie\.com|youtu\.be)\//i.test(candidateUrl)) {
      candidateUrl = "https://" + candidateUrl;
    }

    let parsed;
    try {
      parsed = new URL(candidateUrl);
    } catch {
      return null;
    }

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }

    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_YT_HOSTS.has(host)) {
      return null;
    }

    const pathSegments = parsed.pathname.split("/").filter(Boolean);

    if (host === "youtu.be" || host === "www.youtu.be") {
      const id = pathSegments[0] || "";
      return YT_ID_REGEX.test(id) ? id : null;
    }

    if (pathSegments[0] === "watch" || parsed.searchParams.has("v")) {
      const v = parsed.searchParams.get("v") || "";
      return YT_ID_REGEX.test(v) ? v : null;
    }

    if (
      pathSegments.length >= 2 &&
      (pathSegments[0] === "embed" ||
        pathSegments[0] === "shorts" ||
        pathSegments[0] === "live" ||
        pathSegments[0] === "v")
    ) {
      const id = pathSegments[1] || "";
      return YT_ID_REGEX.test(id) ? id : null;
    }

    return null;
  }

  function buildEmbedUrl(id) {
    const parsedId = parseYouTubeId(id);
    if (!parsedId) return null;
    return `https://www.youtube-nocookie.com/embed/${parsedId}?rel=0`;
  }

  function filterConcerts(list, categoryId = "all") {
    const items = Array.isArray(list) ? list : [];
    const activeCategory =
      typeof categoryId === "string" && categoryId.trim() ? categoryId.trim() : "all";

    return items.filter((item) => {
      if (!item || typeof item !== "object") return false;
      if (activeCategory === "all") return true;
      return item.category === activeCategory;
    });
  }

  function searchConcerts(list, query = "") {
    const items = Array.isArray(list) ? list : [];
    const normalized = typeof query === "string" ? query.trim().toLowerCase() : "";
    const validItems = items.filter((item) => item && typeof item === "object");

    if (!normalized) {
      return validItems;
    }

    return validItems.filter((item) => {
      const fields = [item.title, item.venue, item.city];
      if (Array.isArray(item.tags)) {
        for (const tag of item.tags) {
          fields.push(tag);
        }
      }
      if (Array.isArray(item.setlist)) {
        for (const track of item.setlist) {
          fields.push(track);
        }
      }
      return fields.some(
        (field) => typeof field === "string" && field.toLowerCase().includes(normalized)
      );
    });
  }

  function sortConcerts(list, sortBy = "newest") {
    const items = Array.isArray(list) ? list.filter((item) => item && typeof item === "object") : [];
    const mode = VALID_SORT_MODES.includes(sortBy) ? sortBy : "newest";

    return items.slice().sort((a, b) => {
      if (mode === "title") {
        const titleA = typeof a.title === "string" ? a.title : "";
        const titleB = typeof b.title === "string" ? b.title : "";
        return titleA.localeCompare(titleB, "zh-Hant-TW", {
          numeric: true,
          sensitivity: "base"
        });
      }

      const dateA = typeof a.date === "string" ? a.date : "";
      const dateB = typeof b.date === "string" ? b.date : "";
      if (dateA === dateB) {
        return 0;
      }
      if (mode === "oldest") {
        return dateA < dateB ? -1 : 1;
      }
      return dateA > dateB ? -1 : 1;
    });
  }

  function getVisibleConcerts(list, options = {}) {
    const opts = options && typeof options === "object" ? options : {};
    const filtered = filterConcerts(list, opts.category || "all");
    const searched = searchConcerts(filtered, opts.query || "");
    return sortConcerts(searched, opts.sort || "newest");
  }

  function validateConcert(obj) {
    const errors = [];

    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
      errors.push("concert entry must be an object");
      return { valid: false, errors };
    }

    if (typeof obj.id !== "string" || !obj.id.trim()) {
      errors.push("id must be a non-empty string");
    }

    if (typeof obj.title !== "string" || !obj.title.trim()) {
      errors.push("title must be a non-empty string");
    }

    if (obj.subtitle !== undefined && typeof obj.subtitle !== "string") {
      errors.push("subtitle must be a string when provided");
    }

    if (!isValidIsoDate(obj.date)) {
      errors.push("date must be a valid YYYY-MM-DD calendar date");
    }

    if (typeof obj.venue !== "string" || !obj.venue.trim()) {
      errors.push("venue must be a non-empty string");
    }

    if (typeof obj.city !== "string" || !obj.city.trim()) {
      errors.push("city must be a non-empty string");
    }

    if (typeof obj.category !== "string" || !VALID_CATEGORIES.includes(obj.category)) {
      errors.push(`category must be one of: ${VALID_CATEGORIES.join(", ")}`);
    }

    if (!obj.source || typeof obj.source !== "object" || Array.isArray(obj.source)) {
      errors.push("source must be an object with type and src");
    } else {
      const { type, src, poster, posterUrl, videoBlob, blobUrl, localId } = obj.source;
      if (type !== "local" && type !== "youtube" && type !== "blob") {
        errors.push('source.type must be "local", "youtube", or "blob"');
      } else if (type === "youtube") {
        if (typeof src !== "string" || !src.trim() || !parseYouTubeId(src)) {
          errors.push("source.src must be a valid YouTube URL or 11-character video id");
        }
      } else if (type === "local") {
        if (typeof src !== "string" || !src.trim() || !isSafeRelativeAssetPath(src)) {
          errors.push("source.src for local videos must be a safe relative path");
        }
      } else if (type === "blob") {
        // blob uploads accept videoBlob, blobUrl, localId, or src
      }

      if (poster !== undefined && poster !== null && poster !== "") {
        if (!isSafeRelativeAssetPath(poster) && !String(poster).startsWith("blob:") && !String(poster).startsWith("data:")) {
          errors.push("source.poster must be a safe relative path or blob/data url when provided");
        }
      }
      if (posterUrl !== undefined && posterUrl !== null && posterUrl !== "") {
        if (!isSafeRelativeAssetPath(posterUrl) && !String(posterUrl).startsWith("blob:") && !String(posterUrl).startsWith("data:")) {
          errors.push("source.posterUrl must be a safe relative path or blob/data url when provided");
        }
      }
    }

    if (typeof obj.duration !== "string" || !DURATION_REGEX.test(obj.duration.trim())) {
      errors.push('duration must match "MM:SS" or "H:MM:SS"');
    }

    if (typeof obj.description !== "string" || !obj.description.trim()) {
      errors.push("description must be a non-empty string");
    }

    if (
      !Array.isArray(obj.setlist) ||
      obj.setlist.length === 0 ||
      obj.setlist.some((track) => typeof track !== "string" || !track.trim())
    ) {
      errors.push("setlist must be a non-empty array of strings");
    }

    if (
      !Array.isArray(obj.tags) ||
      obj.tags.some((tag) => typeof tag !== "string" || !tag.trim())
    ) {
      errors.push("tags must be an array of non-empty strings");
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  function getConcertThumbnail(concert) {
    if (!concert || !concert.source || typeof concert.source !== "object") return "";
    const { type, src, poster, posterUrl } = concert.source;
    if (posterUrl && (typeof posterUrl === "string" || String(posterUrl).startsWith("blob:") || String(posterUrl).startsWith("data:"))) {
      return String(posterUrl).trim();
    }
    if (poster && (isSafeRelativeAssetPath(poster) || String(poster).startsWith("blob:") || String(poster).startsWith("data:"))) {
      return String(poster).trim();
    }
    if (type === "youtube") {
      const ytId = parseYouTubeId(src);
      if (ytId) {
        return `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
      }
    }
    if (concert.origin === "local-upload" || type === "blob") {
      return "assets/videos/poster-showcase-rehearsal.jpg";
    }
    return "";
  }

  /* --------------------------------------------------------------------------
     DOM Controller (Browser Only — zero innerHTML)
     -------------------------------------------------------------------------- */

  function initConcertVault() {
    if (typeof document === "undefined") return;

    // Ensure upload script is loaded if available
    if (!globalThis.ATELIER_CONCERT_UPLOAD) {
      try {
        const s = document.createElement("script");
        s.src = "/scripts/concert-upload.js";
        document.head.appendChild(s);
      } catch {}
    }

    const rootSection = document.getElementById("concert-vault");
    if (!rootSection) return;

    const dataSource =
      typeof window !== "undefined" && window.CONCERT_DATA
        ? window.CONCERT_DATA
        : typeof CONCERT_DATA !== "undefined"
          ? CONCERT_DATA
          : null;

    let allConcerts =
      dataSource && Array.isArray(dataSource.concerts) ? dataSource.concerts.slice() : [];
    const categories =
      dataSource && Array.isArray(dataSource.categories)
        ? dataSource.categories
        : [
            { id: "full-show", label: "FULL SHOW · 完整場次" },
            { id: "fancam", label: "FANCAM · 直拍" },
            { id: "festival", label: "FESTIVAL · 音樂節" },
            { id: "vlog", label: "VLOG · 追星紀錄" }
          ];

    const categoryLabelMap = new Map(categories.map((cat) => [cat.id, cat.label]));

    const filtersEl = document.getElementById("concert-filters");
    const searchInput = document.getElementById("concert-search");
    const sortSelect = document.getElementById("concert-sort");
    const gridEl = document.getElementById("concert-grid");
    const countEl = document.getElementById("concert-count");
    const emptyEl = document.getElementById("concert-empty");

    const modalEl = document.getElementById("concert-player-modal");
    const stageEl = document.getElementById("concert-player-stage");
    const modalTitleEl = document.getElementById("concert-player-title");
    const modalMetaEl = document.getElementById("concert-player-meta");
    const modalDescEl = document.getElementById("concert-player-description");
    const modalSetlistEl = document.getElementById("concert-player-setlist");
    const closeBtn = document.getElementById("concert-player-close");
    const prevBtn = document.getElementById("concert-player-prev");
    const nextBtn = document.getElementById("concert-player-next");

    const state = {
      category: "all",
      query: "",
      sort: sortSelect && VALID_SORT_MODES.includes(sortSelect.value) ? sortSelect.value : "newest",
      visibleConcerts: [],
      activeIndex: -1,
      lastFocusedElement: null
    };

    let activePlayerVideoObjectUrl = null;
    const activePosterObjectUrls = new Set();

    function populateIntroSlots() {
      if (!dataSource || !dataSource.intro) return;
      const eyebrowEl = rootSection.querySelector("[data-concert-intro-eyebrow]");
      const titleEl = rootSection.querySelector("[data-concert-intro-title]");
      const ledeEl = rootSection.querySelector("[data-concert-intro-lede]");
      if (eyebrowEl && dataSource.intro.eyebrow) eyebrowEl.textContent = dataSource.intro.eyebrow;
      if (titleEl && dataSource.intro.title) titleEl.textContent = dataSource.intro.title;
      if (ledeEl && dataSource.intro.lede) ledeEl.textContent = dataSource.intro.lede;
    }

    function renderFilterButtons() {
      if (!filtersEl) return;
      const filterDefs = [{ id: "all", label: "ALL · 全部影像" }, ...categories];
      const fragment = document.createDocumentFragment();

      for (const def of filterDefs) {
        if (!def || typeof def.id !== "string") continue;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "concert-filter-btn";
        btn.setAttribute("data-concert-filter", def.id);
        const isActive = state.category === def.id;
        if (isActive) {
          btn.classList.add("is-active");
        }
        btn.setAttribute("aria-pressed", isActive ? "true" : "false");
        btn.textContent = def.label || def.id;
        fragment.appendChild(btn);
      }

      filtersEl.replaceChildren(fragment);
    }

    function syncFilterButtons() {
      if (!filtersEl) return;
      const buttons = filtersEl.querySelectorAll("button[data-concert-filter]");
      buttons.forEach((btn) => {
        const catId = btn.getAttribute("data-concert-filter");
        const isActive = catId === state.category;
        btn.classList.toggle("is-active", isActive);
        btn.setAttribute("aria-pressed", isActive ? "true" : "false");
      });
    }

    function buildConcertCard(concert) {
      const article = document.createElement("article");
      article.className = "concert-card";
      article.setAttribute("data-concert-id", concert.id || "");
      article.setAttribute("data-concert-category", concert.category || "");

      const media = document.createElement("div");
      media.className = "concert-card__media";

      const thumbUrl = getConcertThumbnail(concert);
      if (thumbUrl) {
        const img = document.createElement("img");
        img.className = "concert-card__thumb";
        img.src = thumbUrl;
        img.alt = concert.title ? `${concert.title} 影像縮圖` : "演唱會影像縮圖";
        img.loading = "lazy";
        img.decoding = "async";
        media.appendChild(img);
      }

      const sourceBadge = document.createElement("span");
      sourceBadge.className = "concert-card__badge";
      if (concert.origin === "local-upload" || concert.source?.type === "blob") {
        sourceBadge.classList.add("concert-card__badge--local");
        sourceBadge.textContent = "本機上傳";
      } else if (concert.origin === "cloud") {
        sourceBadge.classList.add("concert-card__badge--cloud");
        sourceBadge.textContent = "雲端收錄";
      } else if (concert.origin === "local-youtube") {
        sourceBadge.classList.add("concert-card__badge--local");
        sourceBadge.textContent = "本機連結";
      } else {
        sourceBadge.textContent =
          concert.source && concert.source.type === "youtube" ? "YOUTUBE" : "LOCAL";
      }
      media.appendChild(sourceBadge);

      if (concert.duration) {
        const durationBadge = document.createElement("span");
        durationBadge.className = "concert-card__duration";
        durationBadge.textContent = concert.duration;
        media.appendChild(durationBadge);
      }

      article.appendChild(media);

      const body = document.createElement("div");
      body.className = "concert-card__body";

      const meta = document.createElement("p");
      meta.className = "concert-card__meta";
      const catLabel = categoryLabelMap.get(concert.category) || concert.category || "";
      const metaParts = [concert.date, concert.venue, concert.city, catLabel].filter(Boolean);
      meta.textContent = metaParts.join(" · ");
      body.appendChild(meta);

      const title = document.createElement("h3");
      title.className = "concert-card__title";
      title.textContent = concert.title || "";
      body.appendChild(title);

      if (concert.subtitle) {
        const subtitle = document.createElement("p");
        subtitle.className = "concert-card__subtitle";
        subtitle.textContent = concert.subtitle;
        body.appendChild(subtitle);
      }

      if (concert.description) {
        const desc = document.createElement("p");
        desc.className = "concert-card__desc";
        desc.textContent = concert.description;
        body.appendChild(desc);
      }

      const footer = document.createElement("div");
      footer.className = "concert-card__footer";

      if (Array.isArray(concert.tags) && concert.tags.length > 0) {
        const tagList = document.createElement("ul");
        tagList.className = "concert-card__tags";
        for (const tag of concert.tags.slice(0, 4)) {
          const li = document.createElement("li");
          li.className = "concert-card__tag";
          li.textContent = `#${tag}`;
          tagList.appendChild(li);
        }
        footer.appendChild(tagList);
      }

      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "concert-card__play-btn";
      playBtn.setAttribute("aria-label", `播放 ${concert.title || "影像"}`);
      playBtn.textContent = "播放影像 · Play";
      footer.appendChild(playBtn);

      if (concert.canDelete === true) {
        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = "concert-card__delete-btn";
        deleteBtn.setAttribute("data-concert-delete", concert.id);
        deleteBtn.setAttribute("aria-label", `刪除 ${concert.title || "影像"}`);
        deleteBtn.textContent = "刪除";
        deleteBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          removeConcert(concert.id);
        });
        footer.appendChild(deleteBtn);
      }

      body.appendChild(footer);
      article.appendChild(body);

      return article;
    }

    function renderGrid() {
      const visible = getVisibleConcerts(allConcerts, {
        category: state.category,
        query: state.query,
        sort: state.sort
      });
      state.visibleConcerts = visible;

      if (countEl) {
        countEl.textContent = String(visible.length);
      }

      if (emptyEl) {
        emptyEl.hidden = visible.length > 0;
      }

      if (!gridEl) return;
      const fragment = document.createDocumentFragment();
      for (const concert of visible) {
        fragment.appendChild(buildConcertCard(concert));
      }
      gridEl.replaceChildren(fragment);
    }

    function clearPlayerStage() {
      if (activePlayerVideoObjectUrl) {
        try {
          URL.revokeObjectURL(activePlayerVideoObjectUrl);
        } catch {}
        activePlayerVideoObjectUrl = null;
      }
      if (!stageEl) return;
      const existingVideo = stageEl.querySelector("video");
      if (existingVideo) {
        try {
          existingVideo.pause();
          existingVideo.removeAttribute("src");
          existingVideo.load();
        } catch {}
      }
      stageEl.replaceChildren();
    }

    function renderPlayerAtIndex(index) {
      if (!modalEl || state.visibleConcerts.length === 0) return;
      const len = state.visibleConcerts.length;
      const normalizedIndex = ((index % len) + len) % len;
      state.activeIndex = normalizedIndex;
      const concert = state.visibleConcerts[normalizedIndex];
      if (!concert) return;

      clearPlayerStage();

      if (stageEl && concert.source) {
        const { type, src, poster, posterUrl, videoBlob, blobUrl } = concert.source;
        if (type === "blob" || videoBlob || blobUrl) {
          const video = document.createElement("video");
          video.className = "concert-player__video";
          video.controls = true;
          video.playsInline = true;
          video.setAttribute("playsinline", "");
          video.preload = "metadata";

          if (blobUrl) {
            video.src = blobUrl;
          } else if (videoBlob) {
            activePlayerVideoObjectUrl = URL.createObjectURL(videoBlob);
            video.src = activePlayerVideoObjectUrl;
          } else if (concert.videoBlob) {
            activePlayerVideoObjectUrl = URL.createObjectURL(concert.videoBlob);
            video.src = activePlayerVideoObjectUrl;
          }

          const thumb = getConcertThumbnail(concert);
          if (thumb) {
            video.poster = thumb;
          }
          video.textContent = "您的瀏覽器不支援 HTML5 影片播放。";
          stageEl.appendChild(video);
        } else if (type === "local" && isSafeRelativeAssetPath(src)) {
          const video = document.createElement("video");
          video.className = "concert-player__video";
          video.controls = true;
          video.playsInline = true;
          video.setAttribute("playsinline", "");
          video.preload = "metadata";
          video.src = src.trim();
          const thumb = getConcertThumbnail(concert);
          if (thumb) {
            video.poster = thumb;
          }
          video.textContent = "您的瀏覽器不支援 HTML5 影片播放。";
          stageEl.appendChild(video);
        } else if (type === "youtube") {
          const embedUrl = buildEmbedUrl(src);
          if (embedUrl) {
            const iframe = document.createElement("iframe");
            iframe.className = "concert-player__iframe";
            iframe.src = embedUrl;
            iframe.title = concert.title || "YouTube 演唱會影像";
            iframe.allow = "autoplay; encrypted-media; picture-in-picture";
            iframe.allowFullscreen = true;
            iframe.setAttribute("allowfullscreen", "");
            iframe.referrerPolicy = "strict-origin-when-cross-origin";
            stageEl.appendChild(iframe);
          }
        }
      }

      if (modalTitleEl) {
        modalTitleEl.textContent = concert.title || "";
      }

      if (modalMetaEl) {
        const metaParts = [
          concert.date,
          concert.venue,
          concert.city,
          concert.duration
        ].filter(Boolean);
        modalMetaEl.textContent = metaParts.join(" · ");
      }

      if (modalDescEl) {
        modalDescEl.textContent = concert.description || "";
      }

      if (modalSetlistEl) {
        const setlistFrag = document.createDocumentFragment();
        const tracks = Array.isArray(concert.setlist) ? concert.setlist : [];
        for (const track of tracks) {
          const li = document.createElement("li");
          li.className = "concert-player__track";
          li.textContent = track;
          setlistFrag.appendChild(li);
        }
        modalSetlistEl.replaceChildren(setlistFrag);
      }

      // Manage player delete button in modal if present
      let modalDelBtn = document.getElementById("concert-player-delete-btn");
      if (!modalDelBtn && modalEl) {
        const topbar = modalEl.querySelector(".concert-player__topbar") || modalEl;
        modalDelBtn = document.createElement("button");
        modalDelBtn.type = "button";
        modalDelBtn.id = "concert-player-delete-btn";
        modalDelBtn.className = "btn-editorial-sm concert-player__delete-btn";
        topbar.appendChild(modalDelBtn);
      }
      if (modalDelBtn) {
        if (concert.canDelete === true) {
          modalDelBtn.hidden = false;
          modalDelBtn.textContent = "刪除此影像";
          modalDelBtn.onclick = () => removeConcert(concert.id);
        } else {
          modalDelBtn.hidden = true;
          modalDelBtn.onclick = null;
        }
      }

      const disableNav = state.visibleConcerts.length <= 1;
      if (prevBtn) prevBtn.disabled = disableNav;
      if (nextBtn) nextBtn.disabled = disableNav;
    }

    function openPlayer(concertId, triggerEl) {
      if (!modalEl) return;
      const idx = state.visibleConcerts.findIndex((c) => c && c.id === concertId);
      if (idx === -1) return;

      state.lastFocusedElement = triggerEl || document.activeElement;
      renderPlayerAtIndex(idx);

      modalEl.classList.add("is-open");
      modalEl.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";

      if (closeBtn && typeof closeBtn.focus === "function") {
        closeBtn.focus();
      }
    }

    function closePlayer() {
      if (!modalEl || !modalEl.classList.contains("is-open")) return;

      modalEl.classList.remove("is-open");
      modalEl.setAttribute("aria-hidden", "true");
      document.body.style.overflow = "";
      clearPlayerStage();
      state.activeIndex = -1;

      const returnTarget = state.lastFocusedElement;
      state.lastFocusedElement = null;
      if (
        returnTarget &&
        typeof returnTarget.focus === "function" &&
        returnTarget.isConnected
      ) {
        returnTarget.focus();
      }
    }

    function stepPlayer(delta) {
      if (!modalEl || !modalEl.classList.contains("is-open")) return;
      if (state.visibleConcerts.length === 0) return;
      renderPlayerAtIndex(state.activeIndex + delta);
    }

    function addConcert(entry) {
      if (!entry || typeof entry !== "object" || !entry.id) return;
      const idx = allConcerts.findIndex((c) => c && c.id === entry.id);
      if (idx !== -1) {
        allConcerts[idx] = entry;
      } else {
        allConcerts.unshift(entry);
      }
      renderGrid();
    }

    async function removeConcert(id) {
      if (!id) return;
      const concertToRemove = allConcerts.find((c) => c && c.id === id);
      if (concertToRemove && concertToRemove.canDelete) {
        if (concertToRemove.origin === "local-upload" || concertToRemove.source?.type === "blob") {
          if (globalThis.ATELIER_CONCERT_UPLOAD && typeof globalThis.ATELIER_CONCERT_UPLOAD.deleteLocalVideo === "function") {
            await globalThis.ATELIER_CONCERT_UPLOAD.deleteLocalVideo(id);
          }
        } else if (concertToRemove.origin === "cloud" || concertToRemove.origin === "local-youtube") {
          if (globalThis.ATELIER_CONCERT_UPLOAD && typeof globalThis.ATELIER_CONCERT_UPLOAD.deleteCloudConcert === "function") {
            await globalThis.ATELIER_CONCERT_UPLOAD.deleteCloudConcert(id);
          }
        }
      }

      allConcerts = allConcerts.filter((c) => !c || c.id !== id);
      if (modalEl && modalEl.classList.contains("is-open")) {
        const activeConcert = state.visibleConcerts[state.activeIndex];
        if (activeConcert && activeConcert.id === id) {
          closePlayer();
        }
      }
      renderGrid();

      const statusEl = document.getElementById("concert-upload-status");
      if (statusEl) {
        statusEl.textContent = "已成功刪除該筆演唱會影像紀錄。";
        statusEl.className = "concert-upload-status is-success";
      }
    }

    async function refreshConcerts() {
      const seed = dataSource && Array.isArray(dataSource.concerts) ? dataSource.concerts : [];
      let cloud = [];
      let local = [];
      if (globalThis.ATELIER_CONCERT_UPLOAD) {
        if (typeof globalThis.ATELIER_CONCERT_UPLOAD.fetchCloudConcerts === "function") {
          cloud = await globalThis.ATELIER_CONCERT_UPLOAD.fetchCloudConcerts();
        }
        if (typeof globalThis.ATELIER_CONCERT_UPLOAD.listLocalVideos === "function") {
          local = await globalThis.ATELIER_CONCERT_UPLOAD.listLocalVideos();
        }
      }
      if (typeof window !== "undefined" && window.ATELIER_CONCERT_UPLOAD) {
        if (typeof window.ATELIER_CONCERT_UPLOAD.mergeConcertLists === "function") {
          allConcerts = window.ATELIER_CONCERT_UPLOAD.mergeConcertLists(seed, cloud, local);
        }
      }
      renderGrid();
    }

    // Async load IndexedDB + Cloud on init
    refreshConcerts();

    function bindEvents() {
      if (filtersEl) {
        filtersEl.addEventListener("click", (event) => {
          const btn = event.target.closest("button[data-concert-filter]");
          if (!btn) return;
          const nextCategory = btn.getAttribute("data-concert-filter") || "all";
          if (nextCategory === state.category) return;
          state.category = nextCategory;
          syncFilterButtons();
          renderGrid();
        });
      }

      if (searchInput) {
        const handleSearch = () => {
          state.query = searchInput.value || "";
          renderGrid();
        };
        searchInput.addEventListener("input", handleSearch);
        searchInput.addEventListener("search", handleSearch);
      }

      if (sortSelect) {
        sortSelect.addEventListener("change", () => {
          state.sort = VALID_SORT_MODES.includes(sortSelect.value)
            ? sortSelect.value
            : "newest";
          renderGrid();
        });
      }

      if (gridEl) {
        gridEl.addEventListener("click", (event) => {
          const card = event.target.closest("article.concert-card[data-concert-id]");
          if (!card) return;
          if (event.target.closest("button[data-concert-delete]")) return; // handled separately
          const playBtn = card.querySelector("button.concert-card__play-btn");
          const clickedMedia = Boolean(event.target.closest(".concert-card__media"));
          const clickedPlay = Boolean(event.target.closest("button.concert-card__play-btn"));
          if (!clickedPlay && !clickedMedia) return;

          const concertId = card.getAttribute("data-concert-id");
          openPlayer(concertId, playBtn || event.target);
        });
      }

      if (modalEl) {
        modalEl.addEventListener("click", (event) => {
          if (
            event.target.hasAttribute("data-concert-close") ||
            event.target.closest("#concert-player-close")
          ) {
            closePlayer();
          }
        });
      }

      if (prevBtn) {
        prevBtn.addEventListener("click", () => stepPlayer(-1));
      }

      if (nextBtn) {
        nextBtn.addEventListener("click", () => stepPlayer(1));
      }

      document.addEventListener("keydown", (event) => {
        if (!modalEl || !modalEl.classList.contains("is-open")) return;
        if (event.key === "Escape") {
          event.preventDefault();
          closePlayer();
          return;
        }
        const tagName = event.target && event.target.tagName ? event.target.tagName.toUpperCase() : "";
        if (tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT") {
          return;
        }
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          stepPlayer(-1);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          stepPlayer(1);
        }
      });

      document.addEventListener("atelier:concert-added", (e) => {
        if (e.detail) {
          addConcert(e.detail);
        }
      });
    }

    populateIntroSlots();
    renderFilterButtons();
    renderGrid();
    bindEvents();

    return {
      addConcert,
      removeConcert,
      refreshConcerts
    };
  }

  /* --------------------------------------------------------------------------
     Auto-Boot (Browser Only) & Exports
     -------------------------------------------------------------------------- */

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initConcertVault);
    } else {
      initConcertVault();
    }
  }

  const exportedApi = {
    VALID_CATEGORIES,
    VALID_SORT_MODES,
    filterConcerts,
    searchConcerts,
    sortConcerts,
    parseYouTubeId,
    buildEmbedUrl,
    validateConcert,
    getVisibleConcerts,
    getConcertThumbnail,
    initConcertVault,
    addConcert: (entry) => {
      if (globalThis.CONCERT_VAULT_CONTROLLER && typeof globalThis.CONCERT_VAULT_CONTROLLER.addConcert === "function") {
        globalThis.CONCERT_VAULT_CONTROLLER.addConcert(entry);
      }
    },
    removeConcert: (id) => {
      if (globalThis.CONCERT_VAULT_CONTROLLER && typeof globalThis.CONCERT_VAULT_CONTROLLER.removeConcert === "function") {
        globalThis.CONCERT_VAULT_CONTROLLER.removeConcert(id);
      }
    },
    refreshConcerts: () => {
      if (globalThis.CONCERT_VAULT_CONTROLLER && typeof globalThis.CONCERT_VAULT_CONTROLLER.refreshConcerts === "function") {
        globalThis.CONCERT_VAULT_CONTROLLER.refreshConcerts();
      }
    }
  };

  // Keep a reference to controller if initialized
  if (typeof document !== "undefined") {
    document.addEventListener("DOMContentLoaded", () => {
      const ctrl = initConcertVault();
      if (ctrl) globalThis.CONCERT_VAULT_CONTROLLER = ctrl;
    });
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = exportedApi;
  } else if (typeof globalThis !== "undefined") {
    globalThis.CONCERT_VAULT = exportedApi;
    globalThis.ATELIER_CONCERT_VAULT = exportedApi;
    Object.assign(globalThis, exportedApi);
  }
})();
