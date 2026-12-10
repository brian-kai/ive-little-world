# ATELIER IVE — 優雅雜誌風 IVE 五週年典藏小天地

> *Issue No. 05 · Winter 2026 — An Editorial Magazine Sanctuary for DIVE*

**ATELIER IVE** 是一座以法式紙本雜誌（*Kinfolk* × *Vogue* × 高訂沙龍美學）為靈感打造的純靜態 IVE 粉絲典藏網頁，完整收錄 2021 年出道至 2026 年五週年的重要音樂時代與成員人物誌，零前端框架依賴（動效層僅以自架託管的 Anime.js v5 驅動，不使用任何 CDN），可直接部署至 GitHub Pages。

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
- **巡演與舞台典藏畫廊（La Galerie de Scène）**
  - 收錄首爾奧林匹克體操競技場、東京巨蛋、台北林口體育館、芝加哥與歐洲 Lollapalooza、MMA／MAMA 大賞舞台、二專《REVIVE+》Showcase 與五週年紀念舞台共 8 座代表性舞台畫報，並精選 Wikimedia Commons CC 授權真實演出與盛會攝影（含 SVG 線稿徽印與攝影授權署名）。
  - 支援世界巡演／國際音樂節／頒獎典禮／紀念舞台分類篩選與「已收藏舞台」書籤保存，點選畫報可展開對頁節目單（Playbill Modal），支援鍵盤 `←` / `→` / `Esc` 瀏覽、曲目表檢視與一鍵於 ATELIER RADIO 播放對應代表曲目。
- **演唱會專區與上傳室（Concert Vault & Upload Studio · `/concerts`）**
  - 為站長與 DIVE 親自拍攝與收藏的現場演出打造獨立放映室頁面（[`concerts.html`](concerts.html)），支援 **Full Show／Fancam／Festival／Vlog** 分類篩選、即時關鍵字搜尋與日期／標題排序。
  - **全新上傳工作室（Concert Upload Studio）**：支援雙模式上傳與收藏管理：(1) **本機影片檔案**（拖放 / 選擇 MP4 / WebM / MOV 檔案，自動偵測片長與封面，私密保存在瀏覽器 IndexedDB 中，重整不遺失）；(2) **YouTube 雲端同步**（貼上 YouTube 網址或 ID，透過 `/api/concerts` 儲存至雲端資料庫，所有裝置開啟皆可同步觀看）。支援自訂封面圖片、歌單與現場心情記錄，並可直接於放映室刪除個人收藏。
  - 內建 16:9 劇院式暗調播放器彈窗，同時支援本機 Blob / 檔案串流與 `youtube-nocookie.com` 隱私嵌入，並隨片呈現收錄曲目單、原創標籤與鍵盤導航。
- **行動裝置觸控最佳化（Mobile UI/UX Polish）**：專為手機螢幕（`375px`–`430px`）打造精簡單行頂欄、`44×44px` 觸控漢堡選單＋模糊遮罩抽屜與快捷入口、雙欄繆思畫報、底頁式（Bottom-Sheet）人物誌與舞台節目單彈窗（含固定頂端關閉鈕與左右滑動換頁手勢）、水平捲動分類列、DIVE 會員卡預覽優先排版、iOS `16px` 防自動縮放輸入框、`safe-area-inset-bottom` 底部播放器與浮動回頂端按鈕。
- **Anime.js 編輯式動效層（Motion Layer）**：以自架 Anime.js v5 打造首屏 Timeline 依序進場（金色裁切線描繪與封印徽章彈性登場）、卡片牆交錯進場與 hover／點擊彈簧回饋、DIVE 會員卡慣性拖曳回彈、捲動進場與克制視差、彈窗／抽屜／分頁過渡；全面支援 `prefers-reduced-motion` 降級，並具備防卡住看門狗與故障安全回退（詳見〈動效架構〉）。
- **DIVE 專屬互動手札（Le Sanctuaire DIVE）**
  - **今日 Lucky Vicky 靈感籤**：3D 翻牌語錄卡與每日推薦配樂。
  - **DIVE 典藏會員卡工坊**：即時訂製象牙亞麻／絲絨黑曜／玫瑰絲絨三款通行證，支援一鍵匯出 `1200×740` 高解析 PNG 收藏卡。
  - **給 IVE 的五週年共享短箋牆（Lettres à IVE）**：串接 Vercel Serverless Functions (`/api/letters*`) 與雲端 PostgreSQL／本機持久檔案儲存，支援跨訪客即時留言、依成員分類篩選、最新／最多愛心排序、分頁載入、不重複愛心切換、作者專屬刪除（免登入匿名裝置識別碼 `X-Atelier-Device-Token` + HMAC-SHA256 雜湊）、蜜罐與頻率限流防刷機制，並在純靜態環境（如 GitHub Pages）自動降級至 `localStorage` 本地模式。
  - **DIVE 靈魂專輯測驗（L'Examen DIVE）**：透過 6 道法式雜誌心理情境題，分析你的音樂靈魂座標、匹配最具共鳴的 IVE 時代（《LOVE DIVE》／《I've IVE》／《IVE SWITCH》／《IVE EMPATHY》／《REVIVE+》／《Looks Can Kill》）與本命繆思，並支援一鍵播放命定主打歌、套用至 DIVE 會員卡、跳轉黑膠沙龍品讀與匯出 `1200×740` 測驗典藏證書 PNG。

