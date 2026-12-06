/* ==========================================================================
   ATELIER IVE — Concert Vault Upload Engine · 演唱會上傳與雲端同步引擎
   ========================================================================== */

(function () {
  "use strict";

  const DEVICE_TOKEN_KEY = "atelier_ive_device_token_v1";
  const DB_NAME = "atelier_ive_concert_vault";
  const STORE_NAME = "videos";
  const DB_VERSION = 1;

  const TOKEN_REGEX = /^[A-Za-z0-9_-]{16,128}$/;
  const TOKEN_ALPHABET =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";

  /* --------------------------------------------------------------------------
     Pure / Testable Helpers
     -------------------------------------------------------------------------- */

  function formatDurationSeconds(seconds) {
    const num = Number(seconds);
    if (!Number.isFinite(num) || num <= 0) return "";
    const totalSecs = Math.round(num);
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    const pad = (n) => String(n).padStart(2, "0");
    if (hrs > 0) {
      return `${hrs}:${pad(mins)}:${pad(secs)}`;
    }
    return `${pad(mins)}:${pad(secs)}`;
  }

  function parseSetlistText(text) {
    if (typeof text !== "string" || !text.trim()) return [];
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    const result = [];
    for (let line of lines) {
      const trimmed = line.trim();
      if (trimmed) {
        result.push(trimmed.slice(0, 100));
        if (result.length >= 40) break;
      }
    }
    return result;
  }

  function parseTagsText(text) {
    if (typeof text !== "string" || !text.trim()) return [];
    const normalized = text.replace(/，/g, ",");
    const parts = normalized.split(",");
    const seen = new Set();
    const result = [];
    for (let p of parts) {
      const trimmed = p.trim();
      if (trimmed) {
        const tag = trimmed.slice(0, 30);
        const lower = tag.toLowerCase();
        if (!seen.has(lower)) {
          seen.add(lower);
          result.push(tag);
          if (result.length >= 12) break;
        }
      }
    }
    return result;
  }

  function validateLocalVideoFile(file) {
    if (!file || typeof file !== "object") {
      return { valid: false, error: "請選擇有效的影片檔案" };
    }
    const maxSize = 500 * 1024 * 1024;
    if (typeof file.size === "number" && (file.size <= 0 || file.size > maxSize)) {
      return { valid: false, error: "影片大小必須大於 0 且小於 500MB" };
    }
    const name = typeof file.name === "string" ? file.name.toLowerCase() : "";
    const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
    const mime = typeof file.type === "string" ? file.type.toLowerCase() : "";

    const allowedMimes = new Set([
      "video/mp4",
      "video/webm",
      "video/quicktime",
      "video/x-m4v",
      "application/octet-stream"
    ]);
    const allowedExts = new Set([".mp4", ".webm", ".mov", ".m4v"]);

    const isValidType = allowedMimes.has(mime) || allowedExts.has(ext);
    if (!isValidType) {
      return { valid: false, error: "不支援的影片格式，僅接受 MP4、WebM、MOV" };
    }
    return { valid: true };
  }

  function validatePosterFile(file) {
    if (!file || typeof file !== "object") {
      return { valid: false, error: "請選擇有效的圖片檔案" };
    }
    const maxSize = 10 * 1024 * 1024;
    if (typeof file.size === "number" && (file.size <= 0 || file.size > maxSize)) {
      return { valid: false, error: "封面圖片大小必須小於 10MB" };
    }
    const name = typeof file.name === "string" ? file.name.toLowerCase() : "";
    const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
    const mime = typeof file.type === "string" ? file.type.toLowerCase() : "";

    const allowedMimes = new Set(["image/jpeg", "image/png", "image/webp"]);
    const allowedExts = new Set([".jpg", ".jpeg", ".png", ".webp"]);

    const isValidType = allowedMimes.has(mime) || allowedExts.has(ext);
    if (!isValidType) {
      return { valid: false, error: "不支援的圖片格式，僅接受 JPEG、PNG、WebP" };
    }
    return { valid: true };
  }

  function mergeConcertLists(seedConcerts, cloudConcerts, localConcerts) {
    const map = new Map();
    const addList = (list) => {
      if (!Array.isArray(list)) return;
      for (const item of list) {
        if (item && typeof item === "object" && typeof item.id === "string" && item.id.trim()) {
          map.set(item.id, item);
        }
      }
    };
    addList(localConcerts);
    addList(cloudConcerts);
    addList(seedConcerts);
    return Array.from(map.values());
  }

  /* --------------------------------------------------------------------------
     Device Token
     -------------------------------------------------------------------------- */

  function getOrCreateDeviceToken() {
    try {
      if (typeof localStorage !== "undefined") {
        const existing = localStorage.getItem(DEVICE_TOKEN_KEY);
        if (typeof existing === "string" && TOKEN_REGEX.test(existing)) {
          return existing;
        }
      }
    } catch {}

    let token = "";
    try {
      const gCrypto = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
      if (gCrypto && typeof gCrypto.randomUUID === "function") {
        token = gCrypto.randomUUID();
      } else if (gCrypto && typeof gCrypto.getRandomValues === "function") {
        const bytes = new Uint8Array(32);
        gCrypto.getRandomValues(bytes);
        for (let i = 0; i < bytes.length; i++) {
          token += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
        }
      }
    } catch {}

    if (!token || !TOKEN_REGEX.test(token)) {
      token = "atelier_";
      for (let i = 0; i < 24; i++) {
        token += TOKEN_ALPHABET[Math.floor(Math.random() * TOKEN_ALPHABET.length)];
      }
    }

    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(DEVICE_TOKEN_KEY, token);
      }
    } catch {}

    return token;
  }

  /* --------------------------------------------------------------------------
     IndexedDB Storage for Local Videos
     -------------------------------------------------------------------------- */

  function openIndexedDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        return reject(new Error("IndexedDB not supported"));
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
    });
  }

  async function saveLocalVideo(record) {
    try {
      const db = await openIndexedDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(record);
        req.onsuccess = () => resolve(record);
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.error("Failed to save local video to IndexedDB:", err);
      throw err;
    }
  }

  async function listLocalVideos() {
    try {
      const db = await openIndexedDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.error("Failed to list local videos from IndexedDB:", err);
      return [];
    }
  }

  async function getLocalVideo(id) {
    try {
      const db = await openIndexedDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.error("Failed to get local video:", err);
      return null;
    }
  }

  async function deleteLocalVideo(id) {
    try {
      const db = await openIndexedDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(id);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.error("Failed to delete local video:", err);
      return false;
    }
  }

  /* --------------------------------------------------------------------------
     Cloud API Client
     -------------------------------------------------------------------------- */

  function buildHeaders() {
    const token = getOrCreateDeviceToken();
    return {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Atelier-Client": "atelier-ive-web",
      "X-Atelier-Device-Token": token
    };
  }

  async function fetchCloudConcerts() {
    try {
      const res = await fetch("/api/concerts", {
        method: "GET",
        headers: buildHeaders()
      });
      if (!res.ok) return [];
      const json = await res.json();
      return Array.isArray(json.concerts) ? json.concerts : Array.isArray(json) ? json : [];
    } catch {
      return [];
    }
  }

  async function publishCloudConcert(payload) {
    const res = await fetch("/api/concerts", {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify(payload)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = json.error && json.error.message ? json.error.message : "發布雲端演唱會失敗";
      throw new Error(msg);
    }
    return json.concert || json;
  }

  async function deleteCloudConcert(id) {
    try {
      const res = await fetch(`/api/concerts/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: buildHeaders()
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  /* --------------------------------------------------------------------------
     Video Metadata & Poster Extractor
     -------------------------------------------------------------------------- */

  function extractVideoMetadata(file) {
    return new Promise((resolve) => {
      if (typeof document === "undefined" || typeof URL === "undefined") {
        return resolve({ duration: "", posterBlob: null });
      }
      const objectUrl = URL.createObjectURL(file);
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "metadata";
      video.src = objectUrl;

      let timer = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        try {
          video.pause();
          video.removeAttribute("src");
          video.load();
        } catch {}
        URL.revokeObjectURL(objectUrl);
      };

      timer = setTimeout(() => {
        cleanup();
        resolve({ duration: "00:05", posterBlob: null });
      }, 4000);

      video.addEventListener("loadedmetadata", () => {
        const durationSec = video.duration;
        const seekTarget = Math.min(Math.max(0.1, durationSec * 0.25), Math.max(0.1, durationSec - 0.1));
        video.currentTime = seekTarget;
      });

      video.addEventListener("seeked", () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = 640;
          canvas.height = 360;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            canvas.toBlob(
              (blob) => {
                cleanup();
                resolve({
                  duration: formatDurationSeconds(video.duration) || "00:05",
                  posterBlob: blob || null
                });
              },
              "image/jpeg",
              0.85
            );
            return;
          }
        } catch {}
        cleanup();
        resolve({
          duration: formatDurationSeconds(video.duration) || "00:05",
          posterBlob: null
        });
      });

      video.addEventListener("error", () => {
        cleanup();
        resolve({ duration: "", posterBlob: null });
      });
    });
  }

  /* --------------------------------------------------------------------------
     Upload Studio DOM Controller & Dynamic Insertion
     -------------------------------------------------------------------------- */

  function ensureUploadStudioDOM() {
    if (typeof document === "undefined") return;
    let section = document.getElementById("concert-upload-section");
    if (section) return;

    const rootSection = document.getElementById("concert-vault");
    if (!rootSection) return;

    section = document.createElement("section");
    section.id = "concert-upload-section";
    section.className = "concert-upload-section";

    const container = document.createElement("div");
    container.className = "container";

    const header = document.createElement("header");
    header.className = "concert-upload__header";

    const titleWrap = document.createElement("div");
    const kicker = document.createElement("p");
    kicker.className = "kicker";
    kicker.textContent = "UPLOAD STUDIO · 現場影像上傳";
    const h2 = document.createElement("h2");
    h2.id = "concert-upload-heading";
    h2.textContent = "上傳本機演唱會或發布 YouTube 連結";
    titleWrap.appendChild(kicker);
    titleWrap.appendChild(h2);

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.id = "concert-upload-toggle";
    toggleBtn.className = "btn-editorial-sm";
    toggleBtn.setAttribute("aria-expanded", "false");
    toggleBtn.setAttribute("aria-controls", "concert-upload-panel");
    toggleBtn.textContent = "展開上傳面板 ＋";

    header.appendChild(titleWrap);
    header.appendChild(toggleBtn);
    container.appendChild(header);

    let heroCta = document.getElementById("concert-open-upload-btn");
    if (!heroCta) {
      const heroCopy = rootSection.querySelector(".concert-vault__hero-copy");
      if (heroCopy) {
        heroCta = document.createElement("button");
        heroCta.type = "button";
        heroCta.id = "concert-open-upload-btn";
        heroCta.className = "btn-primary";
        heroCta.textContent = "＋ 上傳我的演唱會影像";
        heroCopy.appendChild(heroCta);
      }
    }

    const panel = document.createElement("div");
    panel.id = "concert-upload-panel";
    panel.className = "concert-upload-panel";
    panel.hidden = true;

    const tabs = document.createElement("div");
    tabs.className = "concert-upload-tabs";
    tabs.setAttribute("role", "tablist");

    const tabFile = document.createElement("button");
    tabFile.type = "button";
    tabFile.id = "concert-tab-file";
    tabFile.className = "concert-upload-tab is-active";
    tabFile.setAttribute("role", "tab");
    tabFile.setAttribute("aria-selected", "true");
    tabFile.setAttribute("aria-controls", "concert-mode-file");
    tabFile.setAttribute("data-upload-mode", "file");
    tabFile.textContent = "本機影片檔上傳 (MP4/WebM/MOV)";

    const tabYt = document.createElement("button");
    tabYt.type = "button";
    tabYt.id = "concert-tab-youtube";
    tabYt.className = "concert-upload-tab";
    tabYt.setAttribute("role", "tab");
    tabYt.setAttribute("aria-selected", "false");
    tabYt.setAttribute("aria-controls", "concert-mode-youtube");
    tabYt.setAttribute("data-upload-mode", "youtube");
    tabYt.textContent = "YouTube 連結發布";

    tabs.appendChild(tabFile);
    tabs.appendChild(tabYt);
    panel.appendChild(tabs);

    const form = document.createElement("form");
    form.id = "concert-upload-form";
    form.className = "concert-upload-form";

    const modeFile = document.createElement("div");
    modeFile.id = "concert-mode-file";
    modeFile.className = "concert-upload-mode-pane";
    modeFile.setAttribute("role", "tabpanel");

    const dropzone = document.createElement("div");
    dropzone.id = "concert-dropzone";
    dropzone.className = "concert-dropzone";
    dropzone.tabIndex = 0;
    dropzone.setAttribute("role", "button");
    dropzone.setAttribute("aria-label", "點擊或拖曳影片檔案至此處上傳");

    const dropText = document.createElement("p");
    dropText.textContent = "將影片檔拖曳至此，或點擊瀏覽選取（支援 MP4、WebM、MOV，最大 500MB）";
    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.id = "concert-file-input";
    fileInput.accept = "video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov";
    fileInput.hidden = true;

    dropzone.appendChild(dropText);
    dropzone.appendChild(fileInput);
    modeFile.appendChild(dropzone);

    const filePreview = document.createElement("div");
    filePreview.id = "concert-file-preview";
    filePreview.className = "concert-file-preview";
    filePreview.hidden = true;

    const previewImg = document.createElement("img");
    previewImg.id = "concert-file-preview-img";
    previewImg.alt = "影片自動擷取封面";

    const previewMetaWrap = document.createElement("div");
    const previewName = document.createElement("p");
    previewName.id = "concert-file-preview-name";
    const previewMeta = document.createElement("p");
    previewMeta.id = "concert-file-preview-meta";
    const clearFileBtn = document.createElement("button");
    clearFileBtn.type = "button";
    clearFileBtn.id = "concert-file-clear-btn";
    clearFileBtn.textContent = "移除檔案";

    previewMetaWrap.appendChild(previewName);
    previewMetaWrap.appendChild(previewMeta);
    previewMetaWrap.appendChild(clearFileBtn);

    filePreview.appendChild(previewImg);
    filePreview.appendChild(previewMetaWrap);
    modeFile.appendChild(filePreview);

    const posterWrap = document.createElement("div");
    posterWrap.className = "concert-field-group";
    const posterLabel = document.createElement("label");
    posterLabel.setAttribute("for", "concert-poster-input");
    posterLabel.textContent = "自訂封面圖片（選填 JPG/PNG/WebP）";
    const posterInput = document.createElement("input");
    posterInput.type = "file";
    posterInput.id = "concert-poster-input";
    posterInput.accept = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";
    posterWrap.appendChild(posterLabel);
    posterWrap.appendChild(posterInput);
    modeFile.appendChild(posterWrap);

    form.appendChild(modeFile);

    const modeYt = document.createElement("div");
    modeYt.id = "concert-mode-youtube";
    modeYt.className = "concert-upload-mode-pane";
    modeYt.setAttribute("role", "tabpanel");
    modeYt.hidden = true;

    const ytGroup = document.createElement("div");
    ytGroup.className = "concert-field-group";
    const ytLabel = document.createElement("label");
    ytLabel.setAttribute("for", "concert-youtube-input");
    ytLabel.textContent = "YouTube 影片網址或 ID";
    const ytInput = document.createElement("input");
    ytInput.type = "text";
    ytInput.id = "concert-youtube-input";
    ytInput.placeholder = "https://youtu.be/XXXXXXXXXXX 或 watch?v=...";
    ytGroup.appendChild(ytLabel);
    ytGroup.appendChild(ytInput);
    modeYt.appendChild(ytGroup);

    const ytPreview = document.createElement("div");
    ytPreview.id = "concert-yt-preview";
    ytPreview.className = "concert-file-preview";
    ytPreview.hidden = true;
    const ytImg = document.createElement("img");
    ytImg.id = "concert-yt-preview-img";
    ytImg.alt = "YouTube 縮圖";
    const ytMeta = document.createElement("p");
    ytMeta.id = "concert-yt-preview-meta";
    ytPreview.appendChild(ytImg);
    ytPreview.appendChild(ytMeta);
    modeYt.appendChild(ytPreview);

    form.appendChild(modeYt);

    const fieldsGrid = document.createElement("div");
    fieldsGrid.className = "concert-upload-fields-grid";

    const fgTitle = document.createElement("div");
    fgTitle.className = "concert-field-group";
    const lblTitle = document.createElement("label");
    lblTitle.setAttribute("for", "concert-input-title");
    lblTitle.textContent = "標題 Title *";
    const inTitle = document.createElement("input");
    inTitle.type = "text";
    inTitle.id = "concert-input-title";
    inTitle.required = true;
    fgTitle.appendChild(lblTitle);
    fgTitle.appendChild(inTitle);
    fieldsGrid.appendChild(fgTitle);

    const fgSub = document.createElement("div");
    fgSub.className = "concert-field-group";
    const lblSub = document.createElement("label");
    lblSub.setAttribute("for", "concert-input-subtitle");
    lblSub.textContent = "副標 / 英語標註 Subtitle";
    const inSub = document.createElement("input");
    inSub.type = "text";
    inSub.id = "concert-input-subtitle";
    fgSub.appendChild(lblSub);
    fgSub.appendChild(inSub);
    fieldsGrid.appendChild(fgSub);

    const fgDate = document.createElement("div");
    fgDate.className = "concert-field-group";
    const lblDate = document.createElement("label");
    lblDate.setAttribute("for", "concert-input-date");
    lblDate.textContent = "演出日期 Date (YYYY-MM-DD) *";
    const inDate = document.createElement("input");
    inDate.type = "date";
    inDate.id = "concert-input-date";
    inDate.required = true;
    inDate.value = new Date().toISOString().split("T")[0];
    fgDate.appendChild(lblDate);
    fgDate.appendChild(inDate);
    fieldsGrid.appendChild(fgDate);

    const fgVenue = document.createElement("div");
    fgVenue.className = "concert-field-group";
    const lblVenue = document.createElement("label");
    lblVenue.setAttribute("for", "concert-input-venue");
    lblVenue.textContent = "場館 Venue *";
    const inVenue = document.createElement("input");
    inVenue.type = "text";
    inVenue.id = "concert-input-venue";
    inVenue.placeholder = "例如: Taipei Arena";
    inVenue.required = true;
    fgVenue.appendChild(lblVenue);
    fgVenue.appendChild(inVenue);
    fieldsGrid.appendChild(fgVenue);

    const fgCity = document.createElement("div");
    fgCity.className = "concert-field-group";
    const lblCity = document.createElement("label");
    lblCity.setAttribute("for", "concert-input-city");
    lblCity.textContent = "城市 City *";
    const inCity = document.createElement("input");
    inCity.type = "text";
    inCity.id = "concert-input-city";
    inCity.placeholder = "例如: Taipei";
    inCity.required = true;
    fgCity.appendChild(lblCity);
    fgCity.appendChild(inCity);
    fieldsGrid.appendChild(fgCity);

    const fgCat = document.createElement("div");
    fgCat.className = "concert-field-group";
    const lblCat = document.createElement("label");
    lblCat.setAttribute("for", "concert-input-category");
    lblCat.textContent = "分類 Category *";
    const selCat = document.createElement("select");
    selCat.id = "concert-input-category";
    [
      { id: "full-show", label: "FULL SHOW · 完整場次" },
      { id: "fancam", label: "FANCAM · 直拍" },
      { id: "festival", label: "FESTIVAL · 音樂節" },
      { id: "vlog", label: "VLOG · 追星紀錄" }
    ].forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.label;
      selCat.appendChild(opt);
    });
    fgCat.appendChild(lblCat);
    fgCat.appendChild(selCat);
    fieldsGrid.appendChild(fgCat);

    const fgDur = document.createElement("div");
    fgDur.className = "concert-field-group";
    const lblDur = document.createElement("label");
    lblDur.setAttribute("for", "concert-input-duration");
    lblDur.textContent = "時長 Duration (MM:SS) *";
    const inDur = document.createElement("input");
    inDur.type = "text";
    inDur.id = "concert-input-duration";
    inDur.placeholder = "03:45";
    inDur.required = true;
    fgDur.appendChild(lblDur);
    fgDur.appendChild(inDur);
    fieldsGrid.appendChild(fgDur);

    const fgDesc = document.createElement("div");
    fgDesc.className = "concert-field-group concert-field-group--full";
    const lblDesc = document.createElement("label");
    lblDesc.setAttribute("for", "concert-input-description");
    lblDesc.textContent = "現場紀事 / 描述 Description *";
    const inDesc = document.createElement("textarea");
    inDesc.id = "concert-input-description";
    inDesc.rows = 3;
    inDesc.placeholder = "分享當晚的現場感動與回憶…";
    inDesc.required = true;
    fgDesc.appendChild(lblDesc);
    fgDesc.appendChild(inDesc);
    fieldsGrid.appendChild(fgDesc);

    const fgSet = document.createElement("div");
    fgSet.className = "concert-field-group";
    const lblSet = document.createElement("label");
    lblSet.setAttribute("for", "concert-input-setlist");
    lblSet.textContent = "曲目單 Setlist (每行一首)";
    const inSet = document.createElement("textarea");
    inSet.id = "concert-input-setlist";
    inSet.rows = 4;
    inSet.placeholder = "ELEVEN\nLOVE DIVE\nAfter LIKE";
    fgSet.appendChild(lblSet);
    fgSet.appendChild(inSet);
    fieldsGrid.appendChild(fgSet);

    const fgTags = document.createElement("div");
    fgTags.className = "concert-field-group";
    const lblTags = document.createElement("label");
    lblTags.setAttribute("for", "concert-input-tags");
    lblTags.textContent = "標籤 Tags (逗號分隔)";
    const inTags = document.createElement("input");
    inTags.type = "text";
    inTags.id = "concert-input-tags";
    inTags.placeholder = "ive, live, encore";
    fgTags.appendChild(lblTags);
    fgTags.appendChild(inTags);
    fieldsGrid.appendChild(fgTags);

    form.appendChild(fieldsGrid);

    const footer = document.createElement("div");
    footer.className = "concert-upload__footer";
    const statusDiv = document.createElement("div");
    statusDiv.id = "concert-upload-status";
    statusDiv.className = "concert-upload-status";
    statusDiv.setAttribute("aria-live", "polite");

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn-primary";
    submitBtn.textContent = "確認發布 / 儲存影像 ↗";

    footer.appendChild(statusDiv);
    footer.appendChild(submitBtn);
    form.appendChild(footer);

    panel.appendChild(form);
    section.appendChild(container);

    const catalog = rootSection.querySelector(".concert-vault__catalog");
    if (catalog) {
      rootSection.insertBefore(section, catalog);
    } else {
      rootSection.appendChild(section);
    }
  }

  function initConcertUpload() {
    if (typeof document === "undefined") return;
    ensureUploadStudioDOM();

    const uploadSection = document.getElementById("concert-upload-section");
    if (!uploadSection) return;

    const openBtn = document.getElementById("concert-open-upload-btn");
    const toggleBtn = document.getElementById("concert-upload-toggle");
    const panel = document.getElementById("concert-upload-panel");
    const tabFile = document.getElementById("concert-tab-file");
    const tabYt = document.getElementById("concert-tab-youtube");
    const modeFile = document.getElementById("concert-mode-file");
    const modeYt = document.getElementById("concert-mode-youtube");
    const dropzone = document.getElementById("concert-dropzone");
    const fileInput = document.getElementById("concert-file-input");
    const posterInput = document.getElementById("concert-poster-input");
    const filePreview = document.getElementById("concert-file-preview");
    const previewImg = document.getElementById("concert-file-preview-img");
    const previewName = document.getElementById("concert-file-preview-name");
    const previewMeta = document.getElementById("concert-file-preview-meta");
    const clearFileBtn = document.getElementById("concert-file-clear-btn");
    const ytInput = document.getElementById("concert-youtube-input");
    const ytPreview = document.getElementById("concert-yt-preview");
    const ytImg = document.getElementById("concert-yt-preview-img");
    const ytMeta = document.getElementById("concert-yt-preview-meta");
    const form = document.getElementById("concert-upload-form");
    const statusEl = document.getElementById("concert-upload-status");
    const dateInput = document.getElementById("concert-input-date");
    const titleInput = document.getElementById("concert-input-title");
    const durationInput = document.getElementById("concert-input-duration");

    let currentMode = "file";
    let selectedFile = null;
    let selectedPosterBlob = null;
    let currentPosterObjectUrl = null;
    let extractedPosterBlob = null;

    function setMode(mode) {
      currentMode = mode;
      const isFile = mode === "file";
      if (tabFile) {
        tabFile.classList.toggle("is-active", isFile);
        tabFile.setAttribute("aria-selected", isFile ? "true" : "false");
      }
      if (tabYt) {
        tabYt.classList.toggle("is-active", !isFile);
        tabYt.setAttribute("aria-selected", !isFile ? "true" : "false");
      }
      if (modeFile) modeFile.hidden = !isFile;
      if (modeYt) modeYt.hidden = isFile;
    }

    if (tabFile) tabFile.addEventListener("click", () => setMode("file"));
    if (tabYt) tabYt.addEventListener("click", () => setMode("youtube"));

    function expandPanel(expand) {
      if (!panel) return;
      panel.hidden = !expand;
      if (toggleBtn) {
        toggleBtn.setAttribute("aria-expanded", expand ? "true" : "false");
        toggleBtn.textContent = expand ? "收合上傳面板 －" : "展開上傳面板 ＋";
      }
    }

    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        expandPanel(panel ? panel.hidden : true);
      });
    }

    if (openBtn) {
      openBtn.addEventListener("click", () => {
        expandPanel(true);
        uploadSection.scrollIntoView({ behavior: "smooth" });
        if (titleInput) titleInput.focus();
      });
    }

    if (dropzone && fileInput) {
      dropzone.addEventListener("click", () => fileInput.click());
      dropzone.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          fileInput.click();
        }
      });
      dropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropzone.classList.add("is-dragover");
      });
      dropzone.addEventListener("dragenter", (e) => {
        e.preventDefault();
        dropzone.classList.add("is-dragover");
      });
      dropzone.addEventListener("dragleave", () => {
        dropzone.classList.remove("is-dragover");
      });
      dropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropzone.classList.remove("is-dragover");
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
          handleVideoFile(e.dataTransfer.files[0]);
        }
      });
    }

    if (fileInput) {
      fileInput.addEventListener("change", () => {
        if (fileInput.files && fileInput.files[0]) {
          handleVideoFile(fileInput.files[0]);
        }
      });
    }

    async function handleVideoFile(file) {
      const check = validateLocalVideoFile(file);
      if (!check.valid) {
        if (statusEl) {
          statusEl.textContent = check.error;
          statusEl.className = "concert-upload-status is-error";
        }
        return;
      }
      selectedFile = file;
      if (statusEl) statusEl.textContent = "";

      if (titleInput && !titleInput.value.trim() && file.name) {
        const baseName = file.name.substring(0, file.name.lastIndexOf(".")) || file.name;
        titleInput.value = baseName;
      }

      if (previewName) previewName.textContent = file.name;
      if (previewMeta) previewMeta.textContent = `檔案大小: ${(file.size / (1024 * 1024)).toFixed(1)} MB`;

      const meta = await extractVideoMetadata(file);
      extractedPosterBlob = meta.posterBlob;
      if (durationInput && !durationInput.value.trim() && meta.duration) {
        durationInput.value = meta.duration;
      }

      if (previewImg) {
        if (currentPosterObjectUrl) {
          URL.revokeObjectURL(currentPosterObjectUrl);
          currentPosterObjectUrl = null;
        }
        const activeBlob = selectedPosterBlob || extractedPosterBlob;
        if (activeBlob) {
          currentPosterObjectUrl = URL.createObjectURL(activeBlob);
          previewImg.src = currentPosterObjectUrl;
        } else {
          previewImg.src = "assets/videos/poster-showcase-rehearsal.jpg";
        }
      }

      if (filePreview) filePreview.hidden = false;
    }

    if (clearFileBtn && fileInput) {
      clearFileBtn.addEventListener("click", () => {
        selectedFile = null;
        selectedPosterBlob = null;
        extractedPosterBlob = null;
        if (currentPosterObjectUrl) {
          URL.revokeObjectURL(currentPosterObjectUrl);
          currentPosterObjectUrl = null;
        }
        fileInput.value = "";
        if (filePreview) filePreview.hidden = true;
      });
    }

    if (posterInput) {
      posterInput.addEventListener("change", () => {
        if (posterInput.files && posterInput.files[0]) {
          const pFile = posterInput.files[0];
          const check = validatePosterFile(pFile);
          if (!check.valid) {
            if (statusEl) {
              statusEl.textContent = check.error;
              statusEl.className = "concert-upload-status is-error";
            }
            return;
          }
          selectedPosterBlob = pFile;
          if (previewImg) {
            if (currentPosterObjectUrl) {
              URL.revokeObjectURL(currentPosterObjectUrl);
              currentPosterObjectUrl = null;
            }
            currentPosterObjectUrl = URL.createObjectURL(pFile);
            previewImg.src = currentPosterObjectUrl;
          }
        }
      });
    }

    if (ytInput) {
      const handleYt = () => {
        const val = ytInput.value.trim();
        const ytId = globalThis.ATELIER_CONCERT_VAULT && globalThis.ATELIER_CONCERT_VAULT.parseYouTubeId
          ? globalThis.ATELIER_CONCERT_VAULT.parseYouTubeId(val)
          : null;
        if (ytId) {
          if (ytPreview) ytPreview.hidden = false;
          if (ytImg) ytImg.src = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
          if (ytMeta) ytMeta.textContent = `YouTube ID: ${ytId}`;
          if (titleInput && !titleInput.value.trim()) {
            titleInput.value = `YouTube 演唱會 · ${ytId}`;
          }
          if (durationInput && !durationInput.value.trim()) {
            durationInput.value = "03:30";
          }
        } else {
          if (ytPreview) ytPreview.hidden = true;
        }
      };
      ytInput.addEventListener("input", handleYt);
      ytInput.addEventListener("blur", handleYt);
    }

    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (statusEl) {
          statusEl.textContent = "正在處理並儲存演唱會影像…";
          statusEl.className = "concert-upload-status";
        }

        const title = titleInput ? titleInput.value.trim() : "";
        const subtitle = document.getElementById("concert-input-subtitle")?.value.trim() || "";
        const date = dateInput ? dateInput.value.trim() : "";
        const venue = document.getElementById("concert-input-venue")?.value.trim() || "";
        const city = document.getElementById("concert-input-city")?.value.trim() || "";
        const category = document.getElementById("concert-input-category")?.value.trim() || "full-show";
        const duration = durationInput ? durationInput.value.trim() : "";
        const description = document.getElementById("concert-input-description")?.value.trim() || "";
        const setlistText = document.getElementById("concert-input-setlist")?.value || "";
        const tagsText = document.getElementById("concert-input-tags")?.value || "";

        const setlist = parseSetlistText(setlistText);
        const tags = parseTagsText(tagsText);

        const id = `lv_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

        if (currentMode === "file") {
          if (!selectedFile) {
            if (statusEl) {
              statusEl.textContent = "請先選擇或拖曳本機影片檔案";
              statusEl.className = "concert-upload-status is-error";
            }
            return;
          }

          const posterBlob = selectedPosterBlob || extractedPosterBlob || null;
          const blobUrl = URL.createObjectURL(selectedFile);
          const posterUrl = posterBlob ? URL.createObjectURL(posterBlob) : "";

          const record = {
            id,
            title,
            subtitle,
            date,
            venue,
            city,
            category,
            duration,
            description,
            setlist,
            tags,
            origin: "local-upload",
            canDelete: true,
            createdAt: new Date().toISOString(),
            fileName: selectedFile.name,
            fileSize: selectedFile.size,
            mimeType: selectedFile.type,
            videoBlob: selectedFile,
            posterBlob,
            source: {
              type: "blob",
              videoBlob: selectedFile,
              blobUrl,
              posterUrl
            }
          };

          try {
            await saveLocalVideo(record);
            if (statusEl) {
              statusEl.textContent = "本機演唱會影像已成功儲存至瀏覽器典藏！";
              statusEl.className = "concert-upload-status is-success";
            }
            form.reset();
            if (dateInput) dateInput.value = new Date().toISOString().split("T")[0];
            if (filePreview) filePreview.hidden = true;
            selectedFile = null;
            selectedPosterBlob = null;
            extractedPosterBlob = null;

            if (globalThis.ATELIER_CONCERT_VAULT && typeof globalThis.ATELIER_CONCERT_VAULT.addConcert === "function") {
              globalThis.ATELIER_CONCERT_VAULT.addConcert(record);
            }
            document.dispatchEvent(new CustomEvent("atelier:concert-added", { detail: record }));
          } catch (err) {
            if (statusEl) {
              statusEl.textContent = `儲存失敗: ${err.message}`;
              statusEl.className = "concert-upload-status is-error";
            }
          }
        } else {
          const ytVal = ytInput ? ytInput.value.trim() : "";
          const ytId = globalThis.ATELIER_CONCERT_VAULT && globalThis.ATELIER_CONCERT_VAULT.parseYouTubeId
            ? globalThis.ATELIER_CONCERT_VAULT.parseYouTubeId(ytVal)
            : null;

          if (!ytId) {
            if (statusEl) {
              statusEl.textContent = "請輸入有效的 YouTube 影片網址或 11 碼 ID";
              statusEl.className = "concert-upload-status is-error";
            }
            return;
          }

          const payload = {
            id,
            title,
            subtitle,
            date,
            venue,
            city,
            category,
            duration,
            description,
            setlist,
            tags,
            source: {
              type: "youtube",
              src: `https://youtu.be/${ytId}`
            }
          };

          try {
            let published = null;
            try {
              published = await publishCloudConcert(payload);
            } catch (netErr) {
              const localYtRecord = {
                ...payload,
                origin: "local-youtube",
                canDelete: true,
                createdAt: new Date().toISOString()
              };
              await saveLocalVideo(localYtRecord);
              published = localYtRecord;
              if (statusEl) {
                statusEl.textContent = "網路離線，已將 YouTube 連結儲存至本機典藏！";
                statusEl.className = "concert-upload-status is-success";
              }
            }

            if (published && statusEl && !statusEl.classList.contains("is-success")) {
              statusEl.textContent = "YouTube 演唱會已成功發布至雲端收錄！";
              statusEl.className = "concert-upload-status is-success";
            }

            form.reset();
            if (dateInput) dateInput.value = new Date().toISOString().split("T")[0];
            if (ytPreview) ytPreview.hidden = true;

            const recordToAdd = {
              ...payload,
              origin: published.origin || "cloud",
              canDelete: true
            };

            if (globalThis.ATELIER_CONCERT_VAULT && typeof globalThis.ATELIER_CONCERT_VAULT.addConcert === "function") {
              globalThis.ATELIER_CONCERT_VAULT.addConcert(recordToAdd);
            }
            document.dispatchEvent(new CustomEvent("atelier:concert-added", { detail: recordToAdd }));
          } catch (err) {
            if (statusEl) {
              statusEl.textContent = `發布失敗: ${err.message}`;
              statusEl.className = "concert-upload-status is-error";
            }
          }
        }
      });
    }
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initConcertUpload);
    } else {
      initConcertUpload();
    }
  }

  const uploadApi = {
    formatDurationSeconds,
    parseSetlistText,
    parseTagsText,
    validateLocalVideoFile,
    validatePosterFile,
    mergeConcertLists,
    getOrCreateDeviceToken,
    saveLocalVideo,
    listLocalVideos,
    getLocalVideo,
    deleteLocalVideo,
    fetchCloudConcerts,
    publishCloudConcert,
    deleteCloudConcert,
    initConcertUpload
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = uploadApi;
  } else if (typeof globalThis !== "undefined") {
    globalThis.CONCERT_UPLOAD = uploadApi;
    globalThis.ATELIER_CONCERT_UPLOAD = uploadApi;
    Object.assign(globalThis, uploadApi);
  }
})();
