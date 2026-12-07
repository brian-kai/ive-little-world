"use strict";

const RECIPIENTS = Object.freeze([
  Object.freeze({ id: "OT6", label: "致 IVE 全體 (OT6)", toLabel: "致 IVE 全體" }),
  Object.freeze({ id: "yujin", label: "致 安俞真 (AN YUJIN)", toLabel: "致 安俞真" }),
  Object.freeze({ id: "gaeul", label: "致 金秋天 (GAEUL)", toLabel: "致 金秋天" }),
  Object.freeze({ id: "rei", label: "致 直井怜 (REI)", toLabel: "致 直井怜" }),
  Object.freeze({ id: "wonyoung", label: "致 張員瑛 (JANG WONYOUNG)", toLabel: "致 張員瑛" }),
  Object.freeze({ id: "liz", label: "致 金志垣 (LIZ)", toLabel: "致 Liz" }),
  Object.freeze({ id: "leeseo", label: "致 李賢瑞 (LEESEO)", toLabel: "致 李賢瑞" })
]);

const RECIPIENT_MAP = Object.freeze(
  RECIPIENTS.reduce((acc, item) => ((acc[item.id] = item.toLabel), acc), {})
);
const RECIPIENT_KEYS = Object.keys(RECIPIENT_MAP);

const SEED_LETTERS = Object.freeze([
  Object.freeze({
    id: "seed-1",
    to: "OT6",
    toLabel: "致 IVE 全體",
    author: "台北的 DIVE · Claire",
    date: "2026.12.01",
    createdAt: "2026-12-01T00:00:00.000Z",
    body: "五週年快樂！從 2021 年冬天聽到《ELEVEN》開始，到今年二專每個人都有自己的 Solo、看著妳們站上越來越大的舞台，謝謝六位女孩一直用最優雅又真誠的音樂陪我度過無數個加班的夜晚。",
    hearts: 24,
    isSeed: true
  }),
  Object.freeze({
    id: "seed-2",
    to: "wonyoung",
    toLabel: "致 張員瑛",
    author: "Lucky DIVE · Mavis",
    date: "2026.12.02",
    createdAt: "2026-12-02T00:00:00.000Z",
    body: "每當生活遇到小小的不順心，都會想起員瑛說的 Lucky Vicky 哲學，心境立刻變得輕盈許多。〈8〉真的百聽不厭，希望妳永遠健康快樂、閃閃發亮！",
    hearts: 19,
    isSeed: true
  }),
  Object.freeze({
    id: "seed-3",
    to: "yujin",
    toLabel: "致 安俞真",
    author: "安狗狗守護者 · Kai",
    date: "2026.12.03",
    createdAt: "2026-12-03T00:00:00.000Z",
    body: "謝謝俞真總是這麼可靠地帶領著 IVE，舞台上〈Force〉的爆發力真的太震撼，私下的笑容又治癒到不行。下一次巡演一定會在台下為妳用力揮舞應援棒！",
    hearts: 16,
    isSeed: true
  }),
  Object.freeze({
    id: "seed-4",
    to: "liz",
    toLabel: "致 Liz",
    author: "起司貓小粉絲 · Yun",
    date: "2026.12.03",
    createdAt: "2026-12-03T01:00:00.000Z",
    body: "Liz 的歌聲永遠是最溫柔的避風港，〈Unreal〉與〈Either Way〉是我手機裡循環最多次的歌。期待妳未來寫下更多動人的旋律！",
    hearts: 14,
    isSeed: true
  })
]);

const LIMITS = Object.freeze({
  authorMax: 24,
  bodyMin: 4,
  bodyMax: 260,
  maxBodyBytes: 16384,
  defaultLimit: 50,
  maxLimit: 100,
  duplicateWindowMs: 5 * 60 * 1000
});

const DEVICE_TOKEN_REGEX = /^[A-Za-z0-9_-]{16,128}$/;
const DEFAULT_AUTHOR = "匿名 DIVE";
const RECIPIENT_SET = new Set(RECIPIENT_KEYS);

function hasRecipient(id) {
  return typeof id === "string" && RECIPIENT_SET.has(id);
}

function createEmptyCounts() {
  const counts = { all: 0 };
  for (let i = 0; i < RECIPIENT_KEYS.length; i += 1) counts[RECIPIENT_KEYS[i]] = 0;
  return counts;
}

function formatLetterView(letter, likedByMe, viewerHash, createdIso) {
  return {
    id: letter.id,
    to: letter.to,
    toLabel: letter.toLabel,
    author: letter.author,
    date: letter.date,
    createdAt: createdIso || letter.createdAt,
    body: letter.body,
    hearts: Math.max(0, Number(letter.hearts) || 0),
    likedByMe: Boolean(likedByMe),
    canDelete: Boolean(!letter.isSeed && viewerHash && letter.authorHash && letter.authorHash === viewerHash),
    isSeed: Boolean(letter.isSeed)
  };
}

function formatConcertView(item, canDelete) {
  const src = (item.source && item.source.src) || item.source_src || item.youtubeId || "";
  return {
    id: item.id,
    title: item.title,
    subtitle: item.subtitle || "",
    date: item.date || item.concert_date,
    venue: item.venue,
    city: item.city || "",
    category: item.category,
    source: {
      type: (item.source && item.source.type) || item.source_type || "youtube",
      src,
      poster: `https://i.ytimg.com/vi/${src}/hqdefault.jpg`
    },
    duration: item.duration || "",
    description: item.description || "",
    setlist: item.setlist || [],
    tags: item.tags || [],
    origin: "cloud",
    canDelete: Boolean(canDelete),
    createdAt: item.createdAt || item.created_at
  };
}

module.exports = {
  RECIPIENTS,
  RECIPIENT_MAP,
  SEED_LETTERS,
  LIMITS,
  DEVICE_TOKEN_REGEX,
  DEFAULT_AUTHOR,
  hasRecipient,
  createEmptyCounts,
  formatLetterView,
  formatConcertView
};