## 專案結構

```text
ive-little-world/
├── index.html                        # 雜誌主頁面（語意化 HTML5，零外部字體 CDN 依賴）
├── member.html                       # 六位繆思個人人物專誌頁（/members/:id）
├── concerts.html                     # 演唱會專區頁面（/concerts，站長現場影像典藏）
├── package.json                      # 開發伺服器、建置驗證與自動化測試指令設定
├── vercel.json                       # Vercel 靜態資源＋Serverless API 部署與快取設定
├── tsconfig.json                     # JSDoc 型別檢查設定（動效模組 strict checkJs）
├── eslint.config.mjs                 # ESLint Flat Config（動效模組採嚴格規則）
├── .env.example                      # 資料庫與限流環境變數範本
├── api/
│   ├── health.js                     # GET /api/health 服務與儲存引擎健康檢查
│   ├── letters/
│   │   ├── index.js                  # GET / POST /api/letters 讀取清單與發表短箋
│   │   └── [id]/
│   │       └── like.js               # POST /api/letters/:id/like 愛心切換
│   ├── letters/[id].js               # DELETE /api/letters/:id 作者驗證移除短箋
│   └── _lib/                         # 共用核心（常數、驗證、防刷限流、HTTP 工具、Schema、File/Postgres Store）
├── styles/
│   ├── fonts.css                     # 內嵌字體宣告（Cormorant Garamond / Noto Serif TC / Plus Jakarta Sans / Noto Sans TC）
│   ├── main.css                      # 優雅雜誌風 Vanilla CSS 設計系統
│   ├── stage-gallery.css             # 巡演與舞台典藏畫廊、舞台節目單彈窗樣式
│   ├── concert-vault.css             # 演唱會專區、放映室卡片網格與劇院播放器樣式
│   ├── soul-quiz.css                 # DIVE 靈魂專輯測驗與結果證書樣式
│   ├── letters-wall.css              # 共享短箋牆同步徽章、排序篩選、骨架與響應式樣式
│   ├── mobile-ux.css                 # 手機版觸控動線、抽屜遮罩、底頁彈窗與安全區排版樣式
│   └── motion.css                    # 動效層樣式（首屏預先隱藏、降級安全網；依模組分區維護）
├── scripts/
│   ├── data.js                       # 2021–2026 IVE 成員、音樂與語錄資料庫
│   ├── stage-data.js                 # 巡演里程碑摘要與 8 大經典舞台檔案資料
│   ├── concert-data.js               # 演唱會專區現場影像清單資料
│   ├── quiz-data.js                  # 靈魂專輯測驗題庫、權重與時代解析資料
│   ├── app.js                        # 核心互動引擎（人物誌、黑膠沙龍、抽籤、會員卡與 ATELIER_API）
│   ├── stage-gallery.js              # 舞台畫廊篩選、收藏持久化與節目單彈窗模組
│   ├── concert-vault.js              # 演唱會專區篩選、搜尋、排序與播放器彈窗控制器
│   ├── soul-quiz.js                  # 靈魂專輯測驗計分、互動面板與 PNG 證書匯出模組
│   ├── letters-client.js             # 共享短箋牆前端控制器（裝置識別碼、API 同步、離線降級）
│   ├── mobile-ux.js                  # 行動裝置手勢切換、抽屜控制、分頁置中與回頂端互動模組
│   ├── motion-preflight.js           # <head> 動效預檢（motion-ok／減少動態效果／4 秒故障安全）
│   ├── motion/                       # Anime.js 動效層（同源 ES Modules，詳見〈動效架構〉）
│   │   ├── index.js                  # 進入點：依序啟動 guards → hero → cards → scroll → overlays
│   │   ├── core.js                   # 共用執行環境（createScope 生命週期與清理、降級、斷路器、ATELIER_MOTION）
│   │   ├── tokens.js                 # Motion Tokens（duration、easing、stagger、spring、位移與上限）
│   │   ├── hero.js · hero-plan.js    # 三頁首屏 Timeline 進場與成員切換過場
│   │   ├── cards*.js                 # 卡片網格交錯進場、hover／點擊彈簧回饋、會員卡拖曳回彈
│   │   ├── scroll.js                 # 區塊捲動進場、編年史時間軸與克制視差
│   │   ├── overlays.js               # 彈窗、抽屜、分頁與篩選切換過渡
│   │   ├── guards.js · guards-debug.js # 防卡住看門狗、列印與 bfcache 安全網、除錯效能探針
│   │   └── vendor/                   # 自架 Anime.js v5.0.1 tree-shaken 打包（含 TypeScript 型別與 MIT 授權）
│   ├── build-anime-vendor.mjs        # 由 node_modules/animejs 產生 vendor 打包並檢查版本漂移
│   ├── dev-server.mjs                # 本機全端開發伺服器（靜態頁面 + /api/* 路由 + Range 串流）
│   └── verify-build.mjs              # 建置與資料交叉驗證（JS/API 語法、資源路徑、HTML ID、CSS、vercel.json）
├── tests/
│   ├── unit/
│   │   ├── stage-gallery.test.mjs    # 舞台畫廊純函式與資料驗證單元測試
│   │   ├── concert-vault.test.mjs    # 演唱會專區純函式與資料驗證單元測試
│   │   ├── soul-quiz.test.mjs        # 靈魂測驗計分、可達性與資料驗證單元測試
│   │   ├── letters-backend.test.mjs  # 後端驗證、限流與 File Store 持久層單元測試
│   │   ├── letters-api.test.mjs      # /api/* HTTP 端點整合測試
│   │   ├── letters-client.test.mjs   # 前端短箋牆輔助函式測試
│   │   ├── mobile-ux.test.mjs        # 手機手勢辨識、抽屜與捲動閾值單元測試
│   │   └── motion-*.test.mjs         # 動效層 vendor／Tokens／核心協定、各模組動效計畫與靜態守則測試
│   ├── formal/
│   │   └── verify-invariants.mjs     # 形式化不變式證明
│   └── e2e/
│       ├── test_site.py              # Playwright 桌面、多訪客與多尺寸手機 UI/UX 端到端測試
│       ├── concert_vault_e2e.py      # 演唱會專區與上傳工作室端到端測試
│       └── motion_e2e.py             # 動效層防護（不卡住、降級、中斷、GPU 屬性、觸控捲動、CLS、列印）
└── assets/
    ├── favicon.svg                   # ATELIER IVE 徽章圖示
    ├── fonts/                        # 全站本地 WOFF2 切分字體（跨地區不依賴 Google Fonts）
    ├── videos/                       # 站長現場錄影 MP4 / WebM 與封面縮圖（含上傳指南 README）
    └── images/
        ├── atelier-cover.jpg         # 封面靜物攝影
        ├── atelier-preface.jpg       # 序言晨光靜物攝影
        ├── members/                  # 六位成員真實寫真（CC BY 3.0 / 4.0）
        │   ├── yujin.jpg
        │   ├── gaeul.jpg
        │   ├── rei.jpg
        │   ├── wonyoung.jpg
        │   ├── liz.jpg
        │   └── leeseo.jpg
        └── stages/                   # 八大典藏舞台真實攝影（Wikimedia Commons CC 授權）
            ├── tokyo-dome-2024.jpg
            ├── taipei-arena-2024.jpg
            ├── kspo-show-what-i-am-2025.jpg
            ├── lolla-chicago-2024.jpg
            ├── lolla-europe-2025.jpg
            ├── mma-daesang-trilogy.jpg
            ├── revive-solo-showcase-2026.jpg
            └── fifth-anniversary-2026.jpg
```

