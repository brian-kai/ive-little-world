# 演唱會專區影像存放區 · Concert Vault Media Guide

這個資料夾用來存放站長親自拍攝、剪輯或收藏的 **IVE 演唱會本機影片與封面縮圖**。

> **目前資料夾內的 `sample-*.mp4` 與 `sample-*-poster.jpg` 為系統預載的示範樣本**（在 `scripts/concert-data.js` 中標記有 `"sample"` 標籤）。當你準備好上傳自己的影片時，可以隨時將示範檔案與示範資料移除。

---

## 步驟一：放入你的本機影片與封面縮圖

1. 將轉檔好的影片（`.mp4` 或 `.webm`）放進 `assets/videos/`，例如：
   - `assets/videos/2026-taipei-dome-full.mp4`
   - `assets/videos/2026-taipei-dome-poster.jpg`（建議準備 16:9 封面圖，如 `.jpg` / `.webp`）
2. 檔名建議使用**小寫英文、數字與連字號 `-`**，避免空白與特殊符號。

> ⚠️ **Vercel 單檔上限提醒（100 MB）**
> 本站部署於 Vercel 靜態託管平台（且 `vercel.json` CSP 限制 `media-src 'self'`，無法直接嵌入第三方空間的 `.mp4` 連結）：
> - 單支本機影片檔案請控制在 **100 MB 以內**（建議 **50 MB 以下** 以確保 Git 推送與載入流暢）。
> - 若是數十分鐘～兩小時的 **4K / 高畫質完整場次**（超過 100 MB），強烈建議先上傳至 **YouTube** 並將隱私設定為 **「不公開（Unlisted）」**，再於步驟二直接貼上 YouTube 連結即可！

---

## 步驟二：在 `scripts/concert-data.js` 新增一筆資料

打開 [`scripts/concert-data.js`](../../scripts/concert-data.js)，在 `CONCERT_DATA.concerts` 陣列中加入一筆物件：

### 方式 A：使用本機影片（`.mp4` / `.webm`）

```js
{
  id: "taipei-arena-2026-encore",
  title: "台北小巨蛋 · 安可大合唱",
  subtitle: "2026 SHOW WHAT I AM — Section 2B Row 5",
  date: "2026-08-12", // 必須為 YYYY-MM-DD 格式
  venue: "Taipei Arena",
  city: "Taipei",
  category: "fancam", // 可選: "full-show" | "fancam" | "festival" | "vlog"
  source: {
    type: "local",
    src: "assets/videos/2026-taipei-arena-encore.mp4",
    poster: "assets/videos/2026-taipei-arena-encore-poster.jpg"
  },
  duration: "04:32", // 格式為 MM:SS 或 H:MM:SS
  description: "安可曲全場粉紅手燈海，最後一段應援聲超震撼。",
  setlist: ["After LIKE", "I AM"],
  tags: ["taipei", "encore", "fancam"]
}
```

### 方式 B：貼上 YouTube 連結（適合大型完整場次）

本站已設定 Content-Security-Policy 允許 `https://www.youtube-nocookie.com` 與縮圖 `https://i.ytimg.com`，支援標準網址、短網址、`shorts`、`embed` 或 11 碼影片 ID：

```js
{
  id: "seoul-encore-full-cam",
  title: "首爾安可場 · 完整舞台紀錄",
  subtitle: "Full Concert Cam — Unlisted Archive",
  date: "2026-09-01",
  venue: "KSPO Dome",
  city: "Seoul",
  category: "full-show",
  source: {
    type: "youtube",
    src: "https://youtu.be/你的11碼影片ID"
    // poster 可省略，系統會自動抓取 YouTube 縮圖；也可指定本地 assets/videos/xxx.jpg
  },
  duration: "1:42:15",
  description: "上傳至 YouTube 不公開清單的完整紀錄。",
  setlist: ["I AM", "HEYA", "LOVE DIVE", "After LIKE"],
  tags: ["seoul", "full-show", "youtube"]
}
```

---

## 步驟三：驗證與部署

完成編輯後，在專案根目錄執行：

```bash
npm run build
npm run test:unit
```

確認 `CONCERT_DATA` 欄位格式、本機檔案路徑與 YouTube ID 皆驗證通過後，即可提交並部署上線。

---

## 建議轉檔規格（FFmpeg 參考）

若原始手機／相機錄影檔過大，可使用以下參數壓縮為網頁最佳相容格式（**H.264 + AAC MP4**，並啟用 `faststart` 讓瀏覽器能即時讀取影片長度並邊播邊載）：

```bash
ffmpeg -i input.mov \
  -vf "scale='min(1920,iw)':-2,format=yuv420p" \
  -c:v libx264 -profile:v main -preset medium -crf 24 \
  -c:a aac -b:a 128k \
  -movflags +faststart \
  assets/videos/your-clip.mp4
```

擷取第 3 秒作為封面縮圖：

```bash
ffmpeg -ss 3 -i assets/videos/your-clip.mp4 -frames:v 1 -q:v 3 assets/videos/your-clip-poster.jpg
```
