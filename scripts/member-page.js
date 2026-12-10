/* ==========================================================================
   ATELIER IVE — Dedicated Member Profile Page Engine
   ========================================================================== */

(function () {
  "use strict";

  const S =
    (typeof window !== "undefined" && window.ATELIER_SHARED) ||
    (typeof require === "function" ? require("./shared.js") : null);

  const MEMBER_IDS = Object.freeze(["yujin", "gaeul", "rei", "wonyoung", "liz", "leeseo"]);
  const STORAGE_KEYS = Object.freeze({
    bias: "atelier_ive_bias_v1",
    pass: "atelier_ive_pass_v1",
    deviceToken: S.DEVICE_TOKEN_KEY,
    localLetters: S.LOCAL_LETTERS_KEY,
    localLiked: S.LOCAL_LIKED_KEY
  });
  const DEFAULT_PASS_CONFIG = Object.freeze({
    name: "DIVE · BRIAN",
    bias: "OT6 · ALL MUSES",
    era: "REVIVE+ (2026)",
    year: "2021",
    theme: "ivory"
  });

  const {
    MAX_BODY_CHARS,
    INVISIBLE_BIDI_REGEX,
    DEFAULT_SECURITY_BADGE_TEXT,
    RECIPIENT_LABEL_MAP,
    escapeHtml,
    showToast,
    safeStorageGet,
    safeStorageSet,
    loadJsonArray,
    saveJsonArray,
    playChord,
    computeDaysSinceDebut,
    formatDateFromTimestamp,
    normalizeLetter,
    getLetterTimeMs,
    hasSuspiciousClientContent,
    sanitizeAndValidateClientInput,
    parseRetryAfterSeconds,
    resolveApiErrorMessage,
    buildApiHeaders,
    buildOfflineLetters,
    createCooldownController
  } = S;

  const safeDecode = (val) => {
    if (typeof val !== "string") return "";
    try { return decodeURIComponent(val); } catch { return val; }
  };

  function resolveMemberIdFromLocation(pathname = "", search = "", hash = "", validIds = MEMBER_IDS) {
    const rawList = Array.isArray(validIds) && validIds.length > 0 ? validIds : MEMBER_IDS;
    const validByLower = new Map();
    let fallbackId = "";
    for (const item of rawList) {
      if (typeof item !== "string" || !item.trim()) continue;
      const trimmed = item.trim();
      const lower = trimmed.toLowerCase();
      if (!validByLower.has(lower)) validByLower.set(lower, trimmed);
      if (!fallbackId) fallbackId = trimmed;
    }
    fallbackId = validByLower.get("yujin") || fallbackId || "yujin";

    if (typeof pathname === "string" && pathname.trim()) {
      const m = /^\/members\/([^/]+)\/?$/i.exec(pathname.split(/[?#]/)[0].trim());
      if (m && validByLower.has(safeDecode(m[1]).trim().toLowerCase())) {
        return { memberId: validByLower.get(safeDecode(m[1]).trim().toLowerCase()), isFallback: false };
      }
    }
    if (typeof search === "string" && search.trim()) {
      try {
        const rawId = new URLSearchParams(search.trim().replace(/^\?/, "")).get("id");
        const cand = typeof rawId === "string" ? rawId.trim().toLowerCase() : "";
        if (cand && validByLower.has(cand)) return { memberId: validByLower.get(cand), isFallback: false };
      } catch {}
    }
    if (typeof hash === "string" && hash.trim()) {
      const cand = safeDecode(hash.trim().replace(/^#/, "")).trim().toLowerCase();
      if (cand && validByLower.has(cand)) return { memberId: validByLower.get(cand), isFallback: false };
    }
    return { memberId: fallbackId, isFallback: true };
  }

  function buildMemberPageUrl(memberId, currentPathname = "") {
    const cleanId = typeof memberId === "string" && memberId.trim() ? memberId.trim().toLowerCase() : "yujin";
    const cleanPath = typeof currentPathname === "string" ? currentPathname.split(/[?#]/)[0].trim() : "";
    return cleanPath.toLowerCase().endsWith("member.html")
      ? `/member.html?id=${encodeURIComponent(cleanId)}`
      : `/members/${encodeURIComponent(cleanId)}`;
  }

  function resolveRootAssetPath(src) {
    if (typeof src !== "string") return "";
    const trimmed = src.trim();
    if (!trimmed) return "";
    if (/^(?:https?:\/\/|data:|blob:|\/\/)/i.test(trimmed) || trimmed.startsWith("/")) return trimmed;
    return `/${trimmed.replace(/^(?:\.\/)+/, "")}`;
  }

  function computeMemberAdjacent(memberIds = MEMBER_IDS, activeId = "yujin") {
    const list = (Array.isArray(memberIds) ? memberIds : MEMBER_IDS).filter((id) => typeof id === "string" && id.trim()).map((id) => id.trim());
    const total = list.length;
    if (total === 0) return { prevId: null, nextId: null, index: -1, total: 0 };
    const needle = typeof activeId === "string" ? activeId.trim().toLowerCase() : "";
    let index = list.findIndex((id) => id.toLowerCase() === needle);
    if (index === -1) index = 0;
    return { prevId: list[(index - 1 + total) % total], nextId: list[(index + 1) % total], index, total };
  }

  function parseReferenceDate(nowDate) {
    if (nowDate instanceof Date && !Number.isNaN(nowDate.getTime())) return nowDate;
    if (typeof nowDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(nowDate.trim())) {
      const [y, m, d] = nowDate.trim().split("-").map(Number);
      return new Date(y, m - 1, d);
    }
    if (nowDate !== undefined && nowDate !== null) {
      const parsed = new Date(nowDate);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
    return new Date();
  }

  function computeAgeAndCountdown(isoDate, nowDate) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof isoDate === "string" ? isoDate.trim() : "");
    if (!match) return { birthdayDisplay: "", countdownText: "", age: 0 };
    const [birthYear, birthMonth, birthDay] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const chk = new Date(0);
    chk.setUTCFullYear(birthYear, birthMonth - 1, birthDay);
    if (chk.getUTCFullYear() !== birthYear || chk.getUTCMonth() !== birthMonth - 1 || chk.getUTCDate() !== birthDay) {
      return { birthdayDisplay: "", countdownText: "", age: 0 };
    }

    const ref = parseReferenceDate(nowDate);
    const [nowYear, nowMonth, nowDay] = [ref.getFullYear(), ref.getMonth() + 1, ref.getDate()];
    let age = nowYear - birthYear;
    if (nowMonth < birthMonth || (nowMonth === birthMonth && nowDay < birthDay)) age -= 1;

    const resolveBdayUtc = (yr) => {
      const c = new Date(0);
      c.setUTCFullYear(yr, birthMonth - 1, birthDay);
      return Date.UTC(yr, birthMonth - 1, c.getUTCMonth() === birthMonth - 1 ? birthDay : 28);
    };
    const todayMs = Date.UTC(nowYear, nowMonth - 1, nowDay);
    let nextMs = resolveBdayUtc(nowYear);
    if (nextMs < todayMs) nextMs = resolveBdayUtc(nowYear + 1);
    const diffDays = Math.round((nextMs - todayMs) / 86400000);
    return {
      birthdayDisplay: `${match[1]}.${match[2]}.${match[3]}`,
      countdownText: diffDays === 0 ? "今日壽星 · Happy Birthday" : `距離生日 ${diffDays} 天`,
      age: Math.max(0, age)
    };
  }

  function hexToRgba(hex, alpha = 1) {
    const a = Number.isFinite(Number(alpha)) ? Math.min(1, Math.max(0, Number(alpha))) : 1;
    let c = typeof hex === "string" ? hex.trim().replace(/^#/, "") : "";
    if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)) return `rgba(179, 144, 88, ${a})`;
    if (c.length === 3) c = c.split("").map((ch) => ch + ch).join("");
    return `rgba(${parseInt(c.slice(0, 2), 16)}, ${parseInt(c.slice(2, 4), 16)}, ${parseInt(c.slice(4, 6), 16)}, ${a})`;
  }

  // Hero copy of one member, exactly as renderHero() writes it. member.html's
  // first-paint hero shell mirrors it for the default member, so rendering only
  // swaps text and the hero keeps its layout (tests/unit/member-pages.test.mjs).
  function buildHeroContent(member, profile = {}, nowDate) {
    const sq = profile.signatureQuote;
    const ageInfo = computeAgeAndCountdown(member.birthday, nowDate);
    const facts = [
      ["生日與年齡 Birthday", `${ageInfo.birthdayDisplay}（${ageInfo.age} 歲 · ${ageInfo.countdownText}）`],
      ["出生地 Birthplace", member.birthplace],
      ["身高與星座 Height / Zodiac", `${member.height}${profile.zodiac ? ` · ${profile.zodiac}` : ""}`],
      ["DIVE 暱稱 Moniker", profile.fanNickname || member.nameTc],
      ["官方角色 MINIVE", `${member.minive} · ${member.miniveDesc}`],
      ["二專個人曲 Solo Track", member.soloTrack]
    ];
    return {
      text: {
        "member-eyebrow": `${profile.monographCode || `MONOGRAPH ${member.roman}`} · ${profile.symbol || member.roleTc}`,
        "member-name-en": member.nameEn,
        "member-name-native": `${member.nameTc} · ${member.nameKr} · ${member.role}`,
        "member-french-title": member.frenchTitle,
        "member-write-letter-cta": `寫短箋給${member.nameTc} ↓`
      },
      quoteHtml: sq?.tc ? `<p>「${escapeHtml(sq.tc)}」</p>${sq.en ? `<span class="member-hero__quote-en">${escapeHtml(sq.en)}</span>` : ""}` : null,
      quoteText: member.essay || "",
      factsHtml: facts.map(([l, v]) => `<div class="member-fact"><div class="member-fact__label">${escapeHtml(l)}</div><div class="member-fact__val">${escapeHtml(v)}</div></div>`).join("")
    };
  }

  const getOrCreateDeviceToken = (storage) => S.getOrCreateDeviceToken(storage, STORAGE_KEYS.deviceToken);
  const isNonEmptyString = (val) => typeof val === "string" && val.trim().length > 0;

  function validateMemberProfilesData(atelierData, stageData, profilesData) {
    const errors = [];
    const rAtelier = atelierData !== undefined ? atelierData : typeof window !== "undefined" ? window.ATELIER_DATA : undefined;
    const rStage = stageData !== undefined ? stageData : typeof window !== "undefined" ? window.ATELIER_STAGE_DATA : undefined;
    const rProfiles = profilesData !== undefined ? profilesData : typeof window !== "undefined" ? window.ATELIER_MEMBER_PROFILES : undefined;

    if (!rAtelier || typeof rAtelier !== "object") return { valid: false, errors: ["atelierData must be an object"] };
    if (!rStage || typeof rStage !== "object") return { valid: false, errors: ["stageData must be an object"] };
    if (!rProfiles || typeof rProfiles !== "object") return { valid: false, errors: ["profilesData must be an object"] };

    const members = Array.isArray(rAtelier.members) ? rAtelier.members : [];
    if (members.length === 0) errors.push("atelierData.members must be a non-empty array");

    const idSet = (arr) => new Set((Array.isArray(arr) ? arr : []).map((x) => (typeof x?.id === "string" ? x.id : "")).filter(Boolean));
    const memberIds = idSet(members), eraIds = idSet(rAtelier.discography), trackIds = idSet(rAtelier.soundtrack), stageIds = idSet(rStage.stages);
    const profilesMap = rProfiles.profiles && typeof rProfiles.profiles === "object" && !Array.isArray(rProfiles.profiles) ? rProfiles.profiles : null;
    if (!profilesMap) return { valid: false, errors: ["profilesData.profiles must be an object"] };

    const memberOrder = Array.isArray(rProfiles.memberOrder) ? rProfiles.memberOrder : [];
    if (memberOrder.length !== memberIds.size) errors.push(`profilesData.memberOrder length (${memberOrder.length}) does not match atelierData.members (${memberIds.size})`);
    for (const id of memberIds) {
      if (!memberOrder.includes(id)) errors.push(`profilesData.memberOrder is missing member "${id}"`);
      if (!Object.prototype.hasOwnProperty.call(profilesMap, id)) errors.push(`profilesData.profiles is missing profile for "${id}"`);
    }
    for (const id of memberOrder) if (!memberIds.has(id)) errors.push(`profilesData.memberOrder references unknown member "${id}"`);

    const checkStrs = (obj, prefix, fields) => {
      for (const f of fields) if (!isNonEmptyString(obj?.[f])) errors.push(`${prefix}.${f} must be a non-empty string`);
    };

    for (const [key, p] of Object.entries(profilesMap)) {
      const label = `profile "${key}"`;
      if (!p || typeof p !== "object") { errors.push(`${label} must be an object`); continue; }
      if (!memberIds.has(key)) errors.push(`${label} does not correspond to a member in atelierData.members`);
      if (p.id !== key) errors.push(`${label}.id ("${p.id}") must match key "${key}"`);
      checkStrs(p, label, ["monographCode", "zodiac", "symbol", "fanNickname", "metaDescription"]);
      if (!Array.isArray(p.chord) || p.chord.length !== 5 || p.chord.some((f) => typeof f !== "number" || !Number.isFinite(f) || f <= 0)) {
        errors.push(`${label}.chord must be an array of 5 positive finite numbers`);
      }
      if (!p.signatureQuote || typeof p.signatureQuote !== "object" || !isNonEmptyString(p.signatureQuote.tc) || !isNonEmptyString(p.signatureQuote.en) || !isNonEmptyString(p.signatureQuote.source)) {
        errors.push(`${label}.signatureQuote must have non-empty tc, en, and source`);
      }
      if (!Array.isArray(p.quotes) || p.quotes.length !== 3) errors.push(`${label}.quotes must have exactly 3 items`);
      else p.quotes.forEach((q, i) => { if (!q || !isNonEmptyString(q.tc) || !isNonEmptyString(q.en) || !isNonEmptyString(q.context)) errors.push(`${label}.quotes[${i}] must have non-empty tc, en, and context`); });
      if (!Array.isArray(p.extendedBio) || p.extendedBio.length !== 3 || p.extendedBio.some((para) => !isNonEmptyString(para))) errors.push(`${label}.extendedBio must have 3 non-empty paragraphs`);
      if (!Array.isArray(p.styleNotes) || p.styleNotes.length !== 4) errors.push(`${label}.styleNotes must have exactly 4 items`);
      else p.styleNotes.forEach((n, i) => { if (!n || !isNonEmptyString(n.label) || !isNonEmptyString(n.title) || !isNonEmptyString(n.detail)) errors.push(`${label}.styleNotes[${i}] must have non-empty label, title, and detail`); });
      if (!Array.isArray(p.milestones) || p.milestones.length !== 5) errors.push(`${label}.milestones must have exactly 5 items`);
      else p.milestones.forEach((ms, i) => {
        if (!ms || typeof ms !== "object") return errors.push(`${label}.milestones[${i}] must be an object`);
        if (!isNonEmptyString(ms.year) || !isNonEmptyString(ms.title) || !isNonEmptyString(ms.detail)) errors.push(`${label}.milestones[${i}] must have non-empty year, title, and detail`);
        if (!isNonEmptyString(ms.eraId) || !eraIds.has(ms.eraId)) errors.push(`${label}.milestones[${i}] references unknown eraId "${ms.eraId}"`);
      });
      const solo = p.soloSpotlight;
      if (!solo || typeof solo !== "object") errors.push(`${label}.soloSpotlight must be an object`);
      else {
        checkStrs(solo, `${label}.soloSpotlight`, ["title", "album", "linerNote", "youtubeQuery"]);
        if (!isNonEmptyString(solo.eraId) || !eraIds.has(solo.eraId)) errors.push(`${label}.soloSpotlight references unknown eraId "${solo.eraId}"`);
        if (!isNonEmptyString(solo.trackId) || !trackIds.has(solo.trackId)) errors.push(`${label}.soloSpotlight references unknown trackId "${solo.trackId}"`);
        if (!Array.isArray(solo.moodTags) || solo.moodTags.length === 0 || solo.moodTags.some((t) => !isNonEmptyString(t))) errors.push(`${label}.soloSpotlight.moodTags must be a non-empty array of strings`);
      }
      if (!Array.isArray(p.credits) || p.credits.length < 4) errors.push(`${label}.credits must have at least 4 items`);
      else p.credits.forEach((cr, i) => {
        if (!cr || typeof cr !== "object") return errors.push(`${label}.credits[${i}] must be an object`);
        if (!isNonEmptyString(cr.song) || !isNonEmptyString(cr.roleBadge) || !isNonEmptyString(cr.note)) errors.push(`${label}.credits[${i}] must have non-empty song, roleBadge, and note`);
        if (!isNonEmptyString(cr.eraId) || !eraIds.has(cr.eraId)) errors.push(`${label}.credits[${i}] references unknown eraId "${cr.eraId}"`);
        if (!isNonEmptyString(cr.trackId) || !trackIds.has(cr.trackId)) errors.push(`${label}.credits[${i}] references unknown trackId "${cr.trackId}"`);
      });
      if (!Array.isArray(p.featuredStages) || p.featuredStages.length !== 2) errors.push(`${label}.featuredStages must have exactly 2 items`);
      else p.featuredStages.forEach((st, i) => {
        if (!st || typeof st !== "object") return errors.push(`${label}.featuredStages[${i}] must be an object`);
        if (!isNonEmptyString(st.stageId) || !stageIds.has(st.stageId)) errors.push(`${label}.featuredStages[${i}] references unknown stageId "${st.stageId}"`);
        if (!isNonEmptyString(st.memberMoment)) errors.push(`${label}.featuredStages[${i}].memberMoment must be a non-empty string`);
      });
      if (!p.miniveLore || typeof p.miniveLore !== "object") errors.push(`${label}.miniveLore must be an object`);
      else checkStrs(p.miniveLore, `${label}.miniveLore`, ["code", "nameKr", "species", "personality", "charmDetail", "paletteNote"]);
      if (!Array.isArray(p.atelierNotes) || p.atelierNotes.length !== 3) errors.push(`${label}.atelierNotes must have exactly 3 items`);
      else p.atelierNotes.forEach((an, i) => { if (!an || !isNonEmptyString(an.kicker) || !isNonEmptyString(an.text)) errors.push(`${label}.atelierNotes[${i}] must have non-empty kicker and text`); });
    }
    return { valid: errors.length === 0, errors };
  }

  function loadBiasFromStorage() {
    const val = safeStorageGet(STORAGE_KEYS.bias, "wonyoung");
    return typeof val === "string" && val.trim() ? val.trim() : "wonyoung";
  }

  function saveBiasAndPassToStorage(member) {
    if (!member) return;
    safeStorageSet(STORAGE_KEYS.bias, member.id);
    const existing = safeStorageGet(STORAGE_KEYS.pass, null);
    const currentPass = existing && typeof existing === "object" && !Array.isArray(existing)
      ? { ...DEFAULT_PASS_CONFIG, ...existing }
      : { ...DEFAULT_PASS_CONFIG };
    currentPass.bias = `${member.nameEn} · ${member.nameTc}`;
    safeStorageSet(STORAGE_KEYS.pass, currentPass);
  }

  function initMemberPage() {
    if (typeof document === "undefined") return null;
    const bodyEl = document.body;
    if (!bodyEl || !document.querySelector(".member-page") || bodyEl.dataset.memberPageBound === "true") return null;
    bodyEl.dataset.memberPageBound = "true";

    const atelierData = typeof window !== "undefined" ? window.ATELIER_DATA || null : null;
    const stageData = typeof window !== "undefined" ? window.ATELIER_STAGE_DATA || null : null;
    const profilesData = typeof window !== "undefined" ? window.ATELIER_MEMBER_PROFILES || null : null;
    if (!Array.isArray(atelierData?.members)) return null;

    const memberIds = profilesData?.memberOrder?.length ? profilesData.memberOrder.slice() : MEMBER_IDS.slice();
    const membersById = new Map(atelierData.members.map((m) => [m.id, m]));
    const erasById = new Map((atelierData.discography || []).map((e) => [e.id, e]));
    const tracksById = new Map((atelierData.soundtrack || []).map((t) => [t.id, t]));
    const stagesById = new Map((stageData?.stages || []).map((s) => [s.id, s]));

    const state = {
      activeMemberId: resolveMemberIdFromLocation(window.location.pathname, window.location.search, window.location.hash, memberIds).memberId,
      biasId: loadBiasFromStorage(),
      quoteIndex: 0,
      lettersScope: "member",
      lettersMode: "live",
      letters: [],
      lettersRequestSeq: 0,
      deviceToken: getOrCreateDeviceToken(),
      isSubmittingLetter: false,
      inFlightLikes: new Set(),
      inFlightDeletes: new Set()
    };

    const byId = (id) => document.getElementById(id);
    const defaultSecurityBadgeText = byId("member-letters-security-badge")?.textContent.trim() || DEFAULT_SECURITY_BADGE_TEXT;
    const canUseRemoteApi = () => typeof fetch === "function" && window.location?.protocol !== "file:";
    const getActiveBundle = () => {
      const member = membersById.get(state.activeMemberId) || atelierData.members[0];
      return { member, profile: profilesData?.profiles?.[member.id] || {} };
    };
    const headers = (extra) => buildApiHeaders(state.deviceToken, extra);

    const cooldown = createCooldownController(
      (sec) => {
        const btn = byId("member-letter-submit");
        if (btn) { btn.disabled = true; btn.textContent = `冷卻中（請稍候 ${sec} 秒）`; }
        const badge = byId("member-letters-security-badge");
        if (badge) { badge.classList.add("is-cooldown"); badge.textContent = `⛨ 已觸發頻率保護冷卻，請於 ${sec} 秒後再送出`; }
      },
      () => {
        const btn = byId("member-letter-submit");
        if (btn && !state.isSubmittingLetter) { btn.disabled = false; btn.textContent = `封緘並貼上${getActiveBundle().member.nameTc}短箋牆 →`; }
        const badge = byId("member-letters-security-badge");
        if (badge) { badge.classList.remove("is-cooldown"); badge.textContent = defaultSecurityBadgeText; }
      }
    );

    let soloSpinTimer = null;
    function pulseSoloVinyl() {
      const stage = byId("member-solo-stage");
      if (!stage) return;
      stage.classList.add("is-playing");
      clearTimeout(soloSpinTimer);
      soloSpinTimer = setTimeout(() => byId("member-solo-stage")?.classList.remove("is-playing"), 2600);
    }

    function updateBiasControls() {
      const { member } = getActiveBundle();
      const isBias = state.biasId === member.id;
      const biasMember = membersById.get(state.biasId);
      const badge = byId("member-header-bias-badge");
      if (badge) {
        badge.setAttribute("data-is-bias", String(isBias));
        badge.classList.toggle("is-bias", isBias);
        badge.classList.toggle("is-active", isBias);
        badge.textContent = isBias ? `★ MY BIAS · ${member.nameTc}` : biasMember ? `MY BIAS · ${biasMember.nameTc}` : "MY BIAS · OT6";
      }
      const btn = byId("member-bias-btn");
      if (btn) {
        btn.classList.toggle("is-active", isBias);
        btn.setAttribute("aria-pressed", String(isBias));
        btn.textContent = isBias ? "★ 已收藏為我的本命 Bias" : "☆ 設為我的本命 Bias";
      }
    }

    function renderSwitcher() {
      const sw = byId("member-switcher");
      if (!sw) return;
      const path = window.location.pathname;
      sw.innerHTML = memberIds.map((id) => {
        const m = membersById.get(id);
        if (!m) return "";
        const active = m.id === state.activeMemberId;
        return `<a href="${escapeHtml(buildMemberPageUrl(m.id, path))}" class="member-switcher__pill ${active ? "is-active" : ""}" data-member-id="${escapeHtml(m.id)}" ${active ? 'aria-current="page"' : ""}>${escapeHtml(m.nameEn.split(" ").pop())} · ${escapeHtml(m.nameTc)}</a>`;
      }).join("");
    }

    function renderHero(member, profile) {
      const hero = buildHeroContent(member, profile);
      for (const [id, v] of Object.entries(hero.text)) { const el = byId(id); if (el) el.textContent = v; }
      byId("member-write-letter-cta")?.setAttribute("href", "#member-letters");

      const quoteEl = byId("member-hero-quote");
      if (quoteEl) {
        if (hero.quoteHtml !== null) quoteEl.innerHTML = hero.quoteHtml;
        else quoteEl.textContent = hero.quoteText;
      }

      const factsGrid = byId("member-facts-grid");
      if (factsGrid) factsGrid.innerHTML = hero.factsHtml;

      const fig = byId("member-portrait-figure");
      if (fig) {
        fig.innerHTML = `
          <div class="member-portrait__frame">
            <div class="member-portrait__img-wrap"><img class="member-portrait__img" id="member-portrait-img" src="${escapeHtml(resolveRootAssetPath(member.photo))}" alt="${escapeHtml(member.photoAlt)}" style="object-position: ${escapeHtml(member.photoPosition || "center 18%")};" /></div>
            <figcaption class="member-portrait__meta">
              <div class="member-portrait__credit" id="member-portrait-credit">${escapeHtml([member.swatchName, member.photoCredit].filter(Boolean).join(" · "))}</div>
              <div class="member-portrait__seal" id="member-portrait-seal" aria-hidden="true">${member.emblemSvg || ""}</div>
            </figcaption>
          </div>`;
      }
    }

    function renderStoryAndMusic(member, profile) {
      const bioBody = byId("member-bio-body");
      if (bioBody) {
        const paras = profile.extendedBio?.length ? profile.extendedBio : [member.essay];
        bioBody.innerHTML = paras.map((t, i) => `<p class="member-bio__p${i === 0 ? " member-bio__p--dropcap" : ""}">${escapeHtml(t)}</p>`).join("");
      }
      const styleGrid = byId("member-style-notes");
      if (styleGrid) {
        styleGrid.innerHTML = (profile.styleNotes || []).map((n) => `
          <article class="member-style-item"><div class="member-style-item__label">${escapeHtml(n.label)}</div><h3 class="member-style-item__title">${escapeHtml(n.title)}</h3><p class="member-style-item__detail">${escapeHtml(n.detail)}</p></article>`).join("");
      }
      const msList = byId("member-milestones-list");
      if (msList) {
        msList.innerHTML = (profile.milestones || []).map((ms) => {
          const era = erasById.get(ms.eraId);
          return `<li class="member-milestone"><span class="member-milestone__year">${escapeHtml(ms.year)}</span><h3 class="member-milestone__title">${escapeHtml(ms.title)}</h3><p class="member-milestone__detail">${escapeHtml(ms.detail)} <span class="kicker-muted">· ${escapeHtml(era ? `${era.title} (${era.typeLabel})` : ms.eraId)}</span></p></li>`;
        }).join("");
      }

      const soloStage = byId("member-solo-stage");
      if (soloStage) {
        const solo = profile.soloSpotlight || {};
        const era = erasById.get(solo.eraId);
        const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(solo.youtubeQuery || `IVE ${member.nameEn} ${solo.title || member.soloTrack}`)}`;
        soloStage.innerHTML = `
          <div class="member-vinyl-stage">
            <div class="member-vinyl-sleeve" style="--era-color: ${escapeHtml(era?.sleeveColor || "#2B2118")}; --era-accent: ${escapeHtml(member.plateAccent || "#C7A773")};">
              <span class="vinyl-sleeve__top">${escapeHtml(solo.album || "REVIVE+ (2026)")}</span>
              <div class="vinyl-sleeve__title">${escapeHtml(solo.title || member.soloTrack)}</div>
              <span class="vinyl-sleeve__year">${escapeHtml(member.nameEn)} SOLO</span>
            </div>
            <div class="member-vinyl-disc" style="--era-accent: ${escapeHtml(member.plateAccent || "#C7A773")};" aria-hidden="true"><div class="vinyl-disc__label"></div></div>
          </div>
          <div class="member-solo-notes">
            <div class="kicker">SOLO SPOTLIGHT · ${escapeHtml(solo.album || "REVIVE+ (2026)")}</div>
            <h3>〈${escapeHtml(solo.title || member.soloTrack)}〉</h3>
            <p>${escapeHtml(solo.linerNote || member.essay)}</p>
            <div class="member-solo-tags">${(solo.moodTags || []).map((t) => `<span class="member-solo-tag">${escapeHtml(t)}</span>`).join("")}</div>
            <div class="member-solo-actions">
              <a href="${escapeHtml(searchUrl)}" target="_blank" rel="noopener noreferrer">▶ 在 YouTube 搜尋現場與音訊 ↗</a>
              <button type="button" class="btn-salon--ghost" id="member-solo-chord-btn">♪ 試聽成員和弦 Voicing</button>
            </div>
          </div>`;
        byId("member-solo-chord-btn")?.addEventListener("click", () => {
          playChord(profile.chord); pulseSoloVinyl(); showToast(`正在播放 ${member.nameTc} 的專屬沙龍和弦`);
        });
      }

      const creditsList = byId("member-credits-list");
      if (creditsList) {
        creditsList.innerHTML = (profile.credits || []).map((cr) => {
          const era = erasById.get(cr.eraId);
          const track = tracksById.get(cr.trackId);
          const ytUrl = track?.ytId ? `https://www.youtube.com/watch?v=${encodeURIComponent(track.ytId)}` : `https://www.youtube.com/results?search_query=${encodeURIComponent(`IVE ${cr.song}`)}`;
          return `
            <article class="member-credit-row">
              <span class="member-credit-badge">${escapeHtml(cr.roleBadge)}</span>
              <div class="member-credit-song"><div>${escapeHtml(cr.song)}</div><div class="kicker" style="margin-top:0.2rem;font-size:0.6rem;">${escapeHtml(era ? `${era.title} · ${era.year}` : cr.eraId)}</div></div>
              <div class="member-credit-note">${escapeHtml(cr.note)}</div>
              <a href="${escapeHtml(ytUrl)}" target="_blank" rel="noopener noreferrer" class="member-credit-link">YouTube 聆聽 ↗</a>
            </article>`;
        }).join("");
      }

      const stagesGrid = byId("member-stages-grid");
      if (stagesGrid) {
        stagesGrid.innerHTML = (profile.featuredStages || []).map((item) => {
          const st = stagesById.get(item.stageId);
          if (!st) return "";
          const hasPhoto = isNonEmptyString(st.photo);
          return `
            <article class="member-stage-card" style="--stage-bg: ${escapeHtml(st.bg || "#1D1815")}; --stage-accent: ${escapeHtml(st.accent || "#DFC28E")}; --photo-pos: ${escapeHtml(st.photoPosition || "center 35%")};">
              <div class="member-stage-card__art${hasPhoto ? " has-photo" : ""}">
                ${hasPhoto ? `<img class="member-stage-card__photo" src="${escapeHtml(resolveRootAssetPath(st.photo))}" alt="${escapeHtml(st.photoAlt || st.title)}" loading="lazy" decoding="async" /><div class="member-stage-card__scrim" aria-hidden="true"></div>` : ""}
                <div class="member-stage-card__svg-fallback" aria-hidden="true">${st.artworkSvg || ""}</div>
              </div>
              <div class="member-stage-card__body">
                <div class="member-stage-card__meta"><span>${escapeHtml(st.plateNo)}</span><span>${escapeHtml(st.date)} · ${escapeHtml(st.city)}</span></div>
                <h4 class="member-stage-card__title">${escapeHtml(st.title)}</h4>
                <div class="kicker" style="font-size:0.62rem;">${escapeHtml(st.venue)}</div>
                <p class="member-stage-card__moment">${escapeHtml(item.memberMoment)}</p>
                ${isNonEmptyString(st.photoCredit) ? `<div class="member-stage-card__credit">${escapeHtml(st.photoCredit)}</div>` : ""}
              </div>
            </article>`;
        }).join("");
        stagesGrid.querySelectorAll(".member-stage-card__photo").forEach((img) => {
          img.addEventListener("error", () => {
            const art = img.closest(".member-stage-card__art");
            if (art) { art.classList.remove("has-photo"); art.querySelector(".member-stage-card__scrim")?.remove(); }
            img.remove();
          }, { once: true });
        });
      }
    }

    function renderQuoteCard(profile) {
      const card = byId("member-quote-card");
      const quotes = profile.quotes || [];
      if (!card) return;
      if (quotes.length === 0) { card.innerHTML = ""; return; }
      const idx = ((state.quoteIndex % quotes.length) + quotes.length) % quotes.length;
      const q = quotes[idx];
      card.innerHTML = `
        <div class="member-quote-card__meta"><span>${escapeHtml(q.context || "MUSE QUOTE")}</span><span>${String(idx + 1).padStart(2, "0")} / ${String(quotes.length).padStart(2, "0")}</span></div>
        <blockquote class="member-quote-card__tc">「${escapeHtml(q.tc)}」</blockquote>
        <p class="member-quote-card__en">${escapeHtml(q.en)}</p>`;
    }

    function renderMiniveNotesAndNav(member, profile) {
      const minive = byId("member-minive-card");
      if (minive) {
        const lore = profile.miniveLore || {};
        minive.innerHTML = `
          <div class="kicker">MINIVE COMPANION · ${escapeHtml(lore.code || member.minive)}</div>
          <div class="minive-plate__emblem" aria-hidden="true">${member.emblemSvg || ""}</div>
          <h3 class="minive-plate__name">${escapeHtml(member.minive)}${lore.nameKr ? ` · ${escapeHtml(lore.nameKr)}` : ""}</h3>
          <div class="minive-plate__desc">${escapeHtml(lore.species || member.miniveDesc)}</div>
          <div class="minive-plate__lore"><p>${escapeHtml(lore.personality || "")}</p>${lore.charmDetail ? `<p>${escapeHtml(lore.charmDetail)}</p>` : ""}${lore.paletteNote ? `<p class="kicker-muted">${escapeHtml(lore.paletteNote)}</p>` : ""}</div>
          <div class="minive-plate__motifs">${(member.motifs || []).map((t) => `<span class="dossier__tag">${escapeHtml(t)}</span>`).join("")}</div>`;
      }
      renderQuoteCard(profile);
      const notesEl = byId("member-atelier-notes");
      if (notesEl) notesEl.innerHTML = (profile.atelierNotes || []).map((n) => `<article class="atelier-note-item"><span class="atelier-note-item__kicker">${escapeHtml(n.kicker)}</span><p class="atelier-note-item__text">${escapeHtml(n.text)}</p></article>`).join("");

      const path = window.location.pathname;
      const { prevId, nextId } = computeMemberAdjacent(memberIds, state.activeMemberId);
      for (const [elId, targetId, dir] of [["member-prev-card", prevId, "← PREVIOUS MUSE"], ["member-next-card", nextId, "NEXT MUSE →"]]) {
        const card = byId(elId), m = membersById.get(targetId);
        if (card && m) {
          card.setAttribute("href", buildMemberPageUrl(m.id, path));
          card.setAttribute("data-member-id", m.id);
          card.innerHTML = `<span class="member-adjacent-card__dir">${dir}</span><strong class="member-adjacent-card__name">${escapeHtml(m.nameEn)}</strong><span class="member-adjacent-card__sub">${escapeHtml(m.nameTc)} · ${escapeHtml(m.frenchTitle)}</span>`;
        }
      }
      const dirStrip = byId("member-directory-strip");
      if (dirStrip) {
        dirStrip.innerHTML = memberIds.map((id) => {
          const m = membersById.get(id);
          if (!m) return "";
          const active = m.id === state.activeMemberId;
          return `<a href="${escapeHtml(buildMemberPageUrl(m.id, path))}" class="member-directory-pill ${active ? "is-active" : ""}" data-member-id="${escapeHtml(m.id)}" ${active ? 'aria-current="page"' : ""}><span>NO. ${escapeHtml(m.roman)}</span><span>${escapeHtml(m.nameTc)} ${escapeHtml(m.nameEn.split(" ").pop())}</span></a>`;
        }).join("");
      }
      document.querySelectorAll(".member-colophon a[data-member-id]").forEach((l) => {
        const id = l.getAttribute("data-member-id");
        if (id) l.setAttribute("href", buildMemberPageUrl(id, path));
      });
    }

    function updateLettersHeaderAndScope(member) {
      const heading = byId("member-letters-heading");
      if (heading) heading.textContent = `給${member.nameTc}的五週年短箋牆`;
      const btn = byId("member-letter-submit");
      if (btn && !state.isSubmittingLetter && cooldown.getRemaining() <= 0) btn.textContent = `封緘並貼上${member.nameTc}短箋牆 →`;
      for (const [elId, scopeVal, label] of [
        ["member-letters-scope-member", "member", `只看給${member.nameTc}`],
        ["member-letters-scope-all", "all", "含 OT6 全團祝福"]
      ]) {
        const el = byId(elId);
        if (el) {
          const active = state.lettersScope === scopeVal;
          el.classList.toggle("is-active", active); el.setAttribute("aria-pressed", String(active)); el.textContent = label;
        }
      }
    }

    function updateLettersSyncPill() {
      const pill = byId("member-letters-sync-status");
      if (!pill) return;
      pill.classList.remove("is-live", "is-offline");
      const live = state.lettersMode === "live";
      pill.classList.add(live ? "is-live" : "is-offline");
      pill.textContent = live ? "LIVE ARCHIVE · 雲端共享（即時同步）" : "LOCAL ARCHIVE · 離線典藏模式";
    }

    const loadOfflineMerged = () => buildOfflineLetters(
      loadJsonArray(STORAGE_KEYS.localLetters),
      loadJsonArray(STORAGE_KEYS.localLiked),
      atelierData.defaultLetters || []
    ).sort((a, b) => getLetterTimeMs(b) - getLetterTimeMs(a));

    const getFilteredLetters = () => state.letters.filter((item) =>
      item && (state.lettersScope === "all" ? (item.to === state.activeMemberId || item.to === "OT6") : item.to === state.activeMemberId));

    function renderLettersList() {
      const listEl = byId("member-letters-list"), emptyEl = byId("member-letters-empty");
      if (!listEl) return;
      const visible = getFilteredLetters();
      if (emptyEl) emptyEl.hidden = visible.length > 0;
      if (visible.length === 0) { listEl.innerHTML = ""; return; }
      listEl.innerHTML = visible.map((letter) => {
        const isOwner = Boolean(!letter.isSeed && (letter.canDelete === true || letter.isOwner === true));
        const isLiked = Boolean(letter.likedByMe);
        return `
          <article class="member-letter-card${isOwner ? " member-letter-card--own" : ""}" data-letter-id="${escapeHtml(letter.id)}">
            <div class="member-letter-card__head">
              <span class="member-letter-card__to">${escapeHtml(letter.toLabel)}</span>
              <span class="letter-note__meta member-letter-card__meta">${isOwner ? '<span class="dossier__tag member-letter-card__own-badge">我的短箋</span>' : ""}<span>${escapeHtml(letter.date)}</span></span>
            </div>
            <p class="member-letter-card__body">${escapeHtml(letter.body)}</p>
            <div class="member-letter-card__foot">
              <span class="member-letter-card__author">— ${escapeHtml(letter.author)}</span>
              <div class="letter-note__actions member-letter-card__actions">
                <button type="button" class="heart-btn${isLiked ? " is-liked" : ""}" data-heart-id="${escapeHtml(letter.id)}" aria-pressed="${isLiked}" aria-label="點亮愛心" ${state.inFlightLikes.has(letter.id) ? "disabled" : ""}>
                  <span aria-hidden="true">${isLiked ? "♥" : "♡"}</span><span>${Math.max(0, Number(letter.hearts) || 0)}</span>
                </button>
                ${isOwner ? `<button type="button" class="delete-note-btn" data-delete-id="${escapeHtml(letter.id)}" aria-label="刪除此則短箋" ${state.inFlightDeletes.has(letter.id) ? "disabled" : ""}>移除</button>` : ""}
              </div>
            </div>
          </article>`;
      }).join("");
    }

    async function loadMemberLetters() {
      const seq = ++state.lettersRequestSeq;
      const targetId = state.activeMemberId;
      const listEl = byId("member-letters-list"), emptyEl = byId("member-letters-empty");
      if (listEl) listEl.setAttribute("aria-busy", "true");

      if (!canUseRemoteApi()) {
        if (seq !== state.lettersRequestSeq || targetId !== state.activeMemberId) return;
        state.lettersMode = "offline"; state.letters = loadOfflineMerged();
        updateLettersSyncPill(); if (listEl) listEl.setAttribute("aria-busy", "false");
        return renderLettersList();
      }
      const apiUrl = state.lettersScope === "all" ? "/api/letters?to=all&sort=newest&limit=30" : `/api/letters?to=${encodeURIComponent(targetId)}&sort=newest&limit=20`;
      try {
        const res = await fetch(apiUrl, { method: "GET", mode: "same-origin", credentials: "same-origin", headers: headers(), cache: "no-store" });
        if (!res.ok) {
          if (res.status === 403 || res.status === 415 || res.status === 429) {
            const errPayload = await res.json().catch(() => null);
            const code = errPayload?.error?.code;
            if (res.status === 429 || code === "FORBIDDEN_ORIGIN" || code === "UNSUPPORTED_MEDIA_TYPE") {
              showToast(resolveApiErrorMessage(res, errPayload, "無法載入短箋，請稍後再試"));
            }
          }
          throw new Error(`HTTP ${res.status}`);
        }
        const payload = await res.json();
        if (!payload?.ok || !Array.isArray(payload.letters)) throw new Error("Invalid letters payload");
        if (seq !== state.lettersRequestSeq || targetId !== state.activeMemberId) return;
        state.lettersMode = "live"; state.letters = payload.letters.map(normalizeLetter);
      } catch {
        if (seq !== state.lettersRequestSeq || targetId !== state.activeMemberId) return;
        state.lettersMode = "offline"; state.letters = loadOfflineMerged();
      } finally {
        if (seq === state.lettersRequestSeq) {
          updateLettersSyncPill(); renderLettersList();
          if (listEl) listEl.setAttribute("aria-busy", "false");
          if (emptyEl) emptyEl.hidden = getFilteredLetters().length > 0;
        }
      }
    }

    async function handleLetterSubmit(e) {
      e.preventDefault();
      if (state.isSubmittingLetter || cooldown.getRemaining() > 0) return;
      const form = byId("member-letter-form"), authorIn = byId("member-letter-author"), bodyIn = byId("member-letter-body"), webIn = byId("member-letter-website"), submitBtn = byId("member-letter-submit"), charCountEl = byId("member-letter-char-count");
      const { member } = getActiveBundle();
      const rawAuthor = authorIn ? authorIn.value : "", rawBody = bodyIn ? bodyIn.value : "", website = webIn ? webIn.value : "";
      const validated = sanitizeAndValidateClientInput(rawAuthor, rawBody);
      if (!validated.ok) {
        showToast(validated.message);
        const cleanAuthor = String(rawAuthor || "").replace(INVISIBLE_BIDI_REGEX, "").trim();
        if ((validated.message.includes("署名") || hasSuspiciousClientContent(cleanAuthor)) && authorIn) authorIn.focus();
        else if (bodyIn) bodyIn.focus();
        return;
      }
      const resetCharCount = () => {
        if (form) form.reset();
        if (charCountEl) { charCountEl.textContent = `0 / ${MAX_BODY_CHARS}`; charCountEl.classList.remove("is-near-limit", "is-at-limit"); }
      };

      if (state.lettersMode === "offline" || !canUseRemoteApi()) {
        const now = new Date();
        const newNote = {
          id: `user-${Date.now()}`, to: member.id, toLabel: RECIPIENT_LABEL_MAP[member.id] || `致 ${member.nameTc}`,
          author: validated.author, date: formatDateFromTimestamp(now), createdAt: now.toISOString(),
          body: validated.body, hearts: 0, userCreated: true, canDelete: true, isSeed: false
        };
        saveJsonArray(STORAGE_KEYS.localLetters, [newNote, ...loadJsonArray(STORAGE_KEYS.localLetters)]);
        const liked = loadJsonArray(STORAGE_KEYS.localLiked).map(String);
        if (!liked.includes(newNote.id)) saveJsonArray(STORAGE_KEYS.localLiked, [...liked, newNote.id]);
        state.letters = loadOfflineMerged();
        resetCharCount(); renderLettersList();
        return showToast(`已將給 ${member.nameTc} 的五週年短箋收錄進本機手札`);
      }

      state.isSubmittingLetter = true;
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "封緘傳送中…"; }
      try {
        const res = await fetch("/api/letters", {
          method: "POST", mode: "same-origin", credentials: "same-origin",
          headers: headers({ "Content-Type": "application/json" }),
          body: JSON.stringify({ to: member.id, author: validated.author, body: validated.body, website })
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.ok || !payload.letter) {
          if (res.status === 429) {
            const sec = parseRetryAfterSeconds(res, 15);
            cooldown.start(sec);
            return showToast(resolveApiErrorMessage(res, payload, `送出過於頻繁，請於 ${sec} 秒後再試`));
          }
          return showToast(resolveApiErrorMessage(res, payload, "無法送出短箋，請稍後再試"));
        }
        const created = normalizeLetter(payload.letter);
        if (member.id === state.activeMemberId) { state.letters = [created, ...state.letters.filter((x) => x.id !== created.id)]; renderLettersList(); }
        resetCharCount();
        showToast(`已將給 ${member.nameTc} 的五週年短箋貼上共享牆`);
      } catch { showToast("暫時無法連線至共享手札伺服器，請稍後再試"); }
      finally {
        state.isSubmittingLetter = false;
        const btn = byId("member-letter-submit");
        if (btn) {
          const rem = cooldown.getRemaining();
          btn.disabled = rem > 0;
          btn.textContent = rem > 0 ? `冷卻中（請稍候 ${rem} 秒）` : `封緘並貼上${getActiveBundle().member.nameTc}短箋牆 →`;
        }
      }
    }

    async function handleHeartClick(letterId, btn) {
      if (!letterId || state.inFlightLikes.has(letterId)) return;
      if (state.lettersMode === "offline" || !canUseRemoteApi()) {
        const liked = loadJsonArray(STORAGE_KEYS.localLiked).map(String);
        saveJsonArray(STORAGE_KEYS.localLiked, liked.includes(letterId) ? liked.filter((x) => x !== letterId) : [...liked, letterId]);
        state.letters = loadOfflineMerged();
        return renderLettersList();
      }
      state.inFlightLikes.add(letterId);
      if (btn) btn.disabled = true;
      try {
        const res = await fetch(`/api/letters/${encodeURIComponent(letterId)}/like`, { method: "POST", mode: "same-origin", credentials: "same-origin", headers: headers() });
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.ok) return showToast(resolveApiErrorMessage(res, payload, "無法更新愛心狀態，請稍後再試"));
        state.letters = state.letters.map((n) => n.id !== letterId ? n : {
          ...n, likedByMe: Boolean(payload.liked),
          hearts: Number.isFinite(Number(payload.hearts)) ? Math.max(0, Math.trunc(Number(payload.hearts))) : n.hearts
        });
      } catch { showToast("連線失敗，無法點亮愛心"); }
      finally { state.inFlightLikes.delete(letterId); renderLettersList(); }
    }

    async function handleDeleteClick(letterId, btn) {
      if (!letterId || state.inFlightDeletes.has(letterId)) return;
      if (state.lettersMode === "offline" || !canUseRemoteApi()) {
        saveJsonArray(STORAGE_KEYS.localLetters, loadJsonArray(STORAGE_KEYS.localLetters).filter((x) => String(x.id) !== letterId));
        saveJsonArray(STORAGE_KEYS.localLiked, loadJsonArray(STORAGE_KEYS.localLiked).filter((id) => String(id) !== letterId));
        state.letters = loadOfflineMerged();
        renderLettersList();
        return showToast("已移除該則短箋");
      }
      state.inFlightDeletes.add(letterId);
      if (btn) btn.disabled = true;
      try {
        const res = await fetch(`/api/letters/${encodeURIComponent(letterId)}`, { method: "DELETE", mode: "same-origin", credentials: "same-origin", headers: headers() });
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.ok) return showToast(resolveApiErrorMessage(res, payload, "無法移除該則短箋，請稍後再試"));
        state.letters = state.letters.filter((item) => item.id !== letterId);
        showToast("已移除該則短箋");
      } catch { showToast("連線失敗，無法移除短箋"); }
      finally { state.inFlightDeletes.delete(letterId); renderLettersList(); }
    }

    function renderActiveMember({ reloadLetters = true } = {}) {
      const { member, profile } = getActiveBundle();
      document.title = `${member.nameTc} ${member.nameEn} — ATELIER IVE 五週年人物專誌`;
      document.querySelector('meta[name="description"]')?.setAttribute("content", profile.metaDescription || member.essay || "");
      bodyEl.dataset.memberId = member.id;
      bodyEl.style.setProperty("--member-bg", member.plateBg || "#F7F1E5");
      bodyEl.style.setProperty("--member-accent", member.plateAccent || "#A67C3B");
      bodyEl.style.setProperty("--member-accent-soft", hexToRgba(member.plateAccent, 0.14));

      const folio = byId("member-folio-no");
      if (folio) folio.textContent = `${profile.monographCode || `MONOGRAPH ${member.roman}`} — ATELIER IVE ARCHIVE`;
      const debut = byId("member-debut-counter");
      if (debut) debut.textContent = `D+${computeDaysSinceDebut(atelierData.debutDate || "2021-12-01").toLocaleString("en-US")} WITH DIVE`;

      renderSwitcher(); updateBiasControls(); renderHero(member, profile);
      renderStoryAndMusic(member, profile); renderMiniveNotesAndNav(member, profile); updateLettersHeaderAndScope(member);
      if (reloadLetters) loadMemberLetters();
    }

    function navigateToMember(nextMemberId, { pushHistory = true } = {}) {
      const cleanId = typeof nextMemberId === "string" ? nextMemberId.trim().toLowerCase() : "";
      if (!membersById.has(cleanId)) return;
      if (pushHistory && window.history?.pushState) window.history.pushState({ memberId: cleanId }, "", buildMemberPageUrl(cleanId, window.location.pathname));
      cooldown.clear(true);
      state.activeMemberId = cleanId; state.quoteIndex = 0;
      renderActiveMember({ reloadLetters: true });
      try { window.scrollTo({ top: 0, behavior: "auto" }); } catch { window.scrollTo(0, 0); }
    }

    document.addEventListener("click", (e) => {
      if (!e || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target?.closest?.("#member-switcher a[data-member-id], #member-prev-card[data-member-id], #member-next-card[data-member-id], #member-directory-strip a[data-member-id]");
      const targetId = link?.getAttribute("data-member-id");
      if (!targetId || !membersById.has(targetId)) return;
      e.preventDefault();
      if (targetId !== state.activeMemberId) navigateToMember(targetId, { pushHistory: true });
      else window.scrollTo({ top: 0, behavior: "auto" });
    });

    window.addEventListener("popstate", () => {
      const resolved = resolveMemberIdFromLocation(window.location.pathname, window.location.search, window.location.hash, memberIds);
      if (resolved.memberId !== state.activeMemberId) {
        cooldown.clear(true); state.activeMemberId = resolved.memberId; state.quoteIndex = 0;
        renderActiveMember({ reloadLetters: true });
      }
    });

    byId("member-bias-btn")?.addEventListener("click", () => {
      const { member } = getActiveBundle();
      state.biasId = member.id; saveBiasAndPassToStorage(member); updateBiasControls();
      showToast(`已將 ${member.nameTc} (${member.nameEn}) 設為本命，並同步至 DIVE 會員卡`);
    });
    byId("member-chord-btn")?.addEventListener("click", () => {
      const { member, profile } = getActiveBundle();
      playChord(profile.chord); pulseSoloVinyl(); showToast(`正在播放 ${member.nameTc} 的專屬沙龍和弦`);
    });
    byId("member-next-quote-btn")?.addEventListener("click", () => {
      const { profile } = getActiveBundle();
      if (!profile.quotes?.length) return;
      state.quoteIndex = (state.quoteIndex + 1) % profile.quotes.length;
      renderQuoteCard(profile);
    });
    for (const [elId, scopeVal] of [["member-letters-scope-member", "member"], ["member-letters-scope-all", "all"]]) {
      byId(elId)?.addEventListener("click", () => {
        if (state.lettersScope === scopeVal) return;
        state.lettersScope = scopeVal;
        updateLettersHeaderAndScope(getActiveBundle().member);
        loadMemberLetters();
      });
    }

    const letterForm = byId("member-letter-form"), letterBody = byId("member-letter-body"), charCountEl = byId("member-letter-char-count");
    const updateCharCount = () => {
      if (!charCountEl) return;
      const len = letterBody ? String(letterBody.value || "").length : 0;
      charCountEl.textContent = `${len} / ${MAX_BODY_CHARS}`;
      charCountEl.classList.toggle("is-near-limit", len >= 220 && len < MAX_BODY_CHARS);
      charCountEl.classList.toggle("is-at-limit", len >= MAX_BODY_CHARS);
    };
    if (letterBody) { letterBody.addEventListener("input", updateCharCount); updateCharCount(); }
    if (letterForm) { letterForm.addEventListener("submit", handleLetterSubmit); letterForm.addEventListener("reset", () => setTimeout(updateCharCount, 0)); }

    const lettersList = byId("member-letters-list");
    lettersList?.addEventListener("click", (e) => {
      const heartBtn = e.target?.closest?.(".heart-btn");
      if (heartBtn && lettersList.contains(heartBtn)) return handleHeartClick(heartBtn.getAttribute("data-heart-id"), heartBtn);
      const delBtn = e.target?.closest?.(".delete-note-btn");
      if (delBtn && lettersList.contains(delBtn)) handleDeleteClick(delBtn.getAttribute("data-delete-id"), delBtn);
    });

    const masthead = byId("member-masthead"), progressBar = byId("member-reading-progress"), backToTopBtn = byId("member-back-to-top");
    const onScroll = () => {
      const top = window.scrollY || document.documentElement.scrollTop || 0;
      const docH = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      if (masthead) masthead.classList.toggle("is-scrolled", top > 24);
      if (progressBar) progressBar.style.width = `${docH > 0 ? Math.min(100, Math.max(0, (top / docH) * 100)) : 0}%`;
      if (backToTopBtn) backToTopBtn.hidden = !(top > 420);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    backToTopBtn?.addEventListener("click", () => {
      const reduced = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
      try { window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" }); } catch { window.scrollTo(0, 0); }
    });

    renderActiveMember({ reloadLetters: true });
    return {
      getState: () => ({ activeMemberId: state.activeMemberId, biasId: state.biasId, quoteIndex: state.quoteIndex, lettersScope: state.lettersScope, lettersMode: state.lettersMode }),
      navigateToMember,
      loadMemberLetters
    };
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initMemberPage);
    else initMemberPage();
  }

  const exportedApi = {
    MEMBER_IDS, STORAGE_KEYS, resolveMemberIdFromLocation, buildMemberPageUrl, resolveRootAssetPath,
    computeMemberAdjacent, computeAgeAndCountdown, hexToRgba, buildHeroContent, getOrCreateDeviceToken,
    validateMemberProfilesData, sanitizeAndValidateClientInput, escapeHtml, initMemberPage
  };
  if (typeof window !== "undefined") window.ATELIER_MEMBER_PAGE = exportedApi;
  if (typeof module !== "undefined" && module.exports) module.exports = exportedApi;
})();