## 動效架構（Anime.js Motion Layer）

動效層以**漸進增強**方式疊加在既有頁面上：不改動版面架構、資料流與原有互動邏輯，動效關閉、降級或失效時網站行為與原本完全相同。

### 相依套件與打包

- **`animejs@5.0.1`**（`dependencies`，精確鎖定版本）：以 `npm run vendor:anime`（esbuild tree-shaking）只打包實際使用的 17 個 API，輸出至 `scripts/motion/vendor/anime.esm.min.js`（約 89 KB／gzip 約 33 KB，完整套件約 131 KB／45 KB），並附 MIT 授權與 TypeScript 型別（`anime.esm.min.d.ts` 直接轉出 `animejs` 官方型別）。網站以同源 ES Module 載入，符合 CSP `script-src 'self'`，不依賴任何 CDN。
- **開發依賴**：`esbuild`（vendor 打包）、`typescript`（`npm run typecheck`，JSDoc strict `checkJs`）、`eslint`、`@eslint/js`、`globals`（`npm run lint`，同時檢查 vendor 與鎖定版本一致）。
- **升級 Anime.js**：修改 `package.json` 版本 → `npm install` → `npm run vendor:anime` → `npm test`。

### 載入與生命週期

1. `<head>` 中的 `scripts/motion-preflight.js` 在首次繪製前判斷：未開啟「減少動態效果」且瀏覽器支援 ES Modules 時，加上 `html.motion-ok`（只有此時才允許預先隱藏進場內容）；若 4 秒內動效模組未成功啟動，自動改為 `html.motion-failsafe` 並立即顯示全部內容。
2. 頁尾以 `<script type="module" async src="scripts/motion/index.js">` 載入動效入口，`<head>` 則以 `<link rel="modulepreload">` 平行預載整個靜態模組圖（入口、各模組與 vendor 共 14 個檔案，由 `npm run build` 檢查與 import 關係一致）。`async` 讓動效模組永遠不會延後 `DOMContentLoaded` 與原有渲染腳本（節流 4G 實測：一般的延遲模組腳本會讓首頁 `DOMContentLoaded` 由約 1.5 秒延至 4.4 秒），預載則讓動效在首次繪製後約 1 秒內啟動、趕上 4 秒故障安全期限；入口仍會等原有腳本完成 `DOMContentLoaded` 渲染後才啟動各模組，確保操作的是已渲染完成的網格與內容；全部模組設定完成後加上 `html.motion-ready`。
3. 每個模組都在獨立的 Anime.js `createScope`（監聽減少動態效果、手機寬度 ≤ 768px、觸控指標、hover 能力）中執行。媒體查詢改變時整個 scope 會先 `revert()`（移除所有 inline 樣式、事件監聽與觀察器）再重建；一次性進場只在首次執行播放，避免重複觸發與記憶體洩漏。
4. 進場協定：預先隱藏的元素帶有 `data-motion-enter`，只有在 `html.motion-ok` 下才由 CSS 隱藏；動畫一律使用明確的 `[from, to]` 值，結束後 `settle()` 標記為 `done` 並清除 inline 動效樣式。

