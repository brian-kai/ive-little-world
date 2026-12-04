/* ==========================================================================
   ATELIER IVE — Interactive Editorial Magazine Engine
   Pure Vanilla JS · Zero Dependencies · Accessible & Responsive
   ========================================================================== */

(function () {
  "use strict";

  const DATA = window.ATELIER_DATA;
  if (!DATA) return;

  const STORAGE_KEYS = {
    bias: "atelier_ive_bias_v1",
    letters: "atelier_ive_letters_v1",
    liked: "atelier_ive_liked_v1",
    pass: "atelier_ive_pass_v1"
  };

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
    letterFilter: "all",
    userLetters: loadStorage(STORAGE_KEYS.letters, []),
    likedIds: loadStorage(STORAGE_KEYS.liked, []),
    passConfig: loadStorage(STORAGE_KEYS.pass, {
      name: "DIVE · BRIAN",
      bias: "OT6 · ALL MUSES",
      era: "REVIVE+ (2026)",
      year: "2021",
      theme: "ivory"
    })
  };

  let audioCtx = null;
  let toastTimer = null;

  /* --------------------------------------------------------------------------
     Utilities
     -------------------------------------------------------------------------- */

  function loadStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message) {
    const toast = document.getElementById("atelier-toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("is-visible");
    }, 2800);
  }

  function computeDaysSinceDebut() {
    const debut = new Date(`${DATA.debutDate}T00:00:00+09:00`);
    const now = new Date();
    const diffMs = now.getTime() - debut.getTime();
    const days = Math.max(1, Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1);
    return days;
  }

  function computeBirthdayCountdown(isoDate) {
    const [, mStr, dStr] = isoDate.split("-");
    const month = Number(mStr) - 1;
    const day = Number(dStr);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let next = new Date(now.getFullYear(), month, day);
    if (next < today) {
      next = new Date(now.getFullYear() + 1, month, day);
    }
    const diffDays = Math.round((next - today) / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return "今日壽星 · Happy Birthday";
    return `距離生日 ${diffDays} 天`;
  }

  function formatBirthdayDisplay(isoDate) {
    const [y, m, d] = isoDate.split("-");
    return `${y}.${m}.${d}`;
  }

  function computeSerialCode(name, year) {
    const seed = `${name || "DIVE"}-${year || "2021"}`;
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) {
      hash = (hash * 31 + seed.charCodeAt(i)) % 9000;
    }
    const num = String(1000 + Math.abs(hash)).slice(0, 4);
    return `NO. IVE-${year || "2021"}-${num}`;
  }

  /* --------------------------------------------------------------------------
     Ambient Web Audio Synthesizer (Soft Salon Harp / Celesta Chord)
     -------------------------------------------------------------------------- */

  function playEraChord(frequencies) {
    if (!state.salonAudioOn || !frequencies || !frequencies.length) return;
    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      if (!audioCtx) {
        audioCtx = new AudioContextCtor();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume();
      }

      const now = audioCtx.currentTime;
      const master = audioCtx.createGain();
      master.gain.setValueAtTime(0.11, now);
      master.connect(audioCtx.destination);

      frequencies.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const overtone = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        osc.type = "sine";
        overtone.type = "triangle";
        osc.frequency.setValueAtTime(freq, now);
        overtone.frequency.setValueAtTime(freq * 2, now);

        const overtoneGain = audioCtx.createGain();
        overtoneGain.gain.setValueAtTime(0.12, now);

        const start = now + idx * 0.095;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.26 / frequencies.length, start + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 2.4);

        osc.connect(gain);
        overtone.connect(overtoneGain);
        overtoneGain.connect(gain);
        gain.connect(master);

        osc.start(start);
        overtone.start(start);
        osc.stop(start + 2.5);
        overtone.stop(start + 2.5);
      });
    } catch {
      // Gracefully skip if browser blocks Web Audio
    }
  }

  /* --------------------------------------------------------------------------
     Masthead, Folio Counter & Scroll Behavior
     -------------------------------------------------------------------------- */

  function initHeaderAndProgress() {
    const days = computeDaysSinceDebut();
    const folioCounter = document.getElementById("debut-day-counter");
    if (folioCounter) {
      folioCounter.textContent = `D+${days.toLocaleString("en-US")} WITH DIVE`;
    }
    const statDays = document.getElementById("stat-days-count");
    if (statDays) {
      statDays.textContent = `D+${days.toLocaleString("en-US")}`;
    }

    const masthead = document.getElementById("masthead");
    const progressBar = document.getElementById("reading-progress");
    const navLinks = Array.from(document.querySelectorAll(".masthead__link"));
    const sections = navLinks
      .map((link) => document.querySelector(link.getAttribute("href")))
      .filter(Boolean);

    function onScroll() {
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const docHeight =
        document.documentElement.scrollHeight - document.documentElement.clientHeight;
      const ratio = docHeight > 0 ? Math.min(100, (scrollTop / docHeight) * 100) : 0;

      if (progressBar) {
        progressBar.style.width = `${ratio}%`;
      }
      if (masthead) {
        masthead.classList.toggle("is-scrolled", scrollTop > 24);
      }

      let currentId = "";
      for (const sec of sections) {
        const rect = sec.getBoundingClientRect();
        if (rect.top <= 140) {
          currentId = `#${sec.id}`;
        }
      }
      navLinks.forEach((link) => {
        link.classList.toggle("is-active", link.getAttribute("href") === currentId);
      });
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    // Mobile Menu
    const toggle = document.getElementById("mobile-menu-toggle");
    const mobileNav = document.getElementById("mobile-nav");
    if (toggle && mobileNav) {
      toggle.addEventListener("click", () => {
        const isOpen = mobileNav.classList.toggle("is-open");
        toggle.setAttribute("aria-expanded", String(isOpen));
      });
      mobileNav.querySelectorAll("a").forEach((anchor) => {
        anchor.addEventListener("click", () => {
          mobileNav.classList.remove("is-open");
          toggle.setAttribute("aria-expanded", "false");
        });
      });
    }

    // Masthead Quick Oracle CTA
    const quickOracleBtn = document.getElementById("masthead-oracle-btn");
    const heroOracleBtn = document.getElementById("hero-oracle-btn");
    [quickOracleBtn, heroOracleBtn].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", () => {
        switchSanctuaryTab("oracle");
        const sec = document.getElementById("sanctuary");
        if (sec) sec.scrollIntoView({ behavior: "smooth" });
        setTimeout(() => drawOracleCard(true), 420);
      });
    });

    // Hero TOC Soul Quiz Link
    const heroTocQuizLink = document.getElementById("hero-toc-quiz-link");
    if (heroTocQuizLink) {
      heroTocQuizLink.addEventListener("click", (e) => {
        e.preventDefault();
        switchSanctuaryTab("quiz");
        const sec = document.getElementById("sanctuary");
        if (sec) sec.scrollIntoView({ behavior: "smooth" });
      });
    }
  }

  /* --------------------------------------------------------------------------
     Section I: Les Six Muses Lookbook & Book-Spread Dossier Modal
     -------------------------------------------------------------------------- */

  function renderBiasIndicator() {
    const label = document.getElementById("bias-indicator-text");
    const dot = document.getElementById("bias-indicator-dot");
    if (!label) return;
    const member = DATA.members.find((m) => m.id === state.biasId);
    if (member) {
      label.textContent = `我的本命 Bias：${member.nameTc} (${member.nameEn})`;
      if (dot) dot.style.backgroundColor = member.plateAccent;
    } else {
      label.textContent = "我的本命 Bias：OT6 全團珍藏";
      if (dot) dot.style.backgroundColor = "#b39058";
    }
  }

  function renderMusesGrid() {
    const grid = document.getElementById("muses-grid");
    if (!grid) return;

    const list =
      state.activeMemberFilter === "all"
        ? DATA.members
        : DATA.members.filter((m) => m.id === state.activeMemberFilter);

    grid.innerHTML = list
      .map((m) => {
        const isBias = state.biasId === m.id;
        return `
          <button
            type="button"
            class="muse-card ${isBias ? "is-bias" : ""}"
            data-member-id="${m.id}"
            aria-label="閱讀 ${escapeHtml(m.nameTc)} ${escapeHtml(m.nameEn)} 人物誌"
          >
            <div
              class="muse-card__plate"
              style="--plate-bg: ${m.plateBg}; --plate-accent: ${m.plateAccent}; --photo-pos: ${m.photoPosition || "center 18%"};"
            >
              <img
                class="muse-card__photo"
                src="${escapeHtml(m.photo)}"
                alt="${escapeHtml(m.photoAlt)}"
                loading="lazy"
                decoding="async"
              />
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
              <div class="muse-card__names">
                <h3 class="muse-card__en">${escapeHtml(m.nameEn)}</h3>
                <span class="muse-card__kr">${escapeHtml(m.nameTc)} · ${escapeHtml(m.nameKr)}</span>
              </div>
              <p class="muse-card__role">${escapeHtml(m.roleTc)}</p>
              <div class="muse-card__cta">
                <span>OPEN DOSSIER · 展開人物誌</span>
                <span aria-hidden="true">→</span>
              </div>
            </div>
          </button>
        `;
      })
      .join("");

    grid.querySelectorAll(".muse-card").forEach((card) => {
      card.addEventListener("click", () => {
        const id = card.getAttribute("data-member-id");
        const index = DATA.members.findIndex((m) => m.id === id);
        if (index >= 0) openMemberModal(index);
      });
    });

    renderBiasIndicator();
  }

  function initMusesFilters() {
    const container = document.getElementById("muses-filters");
    if (!container) return;

    const buttons = [
      { id: "all", label: "ALL · 全體六位" },
      ...DATA.members.map((m) => ({ id: m.id, label: m.nameEn.split(" ").pop() }))
    ];

    container.innerHTML = buttons
      .map(
        (btn) => `
        <button
          type="button"
          class="filter-tab ${btn.id === state.activeMemberFilter ? "is-active" : ""}"
          data-filter="${btn.id}"
          role="tab"
          aria-selected="${btn.id === state.activeMemberFilter}"
        >${escapeHtml(btn.label)}</button>`
      )
      .join("");

    container.querySelectorAll(".filter-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeMemberFilter = btn.getAttribute("data-filter");
        container.querySelectorAll(".filter-tab").forEach((el) => {
          const active = el === btn;
          el.classList.toggle("is-active", active);
          el.setAttribute("aria-selected", String(active));
        });
        renderMusesGrid();
      });
    });
  }

  function renderMemberModal(index) {
    const m = DATA.members[index];
    if (!m) return;

    const isBias = state.biasId === m.id;
    const visual = document.getElementById("dossier-visual");
    const body = document.getElementById("dossier-body");
    if (!visual || !body) return;

    visual.style.setProperty("--plate-bg", m.plateBg);
    visual.style.setProperty("--plate-accent", m.plateAccent);
    visual.style.setProperty("--photo-pos", m.photoPosition || "center 18%");

    visual.innerHTML = `
      <div class="dossier__photo-frame">
        <div class="dossier__photo-wrap">
          <img
            src="${escapeHtml(m.photo)}"
            alt="${escapeHtml(m.photoAlt)}"
            decoding="async"
          />
        </div>
        <div class="dossier__photo-caption">
          <div>
            <div class="dossier__french-caption">${escapeHtml(m.frenchTitle)}</div>
            <div class="dossier__credit">${escapeHtml(m.photoCredit || "Wikimedia Commons (CC BY)")}</div>
          </div>
          <div class="dossier__seal" aria-hidden="true">${m.emblemSvg}</div>
        </div>
      </div>
      <div class="dossier__swatch-row">
        <span class="dossier__swatch" style="background: ${m.plateAccent};"></span>
        <span>${escapeHtml(m.swatchName)}</span>
      </div>
    `;

    body.innerHTML = `
      <div>
        <div class="kicker">PORTRAIT DOSSIER · ${m.roman} / VI</div>
        <h3 class="dossier__name" id="dossier-title">${escapeHtml(m.nameEn)}</h3>
        <div class="dossier__native">${escapeHtml(m.nameTc)} · ${escapeHtml(m.nameKr)} · ${escapeHtml(m.role)}</div>
      </div>

      <div class="dossier__meta-grid">
        <div>
          <div class="dossier__meta-label">生日 Birthday</div>
          <div class="dossier__meta-val">${formatBirthdayDisplay(m.birthday)}（${computeBirthdayCountdown(m.birthday)}）</div>
        </div>
        <div>
          <div class="dossier__meta-label">出生地 Birthplace</div>
          <div class="dossier__meta-val">${escapeHtml(m.birthplace)}</div>
        </div>
        <div>
          <div class="dossier__meta-label">官方角色 MINIVE</div>
          <div class="dossier__meta-val">${escapeHtml(m.minive)} · ${escapeHtml(m.miniveDesc)}</div>
        </div>
        <div>
          <div class="dossier__meta-label">二專個人曲 Solo Track</div>
          <div class="dossier__meta-val">${escapeHtml(m.soloTrack)}</div>
        </div>
      </div>

      <p class="dossier__essay">${escapeHtml(m.essay)}</p>

      <div class="dossier__motifs">
        ${m.motifs.map((tag) => `<span class="dossier__tag">${escapeHtml(tag)}</span>`).join("")}
      </div>

      <div class="dossier__footer">
        <button type="button" class="${isBias ? "btn-outline" : "btn-primary"}" id="dossier-bias-btn">
          ${isBias ? "★ 已收藏為我的本命 Bias" : "☆ 設為我的本命 Bias"}
        </button>
        <div class="dossier__nav-group">
          <button type="button" class="btn-editorial-sm" id="dossier-prev-btn" aria-label="上一位成員">← PREV</button>
          <button type="button" class="btn-editorial-sm" id="dossier-next-btn" aria-label="下一位成員">NEXT →</button>
        </div>
      </div>
    `;

    document.getElementById("dossier-bias-btn").addEventListener("click", () => {
      state.biasId = m.id;
      saveStorage(STORAGE_KEYS.bias, m.id);
      syncBiasToPass(m);
      renderMusesGrid();
      renderMemberModal(index);
      showToast(`已將 ${m.nameTc} (${m.nameEn}) 設為本命，並同步至 DIVE 會員卡`);
    });

    document.getElementById("dossier-prev-btn").addEventListener("click", () => {
      const prev = (index - 1 + DATA.members.length) % DATA.members.length;
      state.currentModalIndex = prev;
      renderMemberModal(prev);
    });

    document.getElementById("dossier-next-btn").addEventListener("click", () => {
      const next = (index + 1) % DATA.members.length;
      state.currentModalIndex = next;
      renderMemberModal(next);
    });
  }

  function openMemberModal(index) {
    const backdrop = document.getElementById("member-modal");
    if (!backdrop) return;
    state.currentModalIndex = index;
    renderMemberModal(index);
    backdrop.classList.add("is-open");
    backdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    const closeBtn = document.getElementById("dossier-close-btn");
    if (closeBtn) closeBtn.focus();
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
    const closeBtn = document.getElementById("dossier-close-btn");
    if (!backdrop) return;

    if (closeBtn) closeBtn.addEventListener("click", closeMemberModal);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeMemberModal();
    });

    document.addEventListener("keydown", (e) => {
      if (!backdrop.classList.contains("is-open")) return;
      if (e.key === "Escape") {
        closeMemberModal();
      } else if (e.key === "ArrowLeft") {
        const prev =
          (state.currentModalIndex - 1 + DATA.members.length) % DATA.members.length;
        state.currentModalIndex = prev;
        renderMemberModal(prev);
      } else if (e.key === "ArrowRight") {
        const next = (state.currentModalIndex + 1) % DATA.members.length;
        state.currentModalIndex = next;
        renderMemberModal(next);
      }
    });
  }

  /* --------------------------------------------------------------------------
     Section II: Salon de Vinyle (Discography Listening Room)
     -------------------------------------------------------------------------- */

  function renderTurntable(era) {
    if (!era) return;
    const sleeve = document.getElementById("vinyl-sleeve");
    const disc = document.getElementById("vinyl-disc");
    const sleeveTop = document.getElementById("sleeve-type");
    const sleeveTitle = document.getElementById("sleeve-title");
    const sleeveYear = document.getElementById("sleeve-year");
    const linerNotes = document.getElementById("liner-notes");

    if (sleeve) sleeve.style.setProperty("--era-color", era.sleeveColor);
    if (disc) {
      disc.style.setProperty("--era-accent", era.labelAccent);
      disc.classList.toggle("is-spinning", state.vinylSpinning);
    }
    if (sleeveTop) sleeveTop.textContent = era.typeLabel;
    if (sleeveTitle) sleeveTitle.textContent = era.title;
    if (sleeveYear) sleeveYear.textContent = era.date;

    if (linerNotes) {
      const featuredTrack = (DATA.soundtrack || []).find((s) => s.id === era.featuredTrackId);
      const ytUrl = featuredTrack
        ? `https://www.youtube.com/watch?v=${featuredTrack.ytId}`
        : `https://www.youtube.com/results?search_query=${encodeURIComponent(era.youtubeQuery)}`;

      linerNotes.innerHTML = `
        <div class="liner-notes__meta">
          <span>${escapeHtml(era.typeLabel)}</span>
          <span>RELEASED ${escapeHtml(era.date)}</span>
          <span>${era.tracks.length} TRACKS</span>
        </div>
        <h3 class="liner-notes__title">${escapeHtml(era.title)}</h3>
        <p class="liner-notes__award">✦ ${escapeHtml(era.award)}</p>
        <p class="liner-notes__desc">${escapeHtml(era.concept)}</p>
        <ol class="tracklist" aria-label="${escapeHtml(era.title)} 曲目列表">
          ${era.tracks
            .map(
              (t, idx) => `
            <li class="tracklist__item">
              <span class="tracklist__left">
                <span class="tracklist__num">${String(idx + 1).padStart(2, "0")}</span>
                <span>${escapeHtml(t.name)}</span>
              </span>
              <span>
                ${t.titleTrack ? '<span class="tracklist__badge">TITLE</span>' : ""}
                ${t.note ? `<span style="font-size:0.72rem;color:var(--salon-muted);margin-left:0.45rem;">${escapeHtml(t.note)}</span>` : ""}
              </span>
            </li>`
            )
            .join("")}
        </ol>
        <div class="liner-notes__actions">
          ${
            featuredTrack
              ? `<button type="button" class="btn-salon" id="salon-play-official-btn">▶ 立即播放〈${escapeHtml(featuredTrack.title)}〉</button>`
              : ""
          }
          <a class="btn-salon btn-salon--ghost" href="${ytUrl}" target="_blank" rel="noopener noreferrer">
            前往 YouTube 原片 ↗
          </a>
          <button type="button" class="btn-salon btn-salon--ghost" id="toggle-spin-btn">
            ${state.vinylSpinning ? "暫停黑膠旋轉" : "啟動黑膠旋轉"}
          </button>
        </div>
      `;

      const playOfficialBtn = document.getElementById("salon-play-official-btn");
      if (playOfficialBtn && featuredTrack) {
        playOfficialBtn.addEventListener("click", () => {
          state.vinylSpinning = true;
          if (disc) disc.classList.add("is-spinning");
          playSoundtrackById(featuredTrack.id, true);
        });
      }

      const spinBtn = document.getElementById("toggle-spin-btn");
      if (spinBtn) {
        spinBtn.addEventListener("click", () => {
          state.vinylSpinning = !state.vinylSpinning;
          if (disc) disc.classList.toggle("is-spinning", state.vinylSpinning);
          spinBtn.textContent = state.vinylSpinning ? "暫停黑膠旋轉" : "啟動黑膠旋轉";
        });
      }
    }
  }

  function renderEraIndex() {
    const ledger = document.getElementById("era-index");
    if (!ledger) return;

    const filtered =
      state.activeEraFilter === "all"
        ? DATA.discography
        : DATA.discography.filter((a) => a.category === state.activeEraFilter);

    if (!filtered.some((a) => a.id === state.selectedEraId) && filtered.length > 0) {
      state.selectedEraId = filtered[0].id;
    }

    ledger.innerHTML = filtered
      .map((era) => {
        const selected = era.id === state.selectedEraId;
        const titles = era.tracks
          .filter((t) => t.titleTrack)
          .map((t) => t.name)
          .join(" / ");
        return `
          <button
            type="button"
            class="era-row ${selected ? "is-selected" : ""}"
            data-era-id="${era.id}"
            aria-pressed="${selected}"
          >
            <span class="era-row__date">${escapeHtml(era.date.slice(0, 7))}</span>
            <span>
              <div class="era-row__name">${escapeHtml(era.title)}</div>
              <div class="era-row__sub">主打：${escapeHtml(titles)}</div>
            </span>
            <span class="era-row__type">${escapeHtml(era.typeLabel)}</span>
          </button>
        `;
      })
      .join("");

    ledger.querySelectorAll(".era-row").forEach((row) => {
      row.addEventListener("click", () => {
        const id = row.getAttribute("data-era-id");
        state.selectedEraId = id;
        const era = DATA.discography.find((a) => a.id === id);
        renderEraIndex();
        renderTurntable(era);
        if (era && state.salonAudioOn) {
          playEraChord(era.chord);
        }
      });
    });

    const activeEra = DATA.discography.find((a) => a.id === state.selectedEraId);
    renderTurntable(activeEra);
  }

  function initSalonControls() {
    const tabs = document.querySelectorAll(".salon-tab");
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        state.activeEraFilter = tab.getAttribute("data-era-filter");
        tabs.forEach((t) => {
          const active = t === tab;
          t.classList.toggle("is-active", active);
          t.setAttribute("aria-selected", String(active));
        });
        renderEraIndex();
      });
    });

    const audioBtn = document.getElementById("salon-audio-btn");
    if (audioBtn) {
      audioBtn.addEventListener("click", () => {
        state.salonAudioOn = !state.salonAudioOn;
        audioBtn.classList.toggle("is-playing", state.salonAudioOn);
        audioBtn.setAttribute("aria-pressed", String(state.salonAudioOn));
        audioBtn.innerHTML = state.salonAudioOn
          ? '<span aria-hidden="true">♪</span> 沙龍和弦音效：已開啟'
          : '<span aria-hidden="true">♪</span> 開啟沙龍氛圍和弦';

        if (state.salonAudioOn) {
          const activeEra = DATA.discography.find((a) => a.id === state.selectedEraId);
          if (activeEra) playEraChord(activeEra.chord);
          showToast("已開啟沙龍氛圍和弦，切換專輯即可聆聽專屬音色");
        }
      });
    }

    renderEraIndex();
  }

  /* --------------------------------------------------------------------------
     Section III: Chronique de Cinq Ans (2021–2026)
     -------------------------------------------------------------------------- */

  function renderChronicle() {
    const list = document.getElementById("chronicle-list");
    if (!list) return;

    list.innerHTML = DATA.chronicle
      .map(
        (item) => `
      <article class="chronicle__item reveal">
        <div class="chronicle__year">${escapeHtml(item.year)}</div>
        <div>
          <h3 class="chronicle__chapter">${escapeHtml(item.chapter)}</h3>
          <div class="chronicle__sub">${escapeHtml(item.subtitle)}</div>
        </div>
        <p class="chronicle__text">${escapeHtml(item.text)}</p>
      </article>`
      )
      .join("");
  }

  /* --------------------------------------------------------------------------
     Section IV: Le Sanctuaire DIVE (Oracle, Pass Studio, Letters)
     -------------------------------------------------------------------------- */

  function switchSanctuaryTab(tabName) {
    state.activeSanctuaryTab = tabName;
    document.querySelectorAll(".sanctuary-tab").forEach((btn) => {
      const active = btn.getAttribute("data-sanctuary-tab") === tabName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".sanctuary-panel").forEach((panel) => {
      panel.classList.toggle(
        "is-active",
        panel.getAttribute("data-sanctuary-panel") === tabName
      );
    });
  }

  function initSanctuaryTabs() {
    document.querySelectorAll(".sanctuary-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchSanctuaryTab(btn.getAttribute("data-sanctuary-tab"));
      });
    });
  }

  /* --- Panel A: Lucky Vicky Oracle --- */

  function drawOracleCard(forceOpen = false) {
    const card = document.getElementById("oracle-card");
    const tagEl = document.getElementById("oracle-tag");
    const quoteEl = document.getElementById("oracle-quote");
    const enEl = document.getElementById("oracle-en");
    const songEl = document.getElementById("oracle-song");
    if (!card || !quoteEl) return;

    const pickNext = () => {
      let nextIdx = Math.floor(Math.random() * DATA.oracleDeck.length);
      if (nextIdx === state.lastOracleIndex) {
        nextIdx = (nextIdx + 1) % DATA.oracleDeck.length;
      }
      state.lastOracleIndex = nextIdx;
      const item = DATA.oracleDeck[nextIdx];
      if (tagEl) tagEl.textContent = item.tag;
      quoteEl.textContent = `「${item.quote}」`;
      if (enEl) enEl.textContent = item.en;
      if (songEl) songEl.textContent = `♪ ${item.song}`;
    };

    if (state.oracleFlipped && !forceOpen) {
      card.classList.remove("is-flipped");
      state.oracleFlipped = false;
      setTimeout(() => {
        pickNext();
        card.classList.add("is-flipped");
        state.oracleFlipped = true;
      }, 360);
    } else {
      pickNext();
      card.classList.add("is-flipped");
      state.oracleFlipped = true;
    }
  }

  function initOracle() {
    const card = document.getElementById("oracle-card");
    const drawBtn = document.getElementById("oracle-draw-btn");
    const resetBtn = document.getElementById("oracle-reset-btn");

    if (card) {
      card.addEventListener("click", () => drawOracleCard(false));
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          drawOracleCard(false);
        }
      });
    }
    if (drawBtn) {
      drawBtn.addEventListener("click", () => drawOracleCard(false));
    }
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        if (card) card.classList.remove("is-flipped");
        state.oracleFlipped = false;
      });
    }
  }

  /* --- Panel B: DIVE Atelier Pass Studio & Canvas PNG Export --- */

  function syncBiasToPass(member) {
    if (!member) return;
    state.passConfig.bias = `${member.nameEn} · ${member.nameTc}`;
    saveStorage(STORAGE_KEYS.pass, state.passConfig);
    const select = document.getElementById("pass-bias-input");
    if (select) {
      select.value = state.passConfig.bias;
    }
    renderDivePassPreview();
  }

  function renderDivePassPreview() {
    const card = document.getElementById("dive-pass-preview");
    const holder = document.getElementById("pass-holder-preview");
    const biasEl = document.getElementById("pass-bias-preview");
    const eraEl = document.getElementById("pass-era-preview");
    const serialEl = document.getElementById("pass-serial-preview");
    if (!card) return;

    const cfg = state.passConfig;
    card.className = `dive-pass dive-pass--${cfg.theme || "ivory"}`;
    if (holder) holder.textContent = cfg.name.trim() || "DIVE · MEMBER";
    if (biasEl) biasEl.textContent = `BIAS · ${cfg.bias}`;
    if (eraEl) eraEl.textContent = `ERA · ${cfg.era}`;
    if (serialEl) serialEl.textContent = computeSerialCode(cfg.name, cfg.year);
  }

  function downloadDivePassPng() {
    const cfg = state.passConfig;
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
        border: "rgba(23, 21, 19, 0.2)"
      },
      obsidian: {
        bg: "#171412",
        ink: "#FAF7F2",
        muted: "#B4AA9E",
        gold: "#CFB17F",
        border: "rgba(207, 177, 127, 0.36)"
      },
      rose: {
        bg: "#61202C",
        ink: "#FAF7F2",
        muted: "#E4CBD0",
        gold: "#DFC394",
        border: "rgba(223, 195, 148, 0.38)"
      }
    };

    const p = palettes[cfg.theme] || palettes.ivory;

    // Background fill
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle decorative corner glow
    const rad = ctx.createRadialGradient(width * 0.85, height * 0.15, 20, width * 0.85, height * 0.15, 480);
    rad.addColorStop(0, "rgba(199, 167, 115, 0.12)");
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
    ctx.fillStyle = p.ink;
    ctx.font = '500 38px "Cormorant Garamond", Georgia, serif';
    ctx.fillText("ATELIER IVE", 84, 126);

    ctx.fillStyle = p.gold;
    ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = "right";
    ctx.fillText("5TH ANNIVERSARY · DIVE SALON PASS", width - 84, 116);
    ctx.fillStyle = p.muted;
    ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`SINCE ${cfg.year || "2021"} · SEOUL / GLOBAL`, width - 84, 144);

    // Center Holder Info
    ctx.textAlign = "left";
    ctx.fillStyle = p.gold;
    ctx.font = '500 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText("MEMBER IN RESIDENCE", 84, 305);

    ctx.fillStyle = p.ink;
    ctx.font = '400 68px "Cormorant Garamond", "Noto Serif TC", Georgia, serif';
    const displayName = (cfg.name || "DIVE · MEMBER").trim().slice(0, 26);
    ctx.fillText(displayName, 84, 386);

    ctx.fillStyle = p.muted;
    ctx.font = '400 22px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
    ctx.fillText(`BIAS — ${cfg.bias}`, 84, 444);
    ctx.fillText(`SIGNATURE ERA — ${cfg.era}`, 84, 482);

    // Minimalist Star Emblem on Right
    ctx.save();
    ctx.translate(width - 175, 360);
    ctx.strokeStyle = p.gold;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -46);
    ctx.lineTo(10, -10);
    ctx.lineTo(46, 0);
    ctx.lineTo(10, 10);
    ctx.lineTo(0, 46);
    ctx.lineTo(-10, 10);
    ctx.lineTo(-46, 0);
    ctx.lineTo(-10, -10);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // Footer Rule
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(84, height - 140);
    ctx.lineTo(width - 84, height - 140);
    ctx.stroke();

    ctx.fillStyle = p.muted;
    ctx.font = '400 17px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText("DIVE INTO IVE · EST. 2021.12.01", 84, height - 92);

    ctx.fillStyle = p.gold;
    ctx.font = 'italic 26px "Cormorant Garamond", Georgia, serif';
    ctx.textAlign = "right";
    ctx.fillText(computeSerialCode(cfg.name, cfg.year), width - 84, height - 90);

    // Trigger download
    const link = document.createElement("a");
    link.download = "ATELIER-IVE-DIVE-PASS.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
    showToast("已匯出專屬 ATELIER IVE DIVE 收藏卡 (PNG)");
  }

  function initPassStudio() {
    const nameInput = document.getElementById("pass-name-input");
    const biasSelect = document.getElementById("pass-bias-input");
    const eraSelect = document.getElementById("pass-era-input");
    const yearSelect = document.getElementById("pass-year-input");
    const themeSelect = document.getElementById("pass-theme-input");
    const downloadBtn = document.getElementById("pass-download-btn");

    if (biasSelect) {
      const biasOptions = [
        "OT6 · ALL MUSES",
        ...DATA.members.map((m) => `${m.nameEn} · ${m.nameTc}`)
      ];
      biasSelect.innerHTML = biasOptions
        .map((opt) => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`)
        .join("");
    }

    if (eraSelect) {
      const eraOptions = DATA.discography.map((a) => `${a.title} (${a.year})`);
      eraSelect.innerHTML = eraOptions
        .map((opt) => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`)
        .join("");
    }

    if (nameInput) nameInput.value = state.passConfig.name;
    if (biasSelect) biasSelect.value = state.passConfig.bias;
    if (eraSelect) eraSelect.value = state.passConfig.era;
    if (yearSelect) yearSelect.value = state.passConfig.year;
    if (themeSelect) themeSelect.value = state.passConfig.theme;

    function updatePass() {
      state.passConfig = {
        name: nameInput ? nameInput.value : state.passConfig.name,
        bias: biasSelect ? biasSelect.value : state.passConfig.bias,
        era: eraSelect ? eraSelect.value : state.passConfig.era,
        year: yearSelect ? yearSelect.value : state.passConfig.year,
        theme: themeSelect ? themeSelect.value : state.passConfig.theme
      };
      saveStorage(STORAGE_KEYS.pass, state.passConfig);
      renderDivePassPreview();
    }

    [nameInput, biasSelect, eraSelect, yearSelect, themeSelect].forEach((el) => {
      if (!el) return;
      el.addEventListener("input", updatePass);
      el.addEventListener("change", updatePass);
    });

    if (downloadBtn) {
      downloadBtn.addEventListener("click", downloadDivePassPng);
    }

    renderDivePassPreview();
  }

  /* --- Panel C: Letters to IVE Guestbook --- */

  function getAllLetters() {
    return [...state.userLetters, ...DATA.defaultLetters];
  }

  function renderLettersWall() {
    const grid = document.getElementById("letters-wall-grid");
    const countEl = document.getElementById("letters-count");
    if (!grid) return;

    const all = getAllLetters();
    const filtered =
      state.letterFilter === "all"
        ? all
        : all.filter((item) => item.to === state.letterFilter);

    if (countEl) {
      countEl.textContent = `共收錄 ${filtered.length} 封短箋`;
    }

    if (filtered.length === 0) {
      grid.innerHTML = `<p style="grid-column:1/-1;color:var(--ink-muted);font-size:0.9rem;">此分類尚無短箋，成為第一位寫下祝福的 DIVE 吧。</p>`;
      return;
    }

    grid.innerHTML = filtered
      .map((note) => {
        const isLiked = state.likedIds.includes(note.id);
        const displayHearts = note.hearts + (isLiked ? 1 : 0);
        return `
          <article class="letter-note">
            <div>
              <div class="letter-note__head">
                <span>${escapeHtml(note.toLabel)}</span>
                <span>${escapeHtml(note.date)}</span>
              </div>
              <p class="letter-note__body" style="margin-top:0.7rem;">${escapeHtml(note.body)}</p>
            </div>
            <div class="letter-note__foot">
              <span>— ${escapeHtml(note.author)}</span>
              <div class="letter-note__actions">
                <button
                  type="button"
                  class="heart-btn ${isLiked ? "is-liked" : ""}"
                  data-heart-id="${escapeHtml(note.id)}"
                  aria-pressed="${isLiked}"
                  aria-label="點亮愛心"
                >
                  <span aria-hidden="true">${isLiked ? "♥" : "♡"}</span>
                  <span>${displayHearts}</span>
                </button>
                ${
                  note.userCreated
                    ? `<button type="button" class="delete-note-btn" data-delete-id="${escapeHtml(note.id)}" aria-label="刪除此則短箋">移除</button>`
                    : ""
                }
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    grid.querySelectorAll(".heart-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-heart-id");
        if (state.likedIds.includes(id)) {
          state.likedIds = state.likedIds.filter((item) => item !== id);
        } else {
          state.likedIds = [...state.likedIds, id];
        }
        saveStorage(STORAGE_KEYS.liked, state.likedIds);
        renderLettersWall();
      });
    });

    grid.querySelectorAll(".delete-note-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-delete-id");
        state.userLetters = state.userLetters.filter((n) => n.id !== id);
        saveStorage(STORAGE_KEYS.letters, state.userLetters);
        renderLettersWall();
        showToast("已移除該則短箋");
      });
    });
  }

  function initLettersSection() {
    const form = document.getElementById("letter-form");
    const toSelect = document.getElementById("letter-to-input");
    const authorInput = document.getElementById("letter-author-input");
    const bodyInput = document.getElementById("letter-body-input");
    const filterSelect = document.getElementById("letter-filter-select");

    const recipientOptions = [
      { value: "OT6", label: "致 IVE 全體 (OT6)" },
      ...DATA.members.map((m) => ({ value: m.id, label: `致 ${m.nameTc} (${m.nameEn})` }))
    ];

    if (toSelect) {
      toSelect.innerHTML = recipientOptions
        .map((o) => `<option value="${o.value}">${escapeHtml(o.label)}</option>`)
        .join("");
    }

    if (filterSelect) {
      filterSelect.innerHTML = [
        `<option value="all">全部短箋</option>`,
        ...recipientOptions.map(
          (o) => `<option value="${o.value}">${escapeHtml(o.label)}</option>`
        )
      ].join("");
      filterSelect.addEventListener("change", () => {
        state.letterFilter = filterSelect.value;
        renderLettersWall();
      });
    }

    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const author = (authorInput ? authorInput.value : "").trim() || "匿名 DIVE";
        const body = (bodyInput ? bodyInput.value : "").trim();
        const to = toSelect ? toSelect.value : "OT6";
        const found = recipientOptions.find((o) => o.value === to);

        if (body.length < 4) {
          showToast("請至少輸入 4 個字的心意短箋");
          if (bodyInput) bodyInput.focus();
          return;
        }

        const now = new Date();
        const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(
          2,
          "0"
        )}.${String(now.getDate()).padStart(2, "0")}`;

        const newNote = {
          id: `user-${Date.now()}`,
          to,
          toLabel: found ? found.label.split(" (")[0] : "致 IVE 全體",
          author,
          date: dateStr,
          body,
          hearts: 1,
          userCreated: true
        };

        state.userLetters = [newNote, ...state.userLetters];
        saveStorage(STORAGE_KEYS.letters, state.userLetters);
        state.letterFilter = "all";
        if (filterSelect) filterSelect.value = "all";
        form.reset();
        renderLettersWall();
        showToast("已將你的五週年短箋收錄進 ATELIER 手札");
      });
    }

    renderLettersWall();
  }

  /* --------------------------------------------------------------------------
     Scroll Reveal Observer
     -------------------------------------------------------------------------- */

  let revealObserver = null;

  function getRevealObserver() {
    if (!("IntersectionObserver" in window)) return null;
    if (!revealObserver) {
      revealObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
              entry.target.classList.add("is-visible");
              revealObserver.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.04, rootMargin: "0px 0px -10px 0px" }
      );
    }
    return revealObserver;
  }

  function observeRevealElements(root = document) {
    const scope = root && typeof root.querySelectorAll === "function" ? root : document;
    const items = Array.from(scope.querySelectorAll(".reveal:not(.is-visible)"));
    if (
      typeof Element !== "undefined" &&
      scope instanceof Element &&
      scope.classList.contains("reveal") &&
      !scope.classList.contains("is-visible")
    ) {
      items.unshift(scope);
    }
    if (!items.length) return;

    const observer = getRevealObserver();
    if (!observer) {
      items.forEach((el) => el.classList.add("is-visible"));
      return;
    }

    items.forEach((el) => observer.observe(el));
  }

  function initScrollReveal() {
    observeRevealElements(document);

    // Also ensure mobile menu closes cleanly on resize to desktop
    window.addEventListener("resize", () => {
      if (window.innerWidth > 768) {
        const mobileNav = document.getElementById("mobile-nav");
        const toggle = document.getElementById("mobile-menu-toggle");
        if (mobileNav && mobileNav.classList.contains("is-open")) {
          mobileNav.classList.remove("is-open");
          if (toggle) toggle.setAttribute("aria-expanded", "false");
        }
      }
    });
  }

  /* --------------------------------------------------------------------------
     ATELIER RADIO — Official IVE YouTube IFrame API & Spotify Mini-Player
     -------------------------------------------------------------------------- */

  const RADIO_STORAGE_KEY = "atelier_ive_radio_v1";
  const radioState = {
    trackIndex: 0,
    volume: 55,
    muted: false,
    isPlaying: false,
    expanded: false,
    source: "youtube",
    spotifyLoaded: false,
    ytApiReady: false,
    ytPlayerReady: false,
    pendingPlay: false,
    consecutiveErrors: 0
  };

  let ytPlayer = null;

  function loadSavedRadioPrefs() {
    const saved = loadStorage(RADIO_STORAGE_KEY, null);
    if (!saved) return;
    if (
      typeof saved.trackIndex === "number" &&
      DATA.soundtrack &&
      saved.trackIndex >= 0 &&
      saved.trackIndex < DATA.soundtrack.length
    ) {
      radioState.trackIndex = saved.trackIndex;
    }
    if (typeof saved.volume === "number" && saved.volume >= 0 && saved.volume <= 100) {
      radioState.volume = saved.volume;
    }
  }

  function saveRadioPrefs() {
    saveStorage(RADIO_STORAGE_KEY, {
      trackIndex: radioState.trackIndex,
      volume: radioState.volume
    });
  }

  function getCurrentTrack() {
    const list = DATA.soundtrack || [];
    return list[radioState.trackIndex] || list[0];
  }

  function updateRadioUI() {
    const track = getCurrentTrack();
    if (!track) return;

    const dock = document.getElementById("atelier-radio");
    const kicker = document.getElementById("radio-status-kicker");
    const title = document.getElementById("radio-track-title");
    const playBtn = document.getElementById("radio-play-btn");
    const extLink = document.getElementById("radio-yt-ext-link");
    const muteBtn = document.getElementById("radio-mute-btn");
    const volSlider = document.getElementById("radio-volume-slider");
    const mastheadBtn = document.getElementById("masthead-bgm-btn");
    const mastheadLabel = document.getElementById("masthead-bgm-label");

    if (dock) {
      dock.classList.toggle("is-playing", radioState.isPlaying);
      dock.classList.toggle("is-expanded", radioState.expanded);
    }

    if (kicker) {
      if (radioState.source === "spotify") {
        kicker.textContent = "SPOTIFY · IVE OFFICIAL";
      } else if (radioState.isPlaying) {
        kicker.textContent = "NOW PLAYING · OFFICIAL";
      } else if (radioState.pendingPlay) {
        kicker.textContent = "LOADING · 請稍候…";
      } else {
        kicker.textContent = "ATELIER RADIO · 點擊播放";
      }
    }

    if (title) {
      title.textContent = `${track.title} · ${track.year}`;
    }

    if (playBtn) {
      playBtn.textContent = radioState.isPlaying ? "⏸" : "▶";
      playBtn.setAttribute("aria-label", radioState.isPlaying ? "暫停背景音樂" : "播放背景音樂");
    }

    if (extLink) {
      extLink.href = `https://www.youtube.com/watch?v=${track.ytId}`;
    }

    if (muteBtn) {
      muteBtn.textContent = radioState.muted || radioState.volume === 0 ? "🔇" : "🔊";
    }

    if (volSlider && Number(volSlider.value) !== radioState.volume) {
      volSlider.value = String(radioState.volume);
    }

    if (mastheadBtn) {
      mastheadBtn.classList.toggle("is-playing", radioState.isPlaying);
      mastheadBtn.setAttribute("aria-pressed", String(radioState.isPlaying));
    }

    if (mastheadLabel) {
      mastheadLabel.textContent = radioState.isPlaying ? track.title : "BGM";
    }

    const listEl = document.getElementById("radio-playlist");
    if (listEl) {
      listEl.querySelectorAll(".radio-track").forEach((btn, idx) => {
        const current = idx === radioState.trackIndex;
        btn.classList.toggle("is-current", current);
        btn.setAttribute("aria-current", current ? "true" : "false");
      });
    }
  }

  function renderRadioPlaylist() {
    const listEl = document.getElementById("radio-playlist");
    if (!listEl || !DATA.soundtrack) return;

    listEl.innerHTML = DATA.soundtrack
      .map(
        (t, idx) => `
        <li>
          <button
            type="button"
            class="radio-track ${idx === radioState.trackIndex ? "is-current" : ""}"
            data-track-index="${idx}"
          >
            <span class="radio-track__left">
              <span class="radio-track__idx">${String(idx + 1).padStart(2, "0")}</span>
              <span class="radio-track__name">${escapeHtml(t.title)}</span>
            </span>
            <span class="radio-track__year">${escapeHtml(t.year)}</span>
          </button>
        </li>`
      )
      .join("");

    listEl.querySelectorAll(".radio-track").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-track-index"));
        selectAndPlayTrack(idx);
      });
    });
  }

  function setRadioExpanded(expanded) {
    radioState.expanded = Boolean(expanded);
    const drawer = document.getElementById("radio-drawer");
    const toggleBtn = document.getElementById("radio-toggle-drawer-btn");
    if (drawer) drawer.setAttribute("aria-hidden", String(!radioState.expanded));
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-expanded", String(radioState.expanded));
      toggleBtn.textContent = radioState.expanded ? "收合 ▾" : "歌單 ▴";
    }
    updateRadioUI();
  }

  function switchRadioSource(source) {
    radioState.source = source;
    document.querySelectorAll(".radio-source-tab").forEach((tab) => {
      const active = tab.getAttribute("data-radio-source") === source;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    const ytPane = document.getElementById("radio-pane-youtube");
    const spPane = document.getElementById("radio-pane-spotify");
    if (ytPane) ytPane.classList.toggle("radio-pane--hidden", source !== "youtube");
    if (spPane) spPane.classList.toggle("radio-pane--hidden", source !== "spotify");

    if (source === "spotify") {
      if (ytPlayer && radioState.ytPlayerReady && radioState.isPlaying) {
        try {
          ytPlayer.pauseVideo();
        } catch {
          // Ignore pause errors
        }
      }
      if (!radioState.spotifyLoaded) {
        const wrap = document.getElementById("radio-spotify-wrap");
        if (wrap && DATA.spotifyArtistId) {
          wrap.innerHTML = `
            <iframe
              title="IVE Official Spotify Player"
              src="https://open.spotify.com/embed/artist/${encodeURIComponent(DATA.spotifyArtistId)}?utm_source=generator&theme=0"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              loading="lazy"
            ></iframe>
          `;
          radioState.spotifyLoaded = true;
        }
      }
    }

    updateRadioUI();
  }

  function loadYouTubeApi() {
    if (window.YT && window.YT.Player) {
      radioState.ytApiReady = true;
      return;
    }
    if (document.getElementById("yt-iframe-api-script")) return;
    const tag = document.createElement("script");
    tag.id = "yt-iframe-api-script";
    tag.src = "https://www.youtube.com/iframe_api";
    tag.async = true;
    document.head.appendChild(tag);
  }

  function createOrLoadYouTubePlayer(autoplay) {
    const track = getCurrentTrack();
    if (!track) return;

    const placeholder = document.getElementById("radio-yt-placeholder");
    if (placeholder) placeholder.classList.add("is-hidden");

    if (ytPlayer && radioState.ytPlayerReady) {
      try {
        ytPlayer.loadVideoById(track.ytId);
        if (radioState.muted) {
          ytPlayer.mute();
        } else {
          ytPlayer.unMute();
          ytPlayer.setVolume(radioState.volume);
        }
        if (autoplay) ytPlayer.playVideo();
      } catch {
        // Fallback if player state is transitioning
      }
      return;
    }

    if (!window.YT || !window.YT.Player) {
      radioState.pendingPlay = Boolean(autoplay);
      loadYouTubeApi();
      updateRadioUI();
      return;
    }

    if (ytPlayer) return;

    radioState.pendingPlay = Boolean(autoplay);
    const origin =
      window.location && /^https?:/.test(window.location.origin)
        ? window.location.origin
        : undefined;

    const playerVars = {
      autoplay: autoplay ? 1 : 0,
      playsinline: 1,
      rel: 0,
      modestbranding: 1,
      controls: 1
    };
    if (origin) playerVars.origin = origin;

    ytPlayer = new window.YT.Player("yt-bgm-player", {
      videoId: track.ytId,
      playerVars,
      events: {
        onReady: (event) => {
          radioState.ytPlayerReady = true;
          try {
            if (radioState.muted) {
              event.target.mute();
            } else {
              event.target.unMute();
              event.target.setVolume(radioState.volume);
            }
            if (radioState.pendingPlay) {
              event.target.playVideo();
            }
          } catch {
            // Ignore autoplay restriction exceptions
          }
          updateRadioUI();
        },
        onStateChange: (event) => {
          if (!window.YT || !window.YT.PlayerState) return;
          if (event.data === window.YT.PlayerState.PLAYING) {
            radioState.isPlaying = true;
            radioState.pendingPlay = false;
            radioState.consecutiveErrors = 0;
            updateRadioUI();
          } else if (event.data === window.YT.PlayerState.PAUSED) {
            radioState.isPlaying = false;
            radioState.pendingPlay = false;
            updateRadioUI();
          } else if (event.data === window.YT.PlayerState.ENDED) {
            radioState.isPlaying = false;
            const nextIdx = (radioState.trackIndex + 1) % DATA.soundtrack.length;
            selectAndPlayTrack(nextIdx);
          }
        },
        onError: () => {
          radioState.isPlaying = false;
          radioState.pendingPlay = false;
          updateRadioUI();
          showToast("目前環境受 YouTube 內嵌限制，可切換至「Spotify 官方歌單」或點擊原片聆聽");
        }
      }
    });
  }

  function selectAndPlayTrack(index) {
    const list = DATA.soundtrack || [];
    if (!list.length) return;
    radioState.trackIndex = ((index % list.length) + list.length) % list.length;
    saveRadioPrefs();

    if (radioState.source !== "youtube") {
      switchRadioSource("youtube");
    }

    radioState.pendingPlay = true;
    createOrLoadYouTubePlayer(true);
    updateRadioUI();
  }

  function playSoundtrackById(trackId, openToast) {
    const list = DATA.soundtrack || [];
    const idx = list.findIndex((t) => t.id === trackId);
    if (idx < 0) return;
    selectAndPlayTrack(idx);
    if (openToast) {
      showToast(`正在播放 IVE 官方歌曲：${list[idx].title}`);
    }
  }

  function toggleRadioPlayback() {
    if (radioState.source === "spotify") {
      setRadioExpanded(!radioState.expanded);
      return;
    }

    if (!ytPlayer || !radioState.ytPlayerReady) {
      selectAndPlayTrack(radioState.trackIndex);
      showToast(`開始播放 IVE 官方背景音樂：${getCurrentTrack().title}`);
      return;
    }

    try {
      if (radioState.isPlaying) {
        ytPlayer.pauseVideo();
      } else {
        ytPlayer.playVideo();
      }
    } catch {
      selectAndPlayTrack(radioState.trackIndex);
    }
  }

  function initAtelierRadio() {
    if (!DATA.soundtrack || !DATA.soundtrack.length) return;
    loadSavedRadioPrefs();
    renderRadioPlaylist();

    // Register global YouTube API callback
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevCallback === "function") prevCallback();
      radioState.ytApiReady = true;
      if (radioState.pendingPlay && !ytPlayer) {
        createOrLoadYouTubePlayer(true);
      }
    };

    // Preload lightweight YouTube IFrame API script so first click plays immediately
    loadYouTubeApi();

    const playBtn = document.getElementById("radio-play-btn");
    const prevBtn = document.getElementById("radio-prev-btn");
    const nextBtn = document.getElementById("radio-next-btn");
    const toggleDrawerBtn = document.getElementById("radio-toggle-drawer-btn");
    const closeDrawerBtn = document.getElementById("radio-close-btn");
    const muteBtn = document.getElementById("radio-mute-btn");
    const volSlider = document.getElementById("radio-volume-slider");
    const mastheadBgmBtn = document.getElementById("masthead-bgm-btn");

    if (playBtn) playBtn.addEventListener("click", toggleRadioPlayback);
    if (mastheadBgmBtn) mastheadBgmBtn.addEventListener("click", toggleRadioPlayback);

    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        selectAndPlayTrack(radioState.trackIndex - 1);
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        selectAndPlayTrack(radioState.trackIndex + 1);
      });
    }

    if (toggleDrawerBtn) {
      toggleDrawerBtn.addEventListener("click", () => {
        setRadioExpanded(!radioState.expanded);
      });
    }

    if (closeDrawerBtn) {
      closeDrawerBtn.addEventListener("click", () => setRadioExpanded(false));
    }

    document.querySelectorAll(".radio-source-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        switchRadioSource(tab.getAttribute("data-radio-source"));
      });
    });

    if (muteBtn) {
      muteBtn.addEventListener("click", () => {
        radioState.muted = !radioState.muted;
        if (ytPlayer && radioState.ytPlayerReady) {
          try {
            if (radioState.muted) ytPlayer.mute();
            else {
              ytPlayer.unMute();
              ytPlayer.setVolume(radioState.volume);
            }
          } catch {
            // Ignore
          }
        }
        updateRadioUI();
      });
    }

    if (volSlider) {
      volSlider.value = String(radioState.volume);
      volSlider.addEventListener("input", () => {
        radioState.volume = Number(volSlider.value);
        radioState.muted = radioState.volume === 0;
        saveRadioPrefs();
        if (ytPlayer && radioState.ytPlayerReady) {
          try {
            if (radioState.muted) ytPlayer.mute();
            else {
              ytPlayer.unMute();
              ytPlayer.setVolume(radioState.volume);
            }
          } catch {
            // Ignore
          }
        }
        updateRadioUI();
      });
    }

    updateRadioUI();
  }

  /* --------------------------------------------------------------------------
     Public Integration API (for Stage Gallery & Soul Quiz Modules)
     -------------------------------------------------------------------------- */

  function selectEraById(eraId, shouldScroll = false) {
    const era = DATA.discography.find((a) => a.id === eraId);
    if (!era) return;

    if (state.activeEraFilter !== "all" && era.category !== state.activeEraFilter) {
      state.activeEraFilter = "all";
      document.querySelectorAll(".salon-tab").forEach((tab) => {
        const active = tab.getAttribute("data-era-filter") === "all";
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", String(active));
      });
    }

    state.selectedEraId = era.id;
    renderEraIndex();
    renderTurntable(era);
    if (state.salonAudioOn) {
      playEraChord(era.chord);
    }

    if (shouldScroll) {
      const salonSec = document.getElementById("salon");
      if (salonSec) salonSec.scrollIntoView({ behavior: "smooth" });
    }
  }

  function applyQuizResultToPass(payload) {
    const { memberId, eraId, theme } = payload || {};
    const member = DATA.members.find((m) => m.id === memberId);
    const era = DATA.discography.find((a) => a.id === eraId);
    const validThemes = ["ivory", "obsidian", "rose"];

    if (member) {
      state.passConfig.bias = `${member.nameEn} · ${member.nameTc}`;
    }
    if (era) {
      state.passConfig.era = `${era.title} (${era.year})`;
    }
    if (theme && validThemes.includes(theme)) {
      state.passConfig.theme = theme;
    }

    saveStorage(STORAGE_KEYS.pass, state.passConfig);

    const biasSelect = document.getElementById("pass-bias-input");
    const eraSelect = document.getElementById("pass-era-input");
    const themeSelect = document.getElementById("pass-theme-input");
    if (biasSelect) biasSelect.value = state.passConfig.bias;
    if (eraSelect) eraSelect.value = state.passConfig.era;
    if (themeSelect) themeSelect.value = state.passConfig.theme;

    renderDivePassPreview();
    switchSanctuaryTab("pass");
    const parts = [];
    if (member) parts.push(member.nameTc);
    if (era) parts.push(era.title);
    showToast(
      parts.length
        ? `已將靈魂測驗結果（${parts.join(" · ")}）套用至 DIVE 會員卡`
        : "已將靈魂測驗結果套用至 DIVE 會員卡"
    );
  }

  /* --------------------------------------------------------------------------
     Bootstrap
     -------------------------------------------------------------------------- */

  function boot() {
    initHeaderAndProgress();
    initMusesFilters();
    renderMusesGrid();
    initMemberModalEvents();
    initSalonControls();
    renderChronicle();
    initSanctuaryTabs();
    initOracle();
    initPassStudio();
    initLettersSection();
    initAtelierRadio();
    initScrollReveal();
  }

  window.ATELIER_API = {
    showToast,
    escapeHtml,
    playSoundtrackById,
    switchSanctuaryTab,
    selectEraById,
    applyQuizResultToPass,
    observeRevealElements
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
