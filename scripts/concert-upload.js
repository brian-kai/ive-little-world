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
  const TOKEN_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";

  function formatDurationSeconds(seconds) {
    const num = Number(seconds);
    if (!Number.isFinite(num) || num <= 0) return "";
    const totalSecs = Math.round(num);
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  }

  function parseSetlistText(text) {
    if (typeof text !== "string" || !text.trim()) return [];
    const result = [];
    for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
      const t = line.trim();
      if (t) {
        result.push(t.slice(0, 100));
        if (result.length >= 40) break;
      }
    }
    return result;
  }

  function parseTagsText(text) {
    if (typeof text !== "string" || !text.trim()) return [];
    const seen = new Set();
    const result = [];
    for (const p of text.replace(/，/g, ",").split(",")) {
      const t = p.trim();
      if (!t) continue;
      const tag = t.slice(0, 30);
      const low = tag.toLowerCase();
      if (!seen.has(low)) {
        seen.add(low);
        result.push(tag);
        if (result.length >= 12) break;
      }
    }
    return result;
  }

  function validateFileSpec(file, maxSize, allowedMimes, allowedExts, emptyErr, sizeErr, typeErr) {
    if (!file || typeof file !== "object") return { valid: false, error: emptyErr };
    if (typeof file.size === "number" && (file.size <= 0 || file.size > maxSize)) return { valid: false, error: sizeErr };
    const name = typeof file.name === "string" ? file.name.toLowerCase() : "";
    const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
    const mime = typeof file.type === "string" ? file.type.toLowerCase() : "";
    return allowedMimes.has(mime) || allowedExts.has(ext) ? { valid: true } : { valid: false, error: typeErr };
  }

  const VIDEO_MIMES = new Set(["video/mp4", "video/webm", "video/quicktime", "video/x-m4v", "application/octet-stream"]);
  const VIDEO_EXTS = new Set([".mp4", ".webm", ".mov", ".m4v"]);
  const POSTER_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
  const POSTER_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

  const validateLocalVideoFile = (file) =>
    validateFileSpec(file, 500 * 1024 * 1024, VIDEO_MIMES, VIDEO_EXTS, "請選擇有效的影片檔案", "影片大小必須大於 0 且小於 500MB", "不支援的影片格式，僅接受 MP4、WebM、MOV");

  const validatePosterFile = (file) =>
    validateFileSpec(file, 10 * 1024 * 1024, POSTER_MIMES, POSTER_EXTS, "請選擇有效的圖片檔案", "封面圖片大小必須小於 10MB", "不支援的圖片格式，僅接受 JPEG、PNG、WebP");

  function mergeConcertLists(seedConcerts, cloudConcerts, localConcerts) {
    const map = new Map();
    for (const list of [localConcerts, cloudConcerts, seedConcerts]) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (item && typeof item === "object" && typeof item.id === "string" && item.id.trim() && !map.has(item.id)) {
          map.set(item.id, item);
        }
      }
    }
    return Array.from(map.values());
  }

  function getOrCreateDeviceToken() {
    try {
      if (typeof localStorage !== "undefined") {
        const existing = localStorage.getItem(DEVICE_TOKEN_KEY);
        if (typeof existing === "string" && TOKEN_REGEX.test(existing)) return existing;
      }
    } catch {}
    let token = "";
    try {
      const c = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
      if (c && typeof c.randomUUID === "function") token = c.randomUUID();
      else if (c && typeof c.getRandomValues === "function") {
        const bytes = new Uint8Array(32);
        c.getRandomValues(bytes);
        for (let i = 0; i < bytes.length; i += 1) token += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
      }
    } catch {}
    if (!token || !TOKEN_REGEX.test(token)) {
      token = "atelier_";
      for (let i = 0; i < 24; i += 1) token += TOKEN_ALPHABET[Math.floor(Math.random() * TOKEN_ALPHABET.length)];
    }
    try { if (typeof localStorage !== "undefined") localStorage.setItem(DEVICE_TOKEN_KEY, token); } catch {}
    return token;
  }

  function openIndexedDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB not supported"));
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve(req.result);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
      };
    });
  }

  async function idbTx(mode, op) {
    const db = await openIndexedDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const req = op(tx.objectStore(STORE_NAME));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function hydrateLocalVideoRecord(rec) {
    if (!rec || typeof rec !== "object") return rec;
    const src = rec.source && typeof rec.source === "object" ? { ...rec.source } : {};
    const vBlob = src.videoBlob || rec.videoBlob;
    const pBlob = src.posterBlob || rec.posterBlob;
    if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      if (vBlob) { src.videoBlob = vBlob; src.blobUrl = URL.createObjectURL(vBlob); }
      if (pBlob) src.posterUrl = URL.createObjectURL(pBlob);
      else if (src.posterUrl && String(src.posterUrl).startsWith("blob:")) delete src.posterUrl;
    }
    return { ...rec, source: src };
  }

  async function saveLocalVideo(record) {
    const persisted = record && typeof record === "object" ? { ...record } : record;
    if (persisted?.source && typeof persisted.source === "object") {
      const cleanSrc = { ...persisted.source };
      if (String(cleanSrc.blobUrl || "").startsWith("blob:")) delete cleanSrc.blobUrl;
      if (String(cleanSrc.posterUrl || "").startsWith("blob:")) delete cleanSrc.posterUrl;
      persisted.source = cleanSrc;
    }
    await idbTx("readwrite", (store) => store.put(persisted));
    return record;
  }

  async function listLocalVideos() {
    try {
      const items = await idbTx("readonly", (store) => store.getAll());
      return (Array.isArray(items) ? items : []).map(hydrateLocalVideoRecord);
    } catch (err) {
      console.error("Failed to list local videos from IndexedDB:", err);
      return [];
    }
  }

  async function getLocalVideo(id) {
    try { return (await idbTx("readonly", (store) => store.get(id))) || null; }
    catch { return null; }
  }

  async function deleteLocalVideo(id) {
    try { await idbTx("readwrite", (store) => store.delete(id)); return true; }
    catch { return false; }
  }

  const buildHeaders = () => ({
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-Atelier-Client": "atelier-ive-web",
    "X-Atelier-Device-Token": getOrCreateDeviceToken()
  });

  async function fetchCloudConcerts() {
    try {
      const res = await fetch("/api/concerts", { method: "GET", headers: buildHeaders() });
      if (!res.ok) return [];
      const json = await res.json();
      return Array.isArray(json.concerts) ? json.concerts : Array.isArray(json) ? json : [];
    } catch { return []; }
  }

  async function publishCloudConcert(payload) {
    const res = await fetch("/api/concerts", { method: "POST", headers: buildHeaders(), body: JSON.stringify(payload) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(json.error?.message || "發布雲端演唱會失敗");
      err.statusCode = res.status;
      throw err;
    }
    return json.concert || json;
  }

  async function deleteCloudConcert(id) {
    try {
      const res = await fetch(`/api/concerts/${encodeURIComponent(id)}`, { method: "DELETE", headers: buildHeaders() });
      return res.ok;
    } catch { return false; }
  }

  function extractVideoMetadata(file) {
    return new Promise((resolve) => {
      if (typeof document === "undefined" || typeof URL === "undefined") return resolve({ duration: "", posterBlob: null });
      const objectUrl = URL.createObjectURL(file);
      const video = document.createElement("video");
      video.muted = true; video.playsInline = true; video.preload = "metadata"; video.src = objectUrl;
      let timer = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        try { video.pause(); video.removeAttribute("src"); video.load(); } catch {}
        URL.revokeObjectURL(objectUrl);
      };
      timer = setTimeout(() => { cleanup(); resolve({ duration: "00:05", posterBlob: null }); }, 4000);
      video.addEventListener("loadedmetadata", () => {
        const d = video.duration;
        video.currentTime = Math.min(Math.max(0.1, d * 0.25), Math.max(0.1, d - 0.1));
      });
      video.addEventListener("seeked", () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = 640; canvas.height = 360;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            return canvas.toBlob((blob) => {
              cleanup();
              resolve({ duration: formatDurationSeconds(video.duration) || "00:05", posterBlob: blob || null });
            }, "image/jpeg", 0.85);
          }
        } catch {}
        cleanup();
        resolve({ duration: formatDurationSeconds(video.duration) || "00:05", posterBlob: null });
      });
      video.addEventListener("error", () => { cleanup(); resolve({ duration: "", posterBlob: null }); });
    });
  }

  function initConcertUpload() {
    if (typeof document === "undefined") return;
    const byId = (id) => document.getElementById(id);
    const uploadSection = byId("concert-upload-section");
    if (!uploadSection) return;

    const [openBtn, toggleBtn, panel, tabFile, tabYt, modeFile, modeYt, dropzone, fileInput, posterInput, filePreview, previewImg, previewName, previewMeta, clearFileBtn, ytInput, ytPreview, ytImg, ytMeta, form, statusEl, dateInput, titleInput, durationInput] = [
      "concert-open-upload-btn", "concert-upload-toggle", "concert-upload-panel", "concert-tab-file", "concert-tab-youtube",
      "concert-mode-file", "concert-mode-youtube", "concert-dropzone", "concert-file-input", "concert-poster-input",
      "concert-file-preview", "concert-file-preview-img", "concert-file-preview-name", "concert-file-preview-meta",
      "concert-file-clear-btn", "concert-youtube-input", "concert-yt-preview", "concert-yt-preview-img",
      "concert-yt-preview-meta", "concert-upload-form", "concert-upload-status", "concert-input-date",
      "concert-input-title", "concert-input-duration"
    ].map(byId);

    let currentMode = "file", selectedFile = null, selectedPosterBlob = null, extractedPosterBlob = null, currentPosterUrl = null;
    const setStatus = (text, cls = "") => { if (statusEl) { statusEl.textContent = text; statusEl.className = `concert-upload-status${cls ? ` ${cls}` : ""}`; } };
    const setPosterPreview = (blobOrFallback) => {
      if (!previewImg) return;
      if (currentPosterUrl) { URL.revokeObjectURL(currentPosterUrl); currentPosterUrl = null; }
      if (blobOrFallback && typeof blobOrFallback !== "string") {
        currentPosterUrl = URL.createObjectURL(blobOrFallback);
        previewImg.src = currentPosterUrl;
      } else previewImg.src = blobOrFallback || "assets/videos/poster-showcase-rehearsal.jpg";
    };

    const setMode = (mode) => {
      currentMode = mode;
      const isFile = mode === "file";
      tabFile?.classList.toggle("is-active", isFile); tabFile?.setAttribute("aria-selected", String(isFile));
      tabYt?.classList.toggle("is-active", !isFile); tabYt?.setAttribute("aria-selected", String(!isFile));
      if (modeFile) modeFile.hidden = !isFile;
      if (modeYt) modeYt.hidden = isFile;
    };
    tabFile?.addEventListener("click", () => setMode("file"));
    tabYt?.addEventListener("click", () => setMode("youtube"));

    const expandPanel = (expand) => {
      if (!panel) return;
      panel.hidden = !expand;
      if (toggleBtn) { toggleBtn.setAttribute("aria-expanded", String(expand)); toggleBtn.textContent = expand ? "收合上傳面板 －" : "展開上傳面板 ＋"; }
    };
    toggleBtn?.addEventListener("click", () => expandPanel(panel ? panel.hidden : true));
    openBtn?.addEventListener("click", () => { expandPanel(true); uploadSection.scrollIntoView({ behavior: "smooth" }); titleInput?.focus(); });

    async function handleVideoFile(file) {
      const check = validateLocalVideoFile(file);
      if (!check.valid) return setStatus(check.error, "is-error");
      selectedFile = file; setStatus("");
      if (titleInput && !titleInput.value.trim() && file.name) {
        const dot = file.name.lastIndexOf(".");
        titleInput.value = dot > 0 ? file.name.slice(0, dot) : file.name;
      }
      if (previewName) previewName.textContent = file.name;
      if (previewMeta) previewMeta.textContent = `檔案大小: ${(file.size / (1024 * 1024)).toFixed(1)} MB`;
      const meta = await extractVideoMetadata(file);
      extractedPosterBlob = meta.posterBlob;
      if (durationInput && !durationInput.value.trim() && meta.duration) durationInput.value = meta.duration;
      setPosterPreview(selectedPosterBlob || extractedPosterBlob);
      if (filePreview) filePreview.hidden = false;
    }

    if (dropzone && fileInput) {
      dropzone.addEventListener("click", () => fileInput.click());
      dropzone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); } });
      for (const ev of ["dragover", "dragenter"]) dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add("is-dragover"); });
      dropzone.addEventListener("dragleave", () => dropzone.classList.remove("is-dragover"));
      dropzone.addEventListener("drop", (e) => {
        e.preventDefault(); dropzone.classList.remove("is-dragover");
        if (e.dataTransfer?.files?.[0]) handleVideoFile(e.dataTransfer.files[0]);
      });
    }
    fileInput?.addEventListener("change", () => { if (fileInput.files?.[0]) handleVideoFile(fileInput.files[0]); });

    clearFileBtn?.addEventListener("click", () => {
      selectedFile = selectedPosterBlob = extractedPosterBlob = null;
      if (currentPosterUrl) { URL.revokeObjectURL(currentPosterUrl); currentPosterUrl = null; }
      if (fileInput) fileInput.value = "";
      if (filePreview) filePreview.hidden = true;
    });

    posterInput?.addEventListener("change", () => {
      const pFile = posterInput.files?.[0];
      if (!pFile) return;
      const check = validatePosterFile(pFile);
      if (!check.valid) return setStatus(check.error, "is-error");
      selectedPosterBlob = pFile; setPosterPreview(pFile);
    });

    if (ytInput) {
      const handleYt = () => {
        const ytId = globalThis.ATELIER_CONCERT_VAULT?.parseYouTubeId?.(ytInput.value.trim()) || null;
        if (ytId) {
          if (ytPreview) ytPreview.hidden = false;
          if (ytImg) ytImg.src = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
          if (ytMeta) ytMeta.textContent = `YouTube ID: ${ytId}`;
          if (titleInput && !titleInput.value.trim()) titleInput.value = `YouTube 演唱會 · ${ytId}`;
          if (durationInput && !durationInput.value.trim()) durationInput.value = "03:30";
        } else if (ytPreview) ytPreview.hidden = true;
      };
      ytInput.addEventListener("input", handleYt); ytInput.addEventListener("blur", handleYt);
    }

    form?.addEventListener("submit", async (e) => {
      e.preventDefault();
      setStatus("正在處理並儲存演唱會影像…");
      const val = (id) => byId(id)?.value?.trim() || "";
      const base = {
        id: `lv_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        title: titleInput ? titleInput.value.trim() : "",
        subtitle: val("concert-input-subtitle"),
        date: dateInput ? dateInput.value.trim() : "",
        venue: val("concert-input-venue"),
        city: val("concert-input-city"),
        category: val("concert-input-category") || "full-show",
        duration: durationInput ? durationInput.value.trim() : "",
        description: val("concert-input-description"),
        setlist: parseSetlistText(byId("concert-input-setlist")?.value || ""),
        tags: parseTagsText(byId("concert-input-tags")?.value || "")
      };

      if (currentMode === "file") {
        if (!selectedFile) return setStatus("請先選擇或拖曳本機影片檔案", "is-error");
        const posterBlob = selectedPosterBlob || extractedPosterBlob || null;
        const record = {
          ...base, origin: "local-upload", canDelete: true, createdAt: new Date().toISOString(),
          fileName: selectedFile.name, fileSize: selectedFile.size, mimeType: selectedFile.type,
          videoBlob: selectedFile, posterBlob,
          source: { type: "blob", videoBlob: selectedFile, blobUrl: URL.createObjectURL(selectedFile), posterUrl: posterBlob ? URL.createObjectURL(posterBlob) : "" }
        };
        try {
          await saveLocalVideo(record);
          setStatus("本機演唱會影像已成功儲存至瀏覽器典藏！", "is-success");
          form.reset();
          if (dateInput) dateInput.value = new Date().toISOString().split("T")[0];
          if (filePreview) filePreview.hidden = true;
          selectedFile = selectedPosterBlob = extractedPosterBlob = null;
          globalThis.ATELIER_CONCERT_VAULT?.addConcert?.(record);
          document.dispatchEvent(new CustomEvent("atelier:concert-added", { detail: record }));
        } catch (err) { setStatus(`儲存失敗: ${err.message}`, "is-error"); }
        return;
      }

      const ytId = globalThis.ATELIER_CONCERT_VAULT?.parseYouTubeId?.(ytInput ? ytInput.value.trim() : "") || null;
      if (!ytId) return setStatus("請輸入有效的 YouTube 影片網址或 11 碼 ID", "is-error");
      const payload = { ...base, youtubeUrl: `https://youtu.be/${ytId}`, source: { type: "youtube", src: `https://youtu.be/${ytId}` } };

      try {
        let published = null;
        try {
          published = await publishCloudConcert(payload);
        } catch (netErr) {
          if (netErr?.statusCode >= 400 && netErr.statusCode < 500) throw netErr;
          const localYt = { ...payload, origin: "local-youtube", canDelete: true, createdAt: new Date().toISOString() };
          await saveLocalVideo(localYt);
          published = localYt;
          setStatus("網路離線，已將 YouTube 連結儲存至本機典藏！", "is-success");
        }
        if (published && !statusEl?.classList.contains("is-success")) setStatus("YouTube 演唱會已成功發布至雲端收錄！", "is-success");
        form.reset();
        if (dateInput) dateInput.value = new Date().toISOString().split("T")[0];
        if (ytPreview) ytPreview.hidden = true;
        const recordToAdd = { ...payload, ...(published && typeof published === "object" ? published : {}), origin: published?.origin || "cloud", canDelete: true };
        globalThis.ATELIER_CONCERT_VAULT?.addConcert?.(recordToAdd);
        document.dispatchEvent(new CustomEvent("atelier:concert-added", { detail: recordToAdd }));
      } catch (err) { setStatus(`發布失敗: ${err.message}`, "is-error"); }
    });
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initConcertUpload);
    else initConcertUpload();
  }

  const uploadApi = {
    formatDurationSeconds, parseSetlistText, parseTagsText, validateLocalVideoFile, validatePosterFile, mergeConcertLists,
    getOrCreateDeviceToken, saveLocalVideo, listLocalVideos, getLocalVideo, deleteLocalVideo, fetchCloudConcerts,
    publishCloudConcert, deleteCloudConcert, initConcertUpload
  };
  if (typeof module !== "undefined" && module.exports) module.exports = uploadApi;
  else if (typeof globalThis !== "undefined") { globalThis.CONCERT_UPLOAD = globalThis.ATELIER_CONCERT_UPLOAD = uploadApi; Object.assign(globalThis, uploadApi); }
})();