### 模組與職責

| 模組 | 檔案 | 職責 |
| --- | --- | --- |
| core | `scripts/motion/core.js` | 模組生命週期（scope、`ctx.on`／`ctx.observe`／`ctx.transient` 自動清理）、降級偵測、斷路器、`ATELIER_MOTION` 除錯 API |
| tokens | `scripts/motion/tokens.js` | 全站共用的 Motion Tokens |
| guards | `guards.js`、`guards-debug.js` | 防卡住看門狗、bfcache 返回與列印安全網、`will-change` 清理、除錯效能探針 |
| hero | `hero.js`、`hero-plan.js` | 三個頁面的首屏 `createTimeline` 進場與成員切換過場 |
| cards | `cards.js`、`cards-grids.js`、`cards-feedback.js`、`cards-drag.js`、`cards-helpers.js` | 卡片網格／清單交錯進場、hover／點擊／標籤彈簧回饋、會員卡拖曳回彈 |
| scroll | `scroll.js` | 區塊捲動進場、時間軸與克制視差 |
| overlays | `overlays.js` | 彈窗、抽屜、分頁與篩選切換過渡 |
| 樣式 | `styles/motion.css` | 依模組分區維護；所有隱藏內容或中和既有轉場的規則都限定在 `html.motion-ok` 之下 |

