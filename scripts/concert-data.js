/* ==========================================================================
   ATELIER IVE — Concert Vault Data · 演唱會專區資料
   站長親自拍攝 / 收藏的演唱會影像清單。
   Pure static dataset exported for both browser & Node unit verification.

   ➜ 新增影片的完整步驟請見 assets/videos/README.md
   ➜ Each entry:
      {
        id:          "kebab-case-unique-id",
        title:       "顯示標題",
        subtitle:    "副標 / English accent",
        date:        "YYYY-MM-DD",
        venue:       "場館",
        city:        "城市",
        category:    "full-show" | "fancam" | "festival" | "vlog",
        source:      { type: "local",   src: "assets/videos/xxx.mp4", poster: "assets/videos/xxx.jpg" }
                  or { type: "youtube", src: "https://youtu.be/XXXXXXXXXXX" },
        duration:    "MM:SS"（長片可用 "H:MM:SS"）,
        description: "一段介紹",
        setlist:     ["曲目一", "曲目二"],
        tags:        ["tag", ...]
      }

   ⚠ 目前的項目皆為「示範樣本」(tags 含 "sample")，上傳自己的影片後即可刪除。
   ========================================================================== */

const CONCERT_DATA = {
  intro: {
    eyebrow: "CONCERT VAULT · 演唱會專區",
    title: "Front Row Diaries · 我的現場影像收藏",
    lede:
      "從應援棒的光海到安可時的最後一聲合唱——這裡收藏我親自走進場館、親手錄下的每一段 IVE 現場。按下播放，回到那個夜晚。"
  },

  categories: [
    { id: "full-show", label: "FULL SHOW · 完整場次" },
    { id: "fancam", label: "FANCAM · 直拍" },
    { id: "festival", label: "FESTIVAL · 音樂節" },
    { id: "vlog", label: "VLOG · 追星紀錄" }
  ],

  concerts: [
    {
      id: "sample-showcase-rehearsal",
      title: "示範影片 · Showcase Rehearsal",
      subtitle: "SAMPLE 01 — Local MP4 Playback Demo",
      date: "2026-09-14",
      venue: "Atelier Hall",
      city: "Taipei",
      category: "full-show",
      source: {
        type: "local",
        src: "assets/videos/sample-showcase-rehearsal.mp4",
        poster: "assets/videos/sample-showcase-rehearsal-poster.jpg"
      },
      duration: "00:05",
      description:
        "這是一段 5 秒的本機示範短片（彩色測試畫面），用來展示「自己上傳的 MP4」在播放器中的效果。把你錄下的完整場次放進 assets/videos/ 後，替換這一筆即可。",
      setlist: ["ELEVEN", "LOVE DIVE", "After LIKE", "I AM", "HEYA"],
      tags: ["sample", "demo", "local", "showcase"]
    },
    {
      id: "sample-fancam-encore",
      title: "示範影片 · Encore Fancam",
      subtitle: "SAMPLE 02 — Vertical Memories, Horizontal Frame",
      date: "2026-10-03",
      venue: "Starlight Arena",
      city: "Kaohsiung",
      category: "fancam",
      source: {
        type: "local",
        src: "assets/videos/sample-fancam-encore.mp4",
        poster: "assets/videos/sample-fancam-encore-poster.jpg"
      },
      duration: "00:05",
      description:
        "安可直拍的示範格式：本機 MP4 + JPG 封面。建議以 H.264 / AAC、1080p 以下輸出，並加上 faststart 讓影片能邊下載邊播放。",
      setlist: ["Kitsch", "Off The Record"],
      tags: ["sample", "demo", "local", "encore", "直拍"]
    },
    {
      id: "sample-festival-night",
      title: "示範影片 · Summer Festival Night",
      subtitle: "SAMPLE 03 — Same Clip, Festival Category",
      date: "2025-08-16",
      venue: "Seaside Open-Air Stage",
      city: "Busan",
      category: "festival",
      source: {
        type: "local",
        src: "assets/videos/sample-showcase-rehearsal.mp4",
        poster: "assets/videos/sample-showcase-rehearsal-poster.jpg"
      },
      duration: "00:05",
      description:
        "同一支示範短片也能被多筆資料引用——這筆用來示範「音樂節」分類與篩選功能。",
      setlist: ["Baddie", "Either Way", "I AM"],
      tags: ["sample", "demo", "local", "summer"]
    },
    {
      id: "sample-youtube-love-dive",
      title: "YouTube 嵌入示範 · LOVE DIVE",
      subtitle: "SAMPLE 04 — Paste a YouTube Link (watch?v=)",
      date: "2024-05-04",
      venue: "YouTube",
      city: "Online",
      category: "vlog",
      source: {
        type: "youtube",
        src: "https://www.youtube.com/watch?v=Y8JFxS1HlDo"
      },
      duration: "03:00",
      description:
        "大型影片（超過 100MB）建議上傳到 YouTube 並設為「不公開」，再把連結貼到 source.src。播放器會自動改用 youtube-nocookie.com 隱私模式嵌入。",
      setlist: ["LOVE DIVE"],
      tags: ["sample", "youtube", "mv"]
    },
    {
      id: "sample-youtube-after-like",
      title: "YouTube 嵌入示範 · After LIKE",
      subtitle: "SAMPLE 05 — Short Link (youtu.be) Works Too",
      date: "2023-11-25",
      venue: "YouTube",
      city: "Online",
      category: "festival",
      source: {
        type: "youtube",
        src: "https://youtu.be/F0B7HDiY-10"
      },
      duration: "02:57",
      description:
        "支援 youtube.com/watch、youtu.be 短網址、/embed/、/shorts/ 以及單純的 11 碼影片 ID。未設定 poster 時會自動使用 YouTube 縮圖。",
      setlist: ["After LIKE"],
      tags: ["sample", "youtube", "mv"]
    }
  ]
};

if (typeof window !== "undefined") window.CONCERT_DATA = CONCERT_DATA;
if (typeof module !== "undefined" && module.exports) module.exports = CONCERT_DATA;
