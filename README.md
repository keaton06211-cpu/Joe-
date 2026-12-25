# Joeの日本語単語帳 — PWA 部署說明

## 📱 部署後可做的事
- 手機瀏覽器開啟網址，點「加到主畫面」即可像 App 一樣使用
- 支援離線使用（Service Worker 快取）
- localStorage 自動儲存，不怕重整遺失
- 匯出 / 匯入 JSON 備份，換手機也能同步
- 每日單字：打開 App 自動加入 `public/daily-words.json` 裡當天的新單字

---

## 🚀 部署到 Vercel（免費，推薦）

### 方法一：GitHub + Vercel 自動部署

1. 將此資料夾上傳到 GitHub（新建 repository）
2. 前往 [vercel.com](https://vercel.com) 登入（可用 Google 帳號）
3. 點「New Project」→ 選剛才建的 GitHub repo
4. Framework 選「Vite」，其餘預設即可
5. 點「Deploy」，約 1 分鐘完成
6. 取得網址（如 `https://joe-tangocho.vercel.app`）

### 方法二：Vercel CLI 一行部署

```bash
# 安裝 Vercel CLI
npm install -g vercel

# 進入專案資料夾
cd joe-tangocho

# 安裝依賴
npm install

# 部署
vercel --prod
```

---

## 💻 本機開發預覽

```bash
cd joe-tangocho
npm install
npm run dev
# 開啟 http://localhost:5173
```

## 🏗️ 建置

```bash
npm run build
# 產出在 dist/ 資料夾
```

---

## 📲 安裝到手機主畫面

### Android（Chrome）
1. Chrome 開啟 App 網址
2. 右上角三點選單 → 「新增到主畫面」
3. 確認 → 主畫面出現圖示，點擊全螢幕開啟 ✓

### iPhone（Safari）
1. Safari 開啟 App 網址
2. 底部分享鈕（方框+箭頭）→「加入主畫面」
3. 右上角「新增」→ 主畫面出現圖示 ✓

---

## ☁ Google 登入與備份

備份到 Google 雲端硬碟需要一個 Google OAuth 用戶端 ID，設定步驟見 [GOOGLE_SETUP.md](GOOGLE_SETUP.md)。
在 Vercel 設定環境變數 `VITE_GOOGLE_CLIENT_ID` 後重新部署即可。

## 📅 每日單字

`public/daily-words.json` 裡每天一個批次（`date` 為 YYYY-MM-DD）。App 每次打開或回到前景時會讀這個檔案，
把日期不晚於今天的單字加進單字本（`accent` 是重音，數字陣列，例如 `[2,1]`；已在單字本裡但還沒有重音的字會自動補上）。
加入時：已經有的（同單字＋讀音）會跳過，刪掉的也不會再加回來，複習進度不受影響。

```json
{ "date": "2026-12-21", "level": "N2", "words": [
  { "no": 409, "word": "…", "reading": "…", "accent": [0], "meaning": "…", "pos": "名", "example": "…", "exampleMeaning": "…" }
] }
```

## 📁 專案結構

```
joe-tangocho/
├── public/
│   └── favicon.svg
├── src/
│   ├── main.jsx       # React 入口
│   └── App.jsx        # 主應用程式
├── index.html
├── vite.config.js     # Vite + PWA 設定
└── package.json
```

## 問 AI 和卡片圖片（Vercel 環境變數）

這兩個功能走 Vercel 伺服器端（`api/ask.js`、`api/image.js`），金鑰只放在 Vercel，不放在這個公開 repo。

在 Vercel 專案「joe」→ Settings → Environment Variables 新增（Production 和 Preview 都勾）：

| 名稱 | 用途 | 去哪裡拿 |
|---|---|---|
| `GEMINI_API_KEY` | 問 AI；也用來判斷單字適合配什麼圖 | Google AI Studio（免費） |

加完後到 Deployments 對最新一次部署按 Redeploy，新的變數才會生效。

卡片圖片預設從 Wikimedia Commons 找（不用金鑰），圖片下方標示作者和授權。若之後拿到 Pexels 金鑰，可另設 `IMAGE_SOURCE=pexels` 和 `PEXELS_API_KEY` 改用 Pexels。
