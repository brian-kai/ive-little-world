# ATELIER IVE — 優雅雜誌風 IVE 五週年典藏小天地

> *Issue No. 05 · Winter 2026 — An Editorial Magazine Sanctuary for DIVE*

**ATELIER IVE** 是一座以法式紙本雜誌（*Kinfolk* × *Vogue* × 高訂沙龍美學）為靈感打造的純靜態 IVE 粉絲典藏網頁，完整收錄 2021 年出道至 2026 年五週年的重要音樂時代與成員人物誌，零外部框架依賴，可直接部署至 GitHub Pages。

## 內容亮點

- **封面特集 & 總編序言（Cover Story & Preface）**
  - 動態即時計算自 `2021.12.01` 出道以來的 `D+XXXX WITH DIVE` 同行天數。
  - 象牙棉紙微紋理、暖調洞石與鎏金排印美學、經典雜誌首字下沉與閱讀進度金線。
- **六位繆思人物誌（Les Six Muses）**
  - 收錄安俞真、金秋天、直井怜、張員瑛、Liz、李賢瑞六位成員出席國際時尚與品牌活動的真實高畫質寫真（Wikimedia Commons CC BY 3.0／4.0 授權），搭配細緻內框與對頁檔案視窗。
  - 點擊可開啟書冊對頁式人物檔案（支援鍵盤 `←` / `→` / `Esc` 切換），含生日倒數、MINIVE 官方角色、專屬象徵印記與《REVIVE+》個人獨唱曲，並可設定「我的本命 Bias」（即時同步至會員卡）。
- **典藏音樂沙龍（Salon de Vinyle）**
  - 深焙炭黑對比聽音空間，完整收錄 2021《ELEVEN》至 2026《REVIVE+》與《Looks Can Kill》共 10 個韓國音樂時代。
  - 支援正規／迷你／單曲分類篩選、黑膠唱盤旋轉動畫、一鍵播放各時代官方主打歌曲、以及官方 MV 快捷入口。
- **ATELIER RADIO 官方背景音樂播放器（YouTube + Spotify）**
  - 左下角極簡黑金浮動播放器與頂欄快捷 `BGM` 切換鈕，收錄 12 首 IVE 官方歌曲（*LOVE DIVE*、*I AM*、*REBEL HEART*、*ATTITUDE*、*BANG BANG*、*BLACKHOLE*、*Looks Can Kill*、*XOXZ*、*HEYA*、*Either Way*、*After LIKE*、*ELEVEN*），支援曲目切換、自動連播、音量記憶與 **Spotify 官方歌單** 雙來源切換。
- **五年璀璨編年史（Chronique 2021–2026）**
  - 梳理從七日一位神話、東京巨蛋、Lollapalooza 到二專六人獨唱與九張百萬銷量的里程碑。
- **DIVE 專屬互動手札（Le Sanctuaire DIVE）**
  - **今日 Lucky Vicky 靈感籤**：3D 翻牌語錄卡與每日推薦配樂。
  - **DIVE 典藏會員卡工坊**：即時訂製象牙亞麻／絲絨黑曜／玫瑰絲絨三款通行證，支援一鍵匯出 `1200×740` 高解析 PNG 收藏卡。
  - **給 IVE 的五週年短箋牆**：依成員分類篩選、愛心點亮與瀏覽器本地持久保存。

## 專案結構

```text
ive-little-world/
├── index.html                   # 雜誌主頁面（語意化 HTML5，零外部字體 CDN 依賴）
├── vercel.json                  # Vercel 靜態部署與字體長效快取設定
├── styles/
│   ├── fonts.css                # 內嵌字體宣告（Cormorant Garamond / Noto Serif TC / Plus Jakarta Sans / Noto Sans TC）
│   └── main.css                 # 優雅雜誌風 Vanilla CSS 設計系統
├── scripts/
│   ├── data.js                  # 2021–2026 IVE 成員、音樂與語錄資料庫
│   └── app.js                   # 互動引擎（人物誌、黑膠沙龍、抽籤、Canvas 匯出、短箋牆）
└── assets/
    ├── favicon.svg              # ATELIER IVE 徽章圖示
    ├── fonts/                   # 全站本地 WOFF2 切分字體（跨地區不依賴 Google Fonts）
    └── images/
        ├── atelier-cover.jpg    # 封面靜物攝影
        ├── atelier-preface.jpg  # 序言晨光靜物攝影
        └── members/             # 六位成員真實寫真（CC BY 3.0 / 4.0）
            ├── yujin.jpg
            ├── gaeul.jpg
            ├── rei.jpg
            ├── wonyoung.jpg
            ├── liz.jpg
            └── leeseo.jpg
```

## 本機預覽

專案不需任何建置工具，直接使用任一靜態伺服器即可開啟：

```bash
python3 -m http.server 8000
```

接著在瀏覽器開啟 `http://localhost:8000`。

## 部署至 GitHub Pages

1. 前往本儲存庫的 **Settings → Pages**。
2. 在 **Build and deployment → Source** 選擇 **Deploy from a branch**。
3. Branch 選擇 `main`，資料夾選擇 `/ (root)` 後儲存。
4. 數分鐘後即可透過 `https://brian-kai.github.io/ive-little-world/` 瀏覽。

---

*Unofficial fan-curated editorial tribute created for DIVE.*
