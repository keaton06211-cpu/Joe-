# Joeの日本語単語帳 — PWA 部署說明

## 📱 部署後可做的事
- 手機瀏覽器開啟網址，點「加到主畫面」即可像 App 一樣使用
- 支援離線使用（Service Worker 快取）
- localStorage 自動儲存，不怕重整遺失
- 匯出 / 匯入 JSON 備份，換手機也能同步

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
