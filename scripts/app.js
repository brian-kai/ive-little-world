/* ==========================================================================
   ATELIER IVE — Interactive Editorial Magazine Engine
   ========================================================================== */

(function () {
  "use strict";

  const DATA = window.ATELIER_DATA;
  const S = window.ATELIER_SHARED;
  if (!DATA || !S) return;

  const { safeStorageGet: loadStorage, safeStorageSet: saveStorage, escapeHtml, showToast, playChord, computeDaysSinceDebut } = S;
  const STORAGE_KEYS = { bias: "atelier_ive_bias_v1", pass: "atelier_ive_pass_v1" };
  const RADIO_STORAGE_KEY = "atelier_ive_radio_v1";

  const state = {
    activeMemberFilter: "all",
    currentModalIndex: -1,
    biasId: loadStorage(STORAGE_KEYS.bias, "wonyoung"),
    activeEraFilter: "all",
    selectedEraId: DATA.discography[0].id,
    vinylSpinning: true,
    salonAudioOn: false,
    lastOracleIndex: -1,
    oracleFlipped: false,
    activeSanctuaryTab: "oracle",
    passConfig: loadStorage(STORAGE_KEYS.pass, {
      name: "DIVE · BRIAN",
      bias: "OT6 · ALL MUSES",
      era: "REVIVE+ (2026)",
      year: "2021",
      theme: "ivory"
    })
  };

  function computeBirthdayCountdown(isoDate) {
    const [, m, d] = isoDate.split("-").map(Number);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let next = new Date(now.getFullYear(), m - 1, d);
    if (next < today) next = new Date(now.getFullYear() + 1, m - 1, d);
    const diffDays = Math.round((next - today) / 86400000);
    return diffDays === 0 ? "今日壽星 · Happy Birthday" : `距離生日 ${diffDays} 天`;
  }

  const formatBirthdayDisplay = (isoDate) => isoDate.replace(/-/g, ".");

  function computeSerialCode(name, year) {
    const seed = `${name || "DIVE"}-${year || "2021"}`;
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) % 9000;
    return `NO. IVE-${year || "2021"}-${String(1000 + Math.abs(hash)).slice(0, 4)}`;
  }

  const playEraChord = (freqs) => { if (state.salonAudioOn) playChord(freqs); };

  function initHeaderAndProgress() {
    const days = computeDaysSinceDebut(DATA.debutDate);
    const folio = document.getElementById("debut-day-counter");
    if (folio) folio.textContent = `D+${days.toLocaleString("en-US")} WITH DIVE`;
    const statDays = document.getElementById("stat-days-count");
    if (statDays) statDays.textContent = `D+${days.toLocaleString("en-US")}`;

    const masthead = document.getElementById("masthead");
    const progressBar = document.getElementById("reading-progress");
    const navLinks = Array.from(document.querySelectorAll(".masthead__link"));
    const sections = navLinks.map((l) => document.querySelector(l.getAttribute("href"))).filter(Boolean);

    function onScroll() {
      const top = window.scrollY || document.documentElement.scrollTop;
      const docH = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      if (progressBar) progressBar.style.width = `${docH > 0 ? Math.min(100, (top / docH) * 100) : 0}%`;
      if (masthead) masthead.classList.toggle("is-scrolled", top > 24);
      let currentId = "";
      for (const sec of sections) if (sec.getBoundingClientRect().top <= 140) currentId = `#${sec.id}`;
      navLinks.forEach((l) => l.classList.toggle("is-active", l.getAttribute("href") === currentId));
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    ["masthead-oracle-btn", "hero-oracle-btn"].forEach((id) => {
      document.getElementById(id)?.addEventListener("click", () => {
        switchSanctuaryTab("oracle");
        document.getElementById("sanctuary")?.scrollIntoView({ behavior: "smooth" });
        setTimeout(() => drawOracleCard(true), 420);
      });
    });
    document.getElementById("hero-toc-quiz-link")?.addEventListener("click", (e) => {
      e.preventDefault();
      switchSanctuaryTab("quiz");
      document.getElementById("sanctuary")?.scrollIntoView({ behavior: "smooth" });
    });
  }

  function renderBiasIndicator() {
    const label = document.getElementById("bias-indicator-text");
    const dot = document.getElementById("bias-indicator-dot");
    if (!label) return;
    const m = DATA.members.find((x) => x.id === state.biasId);
    label.textContent = m ? `我的本命 Bias：${m.nameTc} (${m.nameEn})` : "我的本命 Bias：OT6 全團珍藏";
    if (dot) dot.style.backgroundColor = m ? m.plateAccent : "#b39058";
  }

  function renderMusesGrid() {
    const grid = document.getElementById("muses-grid");
    if (!grid) return;
    const list = state.activeMemberFilter === "all" ? DATA.members : DATA.members.filter((m) => m.id === state.activeMemberFilter);
    grid.innerHTML = list.map((m) => {
      const isBias = state.biasId === m.id;
      return `
        <article class="muse-card ${isBias ? "is-bias" : ""}" data-member-id="${m.id}" tabindex="0" role="button" aria-label="閱讀 ${escapeHtml(m.nameTc)} ${escapeHtml(m.nameEn)} 人物誌">
          <div class="muse-card__plate" style="--plate-bg: ${m.plateBg}; --plate-accent: ${m.plateAccent}; --photo-pos: ${m.photoPosition || "center 18%"};">
            <img class="muse-card__photo" src="${escapeHtml(m.photo)}" alt="${escapeHtml(m.photoAlt)}" loading="lazy" decoding="async" />
            <div class="muse-card__scrim" aria-hidden="true"></div>
            <div class="muse-card__plate-top">
              <span class="muse-card__roman">NO. ${m.roman}</span>
              ${isBias ? '<span class="muse-card__bias-mark">MY BIAS</span>' : `<span>${formatBirthdayDisplay(m.birthday).slice(5)}</span>`}
            </div>
            <div class="muse-card__plate-foot">
              <div class="muse-card__french">${escapeHtml(m.frenchTitle)}</div>
              <div class="muse-card__minive">MINIVE · ${escapeHtml(m.minive)}</div>
            </div>
          </div>
          <div class="muse-card__info">
            <div class="muse-card__names"><h3 class="muse-card__en">${escapeHtml(m.nameEn)}</h3><span class="muse-card__kr">${escapeHtml(m.nameTc)} · ${escapeHtml(m.nameKr)}</span></div>
            <p class="muse-card__role">${escapeHtml(m.roleTc)}</p>
            <div class="muse-card__cta">
              <span>OPEN DOSSIER · 快速預覽</span>
              <a href="/members/${m.id}" class="muse-card__profile-link" aria-label="前往 ${escapeHtml(m.nameTc)} 完整個人專頁">個人專頁 ↗</a>
            </div>
          </div>
        </article>`;
    }).join("");

    grid.querySelectorAll(".muse-card").forEach((card) => {
      const openDossier = () => {
        const idx = DATA.members.findIndex((m) => m.id === card.getAttribute("data-member-id"));
        if (idx >= 0) openMemberModal(idx);
      };
      card.querySelector(".muse-card__profile-link")?.addEventListener("click", (e) => e.stopPropagation());
      card.addEventListener("click", (e) => { if (!e.target?.closest?.(".muse-card__profile-link")) openDossier(); });
      card.addEventListener("keydown", (e) => { if (e.target === card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openDossier(); } });
    });
    renderBiasIndicator();
  }

  function initMusesFilters() {
    const container = document.getElementById("muses-filters");
    if (!container) return;
    const buttons = [{ id: "all", label: "ALL · 全體六位" }, ...DATA.members.map((m) => ({ id: m.id, label: m.nameEn.split(" ").pop() }))];
    container.innerHTML = buttons.map((b) =>
      `<button type="button" class="filter-tab ${b.id === state.activeMemberFilter ? "is-active" : ""}" data-filter="${b.id}" role="tab" aria-selected="${b.id === state.activeMemberFilter}">${escapeHtml(b.label)}</button>`).join("");
    container.querySelectorAll(".filter-tab").forEach((btn) => btn.addEventListener("click", () => {
      state.activeMemberFilter = btn.getAttribute("data-filter");
      container.querySelectorAll(".filter-tab").forEach((el) => {
        const active = el === btn;
        el.classList.toggle("is-active", active);
        el.setAttribute("aria-selected", String(active));
      });
      renderMusesGrid();
    }));
  }

  function renderMemberModal(index) {
    const m = DATA.members[index];
    const visual = document.getElementById("dossier-visual");
    const body = document.getElementById("dossier-body");
    if (!m || !visual || !body) return;
    const isBias = state.biasId === m.id;
    visual.style.setProperty("--plate-bg", m.plateBg);
    visual.style.setProperty("--plate-accent", m.plateAccent);
    visual.style.setProperty("--photo-pos", m.photoPosition || "center 18%");

    visual.innerHTML = `
      <div class="dossier__photo-frame">
        <div class="dossier__photo-wrap"><img src="${escapeHtml(m.photo)}" alt="${escapeHtml(m.photoAlt)}" decoding="async" /></div>
        <div class="dossier__photo-caption">
          <div><div class="dossier__french-caption">${escapeHtml(m.frenchTitle)}</div><div class="dossier__credit">${escapeHtml(m.photoCredit || "Wikimedia Commons (CC BY)")}</div></div>
          <div class="dossier__seal" aria-hidden="true">${m.emblemSvg}</div>
        </div>
      </div>
      <div class="dossier__swatch-row"><span class="dossier__swatch" style="background: ${m.plateAccent};"></span><span>${escapeHtml(m.swatchName)}</span></div>`;

    const meta = (l, v) => `<div><div class="dossier__meta-label">${l}</div><div class="dossier__meta-val">${v}</div></div>`;
    body.innerHTML = `
      <div><div class="kicker">PORTRAIT DOSSIER · ${m.roman} / VI</div><h3 class="dossier__name" id="dossier-title">${escapeHtml(m.nameEn)}</h3><div class="dossier__native">${escapeHtml(m.nameTc)} · ${escapeHtml(m.nameKr)} · ${escapeHtml(m.role)}</div></div>
      <div class="dossier__meta-grid">
        ${meta("生日 Birthday", `${formatBirthdayDisplay(m.birthday)}（${computeBirthdayCountdown(m.birthday)}）`)}
        ${meta("出生地 Birthplace", escapeHtml(m.birthplace))}
        ${meta("官方角色 MINIVE", `${escapeHtml(m.minive)} · ${escapeHtml(m.miniveDesc)}`)}
        ${meta("二專個人曲 Solo Track", escapeHtml(m.soloTrack))}
      </div>
      <p class="dossier__essay">${escapeHtml(m.essay)}</p>
      <div class="dossier__motifs">${m.motifs.map((t) => `<span class="dossier__tag">${escapeHtml(t)}</span>`).join("")}</div>
      <div class="dossier__footer">
        <button type="button" class="${isBias ? "btn-outline" : "btn-primary"}" id="dossier-bias-btn">${isBias ? "★ 已收藏為我的本命 Bias" : "☆ 設為我的本命 Bias"}</button>
        <a href="/members/${m.id}" class="btn-outline dossier__profile-link" id="dossier-profile-link">進入完整個人專頁 →</a>
        <div class="dossier__nav-group">
          <button type="button" class="btn-editorial-sm" id="dossier-prev-btn" aria-label="上一位成員">← PREV</button>
          <button type="button" class="btn-editorial-sm" id="dossier-next-btn" aria-label="下一位成員">NEXT →</button>
        </div>
      </div>`;

    document.getElementById("dossier-bias-btn").addEventListener("click", () => {
      state.biasId = m.id; saveStorage(STORAGE_KEYS.bias, m.id); syncBiasToPass(m);
      renderMusesGrid(); renderMemberModal(index);
      showToast(`已將 ${m.nameTc} (${m.nameEn}) 設為本命，並同步至 DIVE 會員卡`);
    });
    const step = (d) => {
      const next = (index + d + DATA.members.length) % DATA.members.length;
      state.currentModalIndex = next;
      renderMemberModal(next);
    };
    document.getElementById("dossier-prev-btn").addEventListener("click", () => step(-1));
    document.getElementById("dossier-next-btn").addEventListener("click", () => step(1));
  }

  function openMemberModal(index) {
    const backdrop = document.getElementById("member-modal");
    if (!backdrop) return;
    state.currentModalIndex = index;
    renderMemberModal(index);
    backdrop.classList.add("is-open");
    backdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    document.getElementById("dossier-close-btn")?.focus();
  }

  function closeMemberModal() {
    const backdrop = document.getElementById("member-modal");
    if (!backdrop || !backdrop.classList.contains("is-open")) return;
    backdrop.classList.remove("is-open");
    backdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    state.currentModalIndex = -1;
  }

  function initMemberModalEvents() {
    const backdrop = document.getElementById("member-modal");
    if (!backdrop) return;
    document.getElementById("dossier-close-btn")?.addEventListener("click", closeMemberModal);
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeMemberModal(); });
    document.addEventListener("keydown", (e) => {
      if (!backdrop.classList.contains("is-open")) return;
      if (e.key === "Escape") closeMemberModal();
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const next = (state.currentModalIndex + (e.key === "ArrowRight" ? 1 : -1) + DATA.members.length) % DATA.members.length;
        state.currentModalIndex = next;
        renderMemberModal(next);
      }
    });
  }

  function renderTurntable(era) {
    if (!era) return;
    const sleeve = document.getElementById("vinyl-sleeve");
    const disc = document.getElementById("vinyl-disc");
    if (sleeve) sleeve.style.setProperty("--era-color", era.sleeveColor);
    if (disc) { disc.style.setProperty("--era-accent", era.labelAccent); disc.classList.toggle("is-spinning", state.vinylSpinning); }
    const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setText("sleeve-type", era.typeLabel); setText("sleeve-title", era.title); setText("sleeve-year", era.date);

    const linerNotes = document.getElementById("liner-notes");
    if (!linerNotes) return;
    const featured = (DATA.soundtrack || []).find((s) => s.id === era.featuredTrackId);
    const ytUrl = featured ? `https://www.youtube.com/watch?v=${featured.ytId}` : `https://www.youtube.com/results?search_query=${encodeURIComponent(era.youtubeQuery)}`;
    linerNotes.innerHTML = `
      <div class="liner-notes__meta"><span>${escapeHtml(era.typeLabel)}</span><span>RELEASED ${escapeHtml(era.date)}</span><span>${era.tracks.length} TRACKS</span></div>
      <h3 class="liner-notes__title">${escapeHtml(era.title)}</h3>
      <p class="liner-notes__award">✦ ${escapeHtml(era.award)}</p>
      <p class="liner-notes__desc">${escapeHtml(era.concept)}</p>
      <ol class="tracklist" aria-label="${escapeHtml(era.title)} 曲目列表">
        ${era.tracks.map((t, idx) => `
          <li class="tracklist__item">
            <span class="tracklist__left"><span class="tracklist__num">${String(idx + 1).padStart(2, "0")}</span><span>${escapeHtml(t.name)}</span></span>
            <span>${t.titleTrack ? '<span class="tracklist__badge">TITLE</span>' : ""}${t.note ? `<span style="font-size:0.72rem;color:var(--salon-muted);margin-left:0.45rem;">${escapeHtml(t.note)}</span>` : ""}</span>
          </li>`).join("")}
      </ol>
      <div class="liner-notes__actions">
        ${featured ? `<button type="button" class="btn-salon" id="salon-play-official-btn">▶ 立即播放〈${escapeHtml(featured.title)}〉</button>` : ""}
        <a class="btn-salon btn-salon--ghost" href="${ytUrl}" target="_blank" rel="noopener noreferrer">前往 YouTube 原片 ↗</a>
        <button type="button" class="btn-salon btn-salon--ghost" id="toggle-spin-btn">${state.vinylSpinning ? "暫停黑膠旋轉" : "啟動黑膠旋轉"}</button>
      </div>`;

    if (featured) {
      document.getElementById("salon-play-official-btn")?.addEventListener("click", () => {
        state.vinylSpinning = true;
        if (disc) disc.classList.add("is-spinning");
        playSoundtrackById(featured.id, true);
      });
    }
    document.getElementById("toggle-spin-btn")?.addEventListener("click", (e) => {
      state.vinylSpinning = !state.vinylSpinning;
      if (disc) disc.classList.toggle("is-spinning", state.vinylSpinning);
      e.currentTarget.textContent = state.vinylSpinning ? "暫停黑膠旋轉" : "啟動黑膠旋轉";
    });
  }

  function renderEraIndex() {
    const ledger = document.getElementById("era-index");
    if (!ledger) return;
    const filtered = state.activeEraFilter === "all" ? DATA.discography : DATA.discography.filter((a) => a.category === state.activeEraFilter);
    if (!filtered.some((a) => a.id === state.selectedEraId) && filtered.length > 0) state.selectedEraId = filtered[0].id;

    ledger.innerHTML = filtered.map((era) => {
      const selected = era.id === state.selectedEraId;
      const titles = era.tracks.filter((t) => t.titleTrack).map((t) => t.name).join(" / ");
      return `
        <button type="button" class="era-row ${selected ? "is-selected" : ""}" data-era-id="${era.id}" aria-pressed="${selected}">
          <span class="era-row__date">${escapeHtml(era.date.slice(0, 7))}</span>
          <span><div class="era-row__name">${escapeHtml(era.title)}</div><div class="era-row__sub">主打：${escapeHtml(titles)}</div></span>
          <span class="era-row__type">${escapeHtml(era.typeLabel)}</span>
        </button>`;
    }).join("");

    ledger.querySelectorAll(".era-row").forEach((row) => row.addEventListener("click", () => {
      state.selectedEraId = row.getAttribute("data-era-id");
      const era = DATA.discography.find((a) => a.id === state.selectedEraId);
      renderEraIndex(); renderTurntable(era);
      if (era && state.salonAudioOn) playEraChord(era.chord);
    }));
    renderTurntable(DATA.discography.find((a) => a.id === state.selectedEraId));
  }

  function initSalonControls() {
    const tabs = document.querySelectorAll(".salon-tab");
    tabs.forEach((tab) => tab.addEventListener("click", () => {
      state.activeEraFilter = tab.getAttribute("data-era-filter");
      tabs.forEach((t) => { const a = t === tab; t.classList.toggle("is-active", a); t.setAttribute("aria-selected", String(a)); });
      renderEraIndex();
    }));
    const audioBtn = document.getElementById("salon-audio-btn");
    if (audioBtn) {
      audioBtn.addEventListener("click", () => {
        state.salonAudioOn = !state.salonAudioOn;
        audioBtn.classList.toggle("is-playing", state.salonAudioOn);
        audioBtn.setAttribute("aria-pressed", String(state.salonAudioOn));
        audioBtn.innerHTML = state.salonAudioOn ? '<span aria-hidden="true">♪</span> 沙龍和弦音效：已開啟' : '<span aria-hidden="true">♪</span> 開啟沙龍氛圍和弦';
        if (state.salonAudioOn) {
          const activeEra = DATA.discography.find((a) => a.id === state.selectedEraId);
          if (activeEra) playEraChord(activeEra.chord);
          showToast("已開啟沙龍氛圍和弦，切換專輯即可聆聽專屬音色");
        }
      });
    }
    renderEraIndex();
  }

  function renderChronicle() {
    const list = document.getElementById("chronicle-list");
    if (list) list.innerHTML = DATA.chronicle.map((item) => `
      <article class="chronicle__item reveal">
        <div class="chronicle__year">${escapeHtml(item.year)}</div>
        <div><h3 class="chronicle__chapter">${escapeHtml(item.chapter)}</h3><div class="chronicle__sub">${escapeHtml(item.subtitle)}</div></div>
        <p class="chronicle__text">${escapeHtml(item.text)}</p>
      </article>`).join("");
  }

  function switchSanctuaryTab(tabName) {
    state.activeSanctuaryTab = tabName;
    let activeBtn = null;
    document.querySelectorAll(".sanctuary-tab").forEach((btn) => {
      const active = btn.getAttribute("data-sanctuary-tab") === tabName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
      if (active) activeBtn = btn;
    });
    document.querySelectorAll(".sanctuary-panel").forEach((panel) => {
      panel.classList.toggle("is-active", panel.getAttribute("data-sanctuary-panel") === tabName);
    });
    if (activeBtn && window.innerWidth <= 768) {
      try { activeBtn.scrollIntoView({ behavior: "auto", inline: "center", block: "nearest" }); } catch {}
    }
  }

  function drawOracleCard(forceOpen = false) {
    const card = document.getElementById("oracle-card");
    const quoteEl = document.getElementById("oracle-quote");
    if (!card || !quoteEl) return;
    const pickNext = () => {
      let nextIdx = Math.floor(Math.random() * DATA.oracleDeck.length);
      if (nextIdx === state.lastOracleIndex) nextIdx = (nextIdx + 1) % DATA.oracleDeck.length;
      state.lastOracleIndex = nextIdx;
      const item = DATA.oracleDeck[nextIdx];
      const tagEl = document.getElementById("oracle-tag"); if (tagEl) tagEl.textContent = item.tag;
      quoteEl.textContent = `「${item.quote}」`;
      const enEl = document.getElementById("oracle-en"); if (enEl) enEl.textContent = item.en;
      const songEl = document.getElementById("oracle-song"); if (songEl) songEl.textContent = `♪ ${item.song}`;
    };
    if (state.oracleFlipped && !forceOpen) {
      card.classList.remove("is-flipped"); state.oracleFlipped = false;
      setTimeout(() => { pickNext(); card.classList.add("is-flipped"); state.oracleFlipped = true; }, 360);
    } else { pickNext(); card.classList.add("is-flipped"); state.oracleFlipped = true; }
  }

  function initOracle() {
    const card = document.getElementById("oracle-card");
    if (card) {
      card.addEventListener("click", () => drawOracleCard(false));
      card.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); drawOracleCard(false); } });
    }
    document.getElementById("oracle-draw-btn")?.addEventListener("click", () => drawOracleCard(false));
    document.getElementById("oracle-reset-btn")?.addEventListener("click", () => { card?.classList.remove("is-flipped"); state.oracleFlipped = false; });
  }

  function syncBiasToPass(member) {
    if (!member) return;
    state.passConfig.bias = `${member.nameEn} · ${member.nameTc}`;
    saveStorage(STORAGE_KEYS.pass, state.passConfig);
    const select = document.getElementById("pass-bias-input");
    if (select) select.value = state.passConfig.bias;
    renderDivePassPreview();
  }

  function renderDivePassPreview() {
    const card = document.getElementById("dive-pass-preview");
    if (!card) return;
    const cfg = state.passConfig;
    card.className = `dive-pass dive-pass--${cfg.theme || "ivory"}`;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set("pass-holder-preview", cfg.name.trim() || "DIVE · MEMBER");
    set("pass-bias-preview", `BIAS · ${cfg.bias}`);
    set("pass-era-preview", `ERA · ${cfg.era}`);
    set("pass-serial-preview", computeSerialCode(cfg.name, cfg.year));
  }

  function downloadDivePassPng() {
    const cfg = state.passConfig;
    const width = 1200, height = 740;
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const palettes = {
      ivory: { bg: "#FFFDF9", ink: "#171513", muted: "#6F665D", gold: "#B39058", border: "rgba(23, 21, 19, 0.2)" },
      obsidian: { bg: "#171412", ink: "#FAF7F2", muted: "#B4AA9E", gold: "#CFB17F", border: "rgba(207, 177, 127, 0.36)" },
      rose: { bg: "#61202C", ink: "#FAF7F2", muted: "#E4CBD0", gold: "#DFC394", border: "rgba(223, 195, 148, 0.38)" }
    };
    const p = palettes[cfg.theme] || palettes.ivory;
    ctx.fillStyle = p.bg; ctx.fillRect(0, 0, width, height);
    const rad = ctx.createRadialGradient(width * 0.85, height * 0.15, 20, width * 0.85, height * 0.15, 480);
    rad.addColorStop(0, "rgba(199, 167, 115, 0.12)"); rad.addColorStop(1, "rgba(199, 167, 115, 0)");
    ctx.fillStyle = rad; ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = p.border; ctx.lineWidth = 2; ctx.strokeRect(28, 28, width - 56, height - 56);
    ctx.strokeStyle = p.gold; ctx.lineWidth = 1; ctx.strokeRect(42, 42, width - 84, height - 84);

    ctx.fillStyle = p.ink; ctx.font = '500 38px "Cormorant Garamond", Georgia, serif'; ctx.fillText("ATELIER IVE", 84, 126);
    ctx.fillStyle = p.gold; ctx.font = '500 18px "Plus Jakarta Sans", sans-serif'; ctx.textAlign = "right"; ctx.fillText("5TH ANNIVERSARY · DIVE SALON PASS", width - 84, 116);
    ctx.fillStyle = p.muted; ctx.font = '400 16px "Plus Jakarta Sans", sans-serif'; ctx.fillText(`SINCE ${cfg.year || "2021"} · SEOUL / GLOBAL`, width - 84, 144);

    ctx.textAlign = "left"; ctx.fillStyle = p.gold; ctx.font = '500 17px "Plus Jakarta Sans", sans-serif'; ctx.fillText("MEMBER IN RESIDENCE", 84, 305);
    ctx.fillStyle = p.ink; ctx.font = '400 68px "Cormorant Garamond", "Noto Serif TC", Georgia, serif';
    ctx.fillText((cfg.name || "DIVE · MEMBER").trim().slice(0, 26), 84, 386);
    ctx.fillStyle = p.muted; ctx.font = '400 22px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
    ctx.fillText(`BIAS — ${cfg.bias}`, 84, 444); ctx.fillText(`SIGNATURE ERA — ${cfg.era}`, 84, 482);

    ctx.save(); ctx.translate(width - 175, 360); ctx.strokeStyle = p.gold; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, 64, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -46); ctx.lineTo(10, -10); ctx.lineTo(46, 0); ctx.lineTo(10, 10); ctx.lineTo(0, 46); ctx.lineTo(-10, 10); ctx.lineTo(-46, 0); ctx.lineTo(-10, -10); ctx.closePath(); ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = p.border; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(84, height - 140); ctx.lineTo(width - 84, height - 140); ctx.stroke();
    ctx.fillStyle = p.muted; ctx.font = '400 17px "Plus Jakarta Sans", sans-serif'; ctx.textAlign = "left"; ctx.fillText("DIVE INTO IVE · EST. 2021.12.01", 84, height - 92);
    ctx.fillStyle = p.gold; ctx.font = 'italic 26px "Cormorant Garamond", Georgia, serif'; ctx.textAlign = "right";
    ctx.fillText(computeSerialCode(cfg.name, cfg.year), width - 84, height - 90);

    const link = document.createElement("a");
    link.download = "ATELIER-IVE-DIVE-PASS.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
    showToast("已匯出專屬 ATELIER IVE DIVE 收藏卡 (PNG)");
  }

  function initPassStudio() {
    document.getElementById("pass-form")?.addEventListener("submit", (e) => e.preventDefault());
    const nameInput = document.getElementById("pass-name-input");
    const biasSelect = document.getElementById("pass-bias-input");
    const eraSelect = document.getElementById("pass-era-input");
    const yearSelect = document.getElementById("pass-year-input");
    const themeSelect = document.getElementById("pass-theme-input");

    if (biasSelect) biasSelect.innerHTML = ["OT6 · ALL MUSES", ...DATA.members.map((m) => `${m.nameEn} · ${m.nameTc}`)]
      .map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join("");
    if (eraSelect) eraSelect.innerHTML = DATA.discography.map((a) => `${a.title} (${a.year})`)
      .map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join("");

    if (nameInput) nameInput.value = state.passConfig.name;
    if (biasSelect) biasSelect.value = state.passConfig.bias;
    if (eraSelect) eraSelect.value = state.passConfig.era;
    if (yearSelect) yearSelect.value = state.passConfig.year;
    if (themeSelect) themeSelect.value = state.passConfig.theme;

    const updatePass = () => {
      state.passConfig = {
        name: nameInput ? nameInput.value : state.passConfig.name,
        bias: biasSelect ? biasSelect.value : state.passConfig.bias,
        era: eraSelect ? eraSelect.value : state.passConfig.era,
        year: yearSelect ? yearSelect.value : state.passConfig.year,
        theme: themeSelect ? themeSelect.value : state.passConfig.theme
      };
      saveStorage(STORAGE_KEYS.pass, state.passConfig);
      renderDivePassPreview();
    };
    [nameInput, biasSelect, eraSelect, yearSelect, themeSelect].forEach((el) => {
      if (el) { el.addEventListener("input", updatePass); el.addEventListener("change", updatePass); }
    });
    document.getElementById("pass-download-btn")?.addEventListener("click", downloadDivePassPng);
    renderDivePassPreview();
  }

  let revealObserver = null;
  function observeRevealElements(root = document) {
    const scope = root && typeof root.querySelectorAll === "function" ? root : document;
    const items = Array.from(scope.querySelectorAll(".reveal:not(.is-visible)"));
    if (typeof Element !== "undefined" && scope instanceof Element && scope.classList.contains("reveal") && !scope.classList.contains("is-visible")) items.unshift(scope);
    if (!items.length) return;
    if (!("IntersectionObserver" in window)) return items.forEach((el) => el.classList.add("is-visible"));
    if (!revealObserver) {
      revealObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
            entry.target.classList.add("is-visible");
            revealObserver.unobserve(entry.target);
          }
        });
      }, { threshold: 0.04, rootMargin: "0px 0px -10px 0px" });
    }
    items.forEach((el) => revealObserver.observe(el));
  }

  const radioState = {
    trackIndex: 0, volume: 55, muted: false, isPlaying: false, expanded: false,
    source: "youtube", spotifyLoaded: false, ytApiReady: false, ytPlayerReady: false, pendingPlay: false
  };
  let ytPlayer = null;
  const getCurrentTrack = () => (DATA.soundtrack || [])[radioState.trackIndex] || (DATA.soundtrack || [])[0];
  const syncYtVolume = (target = ytPlayer) => {
    try {
      if (!target) return;
      if (radioState.muted) target.mute();
      else { target.unMute(); target.setVolume(radioState.volume); }
    } catch {}
  };

  function updateRadioUI() {
    const track = getCurrentTrack();
    if (!track) return;
    const dock = document.getElementById("atelier-radio");
    if (dock) { dock.classList.toggle("is-playing", radioState.isPlaying); dock.classList.toggle("is-expanded", radioState.expanded); }
    const kicker = document.getElementById("radio-status-kicker");
    if (kicker) {
      kicker.textContent = radioState.source === "spotify" ? "SPOTIFY · IVE OFFICIAL"
        : radioState.isPlaying ? "NOW PLAYING · OFFICIAL"
        : radioState.pendingPlay ? "LOADING · 請稍候…" : "ATELIER RADIO · 點擊播放";
    }
    const title = document.getElementById("radio-track-title"); if (title) title.textContent = `${track.title} · ${track.year}`;
    const playBtn = document.getElementById("radio-play-btn");
    if (playBtn) { playBtn.textContent = radioState.isPlaying ? "⏸" : "▶"; playBtn.setAttribute("aria-label", radioState.isPlaying ? "暫停背景音樂" : "播放背景音樂"); }
    const extLink = document.getElementById("radio-yt-ext-link"); if (extLink) extLink.href = `https://www.youtube.com/watch?v=${track.ytId}`;
    const muteBtn = document.getElementById("radio-mute-btn"); if (muteBtn) muteBtn.textContent = radioState.muted || radioState.volume === 0 ? "🔇" : "🔊";
    const volSlider = document.getElementById("radio-volume-slider"); if (volSlider && Number(volSlider.value) !== radioState.volume) volSlider.value = String(radioState.volume);
    const mastheadBtn = document.getElementById("masthead-bgm-btn");
    if (mastheadBtn) { mastheadBtn.classList.toggle("is-playing", radioState.isPlaying); mastheadBtn.setAttribute("aria-pressed", String(radioState.isPlaying)); }
    const mastheadLabel = document.getElementById("masthead-bgm-label"); if (mastheadLabel) mastheadLabel.textContent = radioState.isPlaying ? track.title : "BGM";
    document.getElementById("radio-playlist")?.querySelectorAll(".radio-track").forEach((btn, idx) => {
      const cur = idx === radioState.trackIndex;
      btn.classList.toggle("is-current", cur); btn.setAttribute("aria-current", cur ? "true" : "false");
    });
  }

  function setRadioExpanded(expanded) {
    radioState.expanded = Boolean(expanded);
    document.getElementById("radio-drawer")?.setAttribute("aria-hidden", String(!radioState.expanded));
    const toggleBtn = document.getElementById("radio-toggle-drawer-btn");
    if (toggleBtn) { toggleBtn.setAttribute("aria-expanded", String(radioState.expanded)); toggleBtn.textContent = radioState.expanded ? "收合 ▾" : "歌單 ▴"; }
    updateRadioUI();
  }

  function switchRadioSource(source) {
    radioState.source = source;
    document.querySelectorAll(".radio-source-tab").forEach((tab) => {
      const active = tab.getAttribute("data-radio-source") === source;
      tab.classList.toggle("is-active", active); tab.setAttribute("aria-selected", String(active));
    });
    document.getElementById("radio-pane-youtube")?.classList.toggle("radio-pane--hidden", source !== "youtube");
    document.getElementById("radio-pane-spotify")?.classList.toggle("radio-pane--hidden", source !== "spotify");
    if (source === "spotify") {
      if (ytPlayer && radioState.ytPlayerReady && radioState.isPlaying) try { ytPlayer.pauseVideo(); } catch {}
      if (!radioState.spotifyLoaded) {
        const wrap = document.getElementById("radio-spotify-wrap");
        if (wrap && DATA.spotifyArtistId) {
          wrap.innerHTML = `<iframe title="IVE Official Spotify Player" src="https://open.spotify.com/embed/artist/${encodeURIComponent(DATA.spotifyArtistId)}?utm_source=generator&theme=0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>`;
          radioState.spotifyLoaded = true;
        }
      }
    }
    updateRadioUI();
  }

  function loadYouTubeApi() {
    if (window.YT?.Player) { radioState.ytApiReady = true; return; }
    if (document.getElementById("yt-iframe-api-script")) return;
    const tag = document.createElement("script");
    tag.id = "yt-iframe-api-script"; tag.src = "https://www.youtube.com/iframe_api"; tag.async = true;
    document.head.appendChild(tag);
  }

  function createOrLoadYouTubePlayer(autoplay) {
    const track = getCurrentTrack();
    if (!track) return;
    document.getElementById("radio-yt-placeholder")?.classList.add("is-hidden");
    if (ytPlayer && radioState.ytPlayerReady) {
      try { ytPlayer.loadVideoById(track.ytId); syncYtVolume(); if (autoplay) ytPlayer.playVideo(); } catch {}
      return;
    }
    if (!window.YT?.Player) { radioState.pendingPlay = Boolean(autoplay); loadYouTubeApi(); return updateRadioUI(); }
    if (ytPlayer) return;
    radioState.pendingPlay = Boolean(autoplay);
    const origin = window.location && /^https?:/.test(window.location.origin) ? window.location.origin : undefined;
    ytPlayer = new window.YT.Player("yt-bgm-player", {
      videoId: track.ytId,
      playerVars: { autoplay: autoplay ? 1 : 0, playsinline: 1, rel: 0, modestbranding: 1, controls: 1, ...(origin ? { origin } : {}) },
      events: {
        onReady: (e) => {
          radioState.ytPlayerReady = true;
          try { syncYtVolume(e.target); if (radioState.pendingPlay) e.target.playVideo(); } catch {}
          updateRadioUI();
        },
        onStateChange: (e) => {
          const S_YT = window.YT?.PlayerState;
          if (!S_YT) return;
          if (e.data === S_YT.PLAYING) { radioState.isPlaying = true; radioState.pendingPlay = false; updateRadioUI(); }
          else if (e.data === S_YT.PAUSED) { radioState.isPlaying = false; radioState.pendingPlay = false; updateRadioUI(); }
          else if (e.data === S_YT.ENDED) { radioState.isPlaying = false; selectAndPlayTrack((radioState.trackIndex + 1) % DATA.soundtrack.length); }
        },
        onError: () => {
          radioState.isPlaying = false; radioState.pendingPlay = false; updateRadioUI();
          showToast("目前環境受 YouTube 內嵌限制，可切換至「Spotify 官方歌單」或點擊原片聆聽");
        }
      }
    });
  }

  function selectAndPlayTrack(index) {
    const list = DATA.soundtrack || [];
    if (!list.length) return;
    radioState.trackIndex = ((index % list.length) + list.length) % list.length;
    saveStorage(RADIO_STORAGE_KEY, { trackIndex: radioState.trackIndex, volume: radioState.volume });
    if (radioState.source !== "youtube") switchRadioSource("youtube");
    radioState.pendingPlay = true; createOrLoadYouTubePlayer(true); updateRadioUI();
  }

  function playSoundtrackById(trackId, openToast) {
    const list = DATA.soundtrack || [];
    const idx = list.findIndex((t) => t.id === trackId);
    if (idx < 0) return;
    selectAndPlayTrack(idx);
    if (openToast) showToast(`正在播放 IVE 官方歌曲：${list[idx].title}`);
  }

  function toggleRadioPlayback() {
    if (radioState.source === "spotify") return setRadioExpanded(!radioState.expanded);
    if (!ytPlayer || !radioState.ytPlayerReady) {
      selectAndPlayTrack(radioState.trackIndex);
      return showToast(`開始播放 IVE 官方背景音樂：${getCurrentTrack().title}`);
    }
    try { radioState.isPlaying ? ytPlayer.pauseVideo() : ytPlayer.playVideo(); } catch { selectAndPlayTrack(radioState.trackIndex); }
  }

  function initAtelierRadio() {
    if (!DATA.soundtrack?.length) return;
    const saved = loadStorage(RADIO_STORAGE_KEY, null);
    if (saved) {
      if (typeof saved.trackIndex === "number" && saved.trackIndex >= 0 && saved.trackIndex < DATA.soundtrack.length) radioState.trackIndex = saved.trackIndex;
      if (typeof saved.volume === "number" && saved.volume >= 0 && saved.volume <= 100) radioState.volume = saved.volume;
    }
    const listEl = document.getElementById("radio-playlist");
    if (listEl) {
      listEl.innerHTML = DATA.soundtrack.map((t, idx) => `
        <li><button type="button" class="radio-track ${idx === radioState.trackIndex ? "is-current" : ""}" data-track-index="${idx}">
          <span class="radio-track__left"><span class="radio-track__idx">${String(idx + 1).padStart(2, "0")}</span><span class="radio-track__name">${escapeHtml(t.title)}</span></span>
          <span class="radio-track__year">${escapeHtml(t.year)}</span>
        </button></li>`).join("");
      listEl.querySelectorAll(".radio-track").forEach((btn) => btn.addEventListener("click", () => selectAndPlayTrack(Number(btn.getAttribute("data-track-index")))));
    }

    const prevCb = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevCb === "function") prevCb();
      radioState.ytApiReady = true;
      if (radioState.pendingPlay && !ytPlayer) createOrLoadYouTubePlayer(true);
    };
    loadYouTubeApi();

    document.getElementById("radio-play-btn")?.addEventListener("click", toggleRadioPlayback);
    document.getElementById("masthead-bgm-btn")?.addEventListener("click", toggleRadioPlayback);
    document.getElementById("radio-prev-btn")?.addEventListener("click", () => selectAndPlayTrack(radioState.trackIndex - 1));
    document.getElementById("radio-next-btn")?.addEventListener("click", () => selectAndPlayTrack(radioState.trackIndex + 1));
    document.getElementById("radio-toggle-drawer-btn")?.addEventListener("click", () => setRadioExpanded(!radioState.expanded));
    document.getElementById("radio-close-btn")?.addEventListener("click", () => setRadioExpanded(false));
    document.querySelectorAll(".radio-source-tab").forEach((t) => t.addEventListener("click", () => switchRadioSource(t.getAttribute("data-radio-source"))));
    document.getElementById("radio-mute-btn")?.addEventListener("click", () => {
      radioState.muted = !radioState.muted;
      if (ytPlayer && radioState.ytPlayerReady) syncYtVolume();
      updateRadioUI();
    });
    const volSlider = document.getElementById("radio-volume-slider");
    if (volSlider) {
      volSlider.value = String(radioState.volume);
      volSlider.addEventListener("input", () => {
        radioState.volume = Number(volSlider.value);
        radioState.muted = radioState.volume === 0;
        saveStorage(RADIO_STORAGE_KEY, { trackIndex: radioState.trackIndex, volume: radioState.volume });
        if (ytPlayer && radioState.ytPlayerReady) syncYtVolume();
        updateRadioUI();
      });
    }
    updateRadioUI();
  }

  function selectEraById(eraId, shouldScroll = false) {
    const era = DATA.discography.find((a) => a.id === eraId);
    if (!era) return;
    if (state.activeEraFilter !== "all" && era.category !== state.activeEraFilter) {
      state.activeEraFilter = "all";
      document.querySelectorAll(".salon-tab").forEach((t) => {
        const active = t.getAttribute("data-era-filter") === "all";
        t.classList.toggle("is-active", active); t.setAttribute("aria-selected", String(active));
      });
    }
    state.selectedEraId = era.id;
    renderEraIndex(); renderTurntable(era);
    if (state.salonAudioOn) playEraChord(era.chord);
    if (shouldScroll) document.getElementById("salon")?.scrollIntoView({ behavior: "smooth" });
  }

  function applyQuizResultToPass(payload) {
    const { memberId, eraId, theme } = payload || {};
    const member = DATA.members.find((m) => m.id === memberId);
    const era = DATA.discography.find((a) => a.id === eraId);
    if (member) state.passConfig.bias = `${member.nameEn} · ${member.nameTc}`;
    if (era) state.passConfig.era = `${era.title} (${era.year})`;
    if (theme && ["ivory", "obsidian", "rose"].includes(theme)) state.passConfig.theme = theme;
    saveStorage(STORAGE_KEYS.pass, state.passConfig);
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    setVal("pass-bias-input", state.passConfig.bias);
    setVal("pass-era-input", state.passConfig.era);
    setVal("pass-theme-input", state.passConfig.theme);
    renderDivePassPreview(); switchSanctuaryTab("pass");
    const parts = [member?.nameTc, era?.title].filter(Boolean);
    showToast(parts.length ? `已將靈魂測驗結果（${parts.join(" · ")}）套用至 DIVE 會員卡` : "已將靈魂測驗結果套用至 DIVE 會員卡");
  }

  function boot() {
    initHeaderAndProgress(); initMusesFilters(); renderMusesGrid(); initMemberModalEvents();
    initSalonControls(); renderChronicle();
    document.querySelectorAll(".sanctuary-tab").forEach((b) => b.addEventListener("click", () => switchSanctuaryTab(b.getAttribute("data-sanctuary-tab"))));
    initOracle(); initPassStudio(); initAtelierRadio(); observeRevealElements(document);
  }

  window.ATELIER_API = { showToast, escapeHtml, playSoundtrackById, switchSanctuaryTab, drawOracleCard, setRadioExpanded, selectEraById, applyQuizResultToPass, observeRevealElements };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