### Motion Tokens（`scripts/motion/tokens.js`）

| Token | 值 | 用途 |
| --- | --- | --- |
| `DURATION` | instant 120／fast 220／base 420／slow 640／hero 860／draw 1100 ms | 微互動、一般進場、首屏與線條描繪 |
| `EASE` | `editorial` = `cubic-bezier(0.22, 1, 0.36, 1)`（與 CSS `--ease-editorial` 一致）、`outQuart`、`outCubic`、`inOutQuart`、`inQuad` | 全站統一曲線 |
| `STAGGER` | tight 35／base 60／loose 90 ms，總展開上限 480 ms | 交錯進場（`cappedStaggerStep()` 自動壓縮） |
| `SPRING` | snappy／gentle／bouncy／release（Anime.js `spring()`） | 按壓、hover、徽章彈出與拖曳回彈 |
| `DISTANCE`／`SCALE` | 位移 6–40 px；按壓 0.97、hover 1.02、彈出 1.12、進場 0.96 | 克制的位移與縮放幅度 |
| `PARALLAX`／`SCROLL`／`LIMITS` | 視差最大 36 px（手機 14 px）；捲動進場門檻為視窗 88%；單段進場 ≤ 1.4 秒、單批交錯 ≤ 24 項 | 節奏與效能上限 |

### 各區塊動效摘要

**首屏進場（Hero & Timeline）**
- 首頁 `#cover`：頂欄淡入 → 眉線以 `scaleX` 描出 → 主標題（120ms 起）上浮 → 標題強調字與副標 → CTA 按鈕列 → 目錄；封面大圖（LCP）從不隱藏，只由 1.04 緩緩縮放歸位；金色裁切角線以 `createDrawable` 描繪、封印徽章以彈簧旋轉登場，整段約 1.3 秒內完成。
- 成員頁 `#member-hero`：同樣節奏呈現姓名、譯名、法文稱號、檔案欄位（交錯）、肖像裁切線與徽印彈出；切換成員時播放 ≤ 640ms 的換頁過場，不重疊、不延遲內容更新。
- 演唱會頁：眉線、導言、上傳按鈕與放映室說明欄依序進場，說明欄四角描線。
- LCP 保護：各頁實測的最大內容繪製（LCP）元素從首次繪製起即可見，進場只在其周圍編排：圖片 LCP（首頁封面、成員肖像）只做縮放歸位；文字 LCP（`LCP_TEXT`：首頁導言段落、成員語錄、演唱會主標題）完全不隱藏、不位移，避免等待動效模組載入而延後 LCP。

**卡片牆與微互動（Grids, Cards & Interactions）**
- 交錯進場：六位繆思卡、黑膠時代目錄、舞台畫報與巡演數據、短箋牆、成員頁作品／舞台／短箋／目錄，以及演唱會影片卡。網格捲動到視窗 88% 時依欄列交錯進場；篩選、排序或搜尋重繪時，只為新出現的項目播放短進場（超過 24 項直接顯示）。
- 彈簧回饋（精細指標裝置）：卡片 hover 上浮 6px 並放大 1.02；按鈕保留原本的 1px hover 上浮（改由彈簧驅動）、按下時縮至 0.97；標籤與篩選切換時輕微彈出。觸控裝置維持原有的 CSS `:active` 回饋。
- DIVE 會員卡預覽可拖曳（桌面精細指標）：橡皮筋式跟隨、依速度微傾，放開後以彈簧回到原位。

**捲動進場與彈窗過渡（Scroll & Overlays）**
- 捲動進場：首頁所有 `.reveal` 區塊、成員頁各章節標題、演唱會上傳區與篩選工具列（工具列只淡入，讓觸控目標位置保持穩定）；同時進入視窗的區塊共用交錯節奏。
- 時間軸：首頁五週年編年史與成員里程碑逐項進場，並有一條隨捲動延伸的金色細線（`scaleY`）。
- 克制視差（僅桌面精細指標）：黑膠封套 ±12px、MINIVE 徽記 ±6px。
- 彈窗：人物誌與舞台節目單以彈簧面板進場、內容區塊交錯淡入，左右切換時依方向滑入，關閉時快速收合；演唱會播放器以淡入為主，關閉鈕位置保持穩定。
- 抽屜與面板：手機選單與播放清單項目交錯進場；互動手札分頁、黑膠時代切換、上傳來源分頁、靈魂測驗換題（依方向滑入）與靈感籤背面內容皆有短暫過渡；提示訊息（toast）以彈簧彈出。

**效能與防護（Perf & Guardrails）**
- 載入不阻塞：動效入口為 `async` module，並以 `modulepreload` 預載整個模組圖，不延後 `DOMContentLoaded` 與原有渲染腳本；各頁的文字與圖片 LCP 元素從首次繪製起即可見。
- 防卡住看門狗：進入視窗上方 85% 後仍逾時隱藏的元素會自動顯示（測試中從未觸發）。
- bfcache 返回、列印、減少動態效果與故障安全模式下，所有內容立即可見。
- 所有圖片皆已預留尺寸，圖片載入不造成版面位移；動效 E2E 驗證只寫入 GPU 友善屬性，且觸控捲動不受阻擋。
- 成員頁首屏不位移：`member.html` 的首屏外框與 `scripts/member-page.js` 為預設成員渲染出的內容一致（雙語語錄與六格檔案欄位，由單元測試比對），兩欄撐滿同一列後各自垂直置中（外觀與原本的置中對齊相同），渲染時只替換文字、不推動版面。動效 E2E 要求六位成員的桌面頁 CLS < 0.01：`/members/wonyoung` 的英文姓名在桌面寬度折成兩行，首次繪製時無從得知，約 0.006，其餘約為 0。修改首屏欄位或文案時，請同步更新 `member.html` 的外框。
- 成員頁 784–791px 的殘餘位移（已知取捨）：在靜態外框先繪製、Noto Serif TC 又在首次繪製後才載入的最壞情況下，rei、wonyoung、leeseo 在 784–791px 的 CLS 約 0.010–0.014，略高於 0.01（769–1024px 的其他寬度，六位成員約 0–0.008）。原因有二：(1) Chrome 預設的 `text-spacing-trim: normal` 會在一行排不下時把行尾的「」」改用半形字寬；Noto Serif TC 支援，測試環境的後備字型 WenQuanYi Zen Hei 不支援，所以外框中安俞真的語錄（寬 706.5px）在這個範圍先以後備字型排成兩行，Noto Serif TC 載入後縮成一行（698.9px），下方內容上移 28px（約 0.006，六位成員都有）；(2) rei、leeseo 的語錄比外框多一行（+28px，約 0.004），wonyoung 多 51px（約 0.008）。兩者都無法在不改變載入後外觀的前提下消除：對語錄設定 `text-spacing-trim: space-all` 可讓 786px 的 rei 由 0.0103 降為 0、wonyoung 由 0.0144 降為 0.0028，但安俞真的語錄在 784–791px 會變成兩行，其他標點的半形處理也會一併停用；為語錄預留高度會在較短的語錄下方留白，或把位移挪到渲染時；預先載入外框語錄用到的 Noto Serif TC 子集需要 8 個檔案、約 685KB；`font-display: block` 或 `optional` 會隱藏 LCP 語錄或保留後備字型；依成員輸出各自的 HTML 外框則需要改變架構。後備字型若也支援行尾半形標點，(1) 就不會發生（此環境無法驗證）。動效 E2E 的平板成員頁檢查固定在 900px，不涵蓋這個範圍。
- 成員頁刊頭條不位移：`member.html` 的刊頭條（folio bar）先以「MONOGRAPH I」與固定天數繪製，`scripts/member-page.js` 再寫入成員編號（II–VI 最多寬約 10px）與當日天數。769px 以上、刊頭條內容寬度在 846px 以內時（沒有傳統捲軸的瀏覽器約為視窗 ≤ 919px），天數一律排到第二行（與 891px 以下原本的兩行排版相同），渲染前後高度不變；這個門檻以 container query 量測刊頭條本身的內容寬度，傳統捲軸不會讓它偏移。動效 E2E 另以 900×900 載入六位成員頁（刻意延後 `member-page.js`，讓靜態外框先繪製），同樣要求 CLS < 0.01（修正前 rei、wonyoung、leeseo 約 0.65）。調整刊頭條字級、字距或文案時，請確認最寬的一行（目前約 836px，含 D+3,700 以內的天數）仍小於 846px。
- 首頁刊頭條不位移：`index.html` 的刊頭條先以固定天數（`D+1830 WITH DIVE`）繪製，`scripts/app.js` 再寫入當日天數。D+3,700 以內各天數的寬度最多相差約 11px（D+2,111 最窄、D+3,000 最寬），所以在一行剛好排得下的寬度附近（刊頭條內容寬度約 921–933px，視窗約 1002–1013px，實際範圍隨日期改變），刊頭條原本會在寫入天數後改變行數（高 35px），CLS 約 0.71。現在 769px 以上的行數不再取決於天數：內容寬度 900–927px 時天數一律排到第二行；927px 以上（原本開始排成一行的寬度，D+1,836 需要 926.7px）一律留在第一行，做法是中間欄與天數各加上 `margin-left: -0.5rem`：排得下時 `justify-content: space-between` 會把這段距離還給兩個間距，位置完全不變；超出 16px 以內時仍排成一行，間距縮小但不小於 0.5rem（最寬的天數約需 932.4px）。以修正時的天數（D+1,836）來看，各寬度載入後的外觀與修正前完全相同。門檻同樣以 container query 量測刊頭條本身的內容寬度，並以 `:has(> #debut-day-counter)` 只套用在首頁。動效 E2E 另把時鐘設在 D+3,000（2030-02-16），以 1005 與 1010px 寬載入首頁（刻意延後 `app.js`，讓靜態天數先繪製），要求 CLS < 0.1（修正前約 0.71）。調整首頁刊頭條字級、字距或文案時，請確認前兩欄（目前 778px）小於 900px、最窄的一行（目前約 921px）大於 900px、最寬的一行（目前約 932px）不超過 943px。

### 無障礙與降級設定

- **`prefers-reduced-motion: reduce`**：不加 `motion-ok`，內容從不預先隱藏；不播放進場、視差、彈簧與拖曳，狀態改變即時完成。使用者在瀏覽途中切換系統設定時，也會立即顯示所有內容。
- **僅動畫 GPU 友善屬性**：`transform`、`opacity` 與 SVG `stroke-dashoffset`，不觸發版面重排；SVG 一律使用 `translateX`／`translateY`，避免誤寫 SVG 屬性。
- **不影響內容與操作**：不拆字、不改文字、不改焦點順序與 ARIA；新增的裝飾 SVG 皆為 `aria-hidden`、不佔版面（無 CLS）；觸控與滾輪監聽一律 passive，不阻擋手機捲動；拖曳只在精細指標裝置啟用。
- **失效保護**：動效模組拋出錯誤時觸發斷路器（`html.motion-off`），還原所有動畫並顯示全部內容；動效腳本未載入時 4 秒後 failsafe；看門狗會自動顯示逾時仍被隱藏的元素；列印與 bfcache 返回頁面時立即完成所有動畫。

### 除錯

- `window.ATELIER_MOTION`：`version`、`modules`、`page`、`enabled`、`reduced`、`isIdle()`、`whenIdle()`、`pending()`、`revealAll()`、`disable(reason)`。
- 在網址加上 `?motion-debug`（或設定 `localStorage.atelierMotionDebug = "1"`）可在主控台查看進場期間的長任務、同時進行的動畫數與 CLS。

## 本機開發與全端預覽

安裝依賴並啟動內建全端伺服器（含前端靜態頁面與 `/api/*` 共享短箋牆後端，預設使用 `.data/letters.json` 持久化保存）：

```bash
npm install
npm run dev
```

啟動後於瀏覽器開啟 `http://127.0.0.1:3000`。若要自訂設定可複製 `.env.example` 為 `.env.local`（或設定環境變數 `DATABASE_URL`、`ATELIER_TOKEN_SECRET`）。

> 若僅以純靜態伺服器（如 `python3 -m http.server 8000` 或 GitHub Pages）開啟頁面，短箋牆會自動偵測並切換至 `LOCAL ARCHIVE · 本機暫存` 模式，確保網站隨時可正常瀏覽與互動。

## 後端 API 端點一覽

| 方法與路徑 | 說明 | 必要 Header |
| --- | --- | --- |
| `GET /api/health` | 檢查服務狀態與目前儲存引擎（`postgres` / `file` / `memory`） | — |
| `GET /api/letters?to=all&sort=newest&limit=50&offset=0` | 取得短箋列表、各成員分類統計與分頁資訊 | `X-Atelier-Device-Token`（選填，用於標記 `likedByMe` 與 `canDelete`） |
| `POST /api/letters` | 發表新短箋（含字數清理、蜜罐、重複提交防護與限流） | `X-Atelier-Device-Token` |
| `POST /api/letters/:id/like` | 切換愛心狀態並即時回傳最新計數 | `X-Atelier-Device-Token` |
| `DELETE /api/letters/:id` | 刪除原發表裝置建立的短箋（精選短箋受保護） | `X-Atelier-Device-Token` |

## 建置驗證與自動化測試

專案使用 Node.js 內建測試工具與 Python Playwright 進行完整驗證：

```bash
# 程式碼檢查（ESLint，動效模組採嚴格規則）並確認 Anime.js vendor 打包與鎖定版本一致
npm run lint

# JSDoc 型別檢查（tsc，動效模組 strict checkJs）
npm run typecheck

# 執行靜態與後端建置驗證（JS/API 語法、資源路徑、HTML ID、CSS 括號平衡、vercel.json、資料交叉驗證與動效模組匯入／vendor 檢查）
npm run build

# 執行單元與 API 整合測試（Stage Gallery、Soul Quiz、Shared Letters 後端/API/前端模組與動效層）
npm run test:unit

# 形式化不變式證明
npm run verify:formal

# 執行端到端與多訪客跨裝置隔離、桌面/行動裝置響應式及動效層防護測試
npm run test:e2e

# 依序執行 lint → typecheck → build → 單元 → 形式化證明 → E2E
npm test
```

## 部署至 Vercel（含雲端共享資料庫）

1. 將本儲存庫匯入 **Vercel** 專案（會自動套用 `vercel.json` 並安裝 `pg`）。
2. 在 Vercel **Storage** 連接任一相容 PostgreSQL 資料庫（如 **Neon** 或 **Supabase**），或於 **Settings → Environment Variables** 設定：
   - `DATABASE_URL`（或 `POSTGRES_URL`）：雲端 PostgreSQL 連線字串（首次請求時會自動建立 `api/_lib/schema.sql` 資料表與精選種子短箋）。
   - `ATELIER_TOKEN_SECRET`（建議設定）：用於為訪客匿名裝置識別碼與 IP 進行 HMAC-SHA256 雜湊的自訂密鑰。
3. 部署完成後，打開短箋牆即可看到 `LIVE ARCHIVE · 雲端共享` 徽章，所有訪客都能共同留言與點亮愛心。

## 純靜態部署至 GitHub Pages

若僅需純前端靜態頁面（短箋牆自動啟用 `localStorage` 本地模式）：

1. 前往本儲存庫的 **Settings → Pages**。
2. 在 **Build and deployment → Source** 選擇 **Deploy from a branch**。
3. Branch 選擇 `main`，資料夾選擇 `/ (root)` 後儲存。
4. 數分鐘後即可透過 `https://brian-kai.github.io/ive-little-world/` 瀏覽。

---

*Unofficial fan-curated editorial tribute created for DIVE.*
