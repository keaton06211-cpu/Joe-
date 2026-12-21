# 設定 Google 登入（備份到 Google 雲端硬碟）

App 用你自己的 Google Cloud 專案登入 Google，只能看到 App 自己建立的備份檔，看不到雲端硬碟裡的其他檔案。以下步驟只要做一次。

1. 打開 https://console.cloud.google.com ，用你的 Google 帳號建立一個新專案（名稱例如 `joe-tangocho`）。
2. 左側選單「API 和服務」→「程式庫」，搜尋 **Google Drive API**，按「啟用」。
3. 「OAuth 同意畫面」（新版叫 Google Auth Platform）：
   - 使用者類型選「外部」，填 App 名稱和你的 Email。
   - 「資料存取／範圍」加入 `https://www.googleapis.com/auth/drive.file`。
   - 「目標對象／測試使用者」加入你自己的 Gmail。維持「測試中」狀態就可以。
4. 「憑證」→「建立憑證」→「OAuth 用戶端 ID」，應用程式類型選「網頁應用程式」：
   - 已授權的 JavaScript 來源：`https://joe-gamma-eight.vercel.app`
   - 已授權的重新導向 URI：`https://joe-gamma-eight.vercel.app/`（結尾要有斜線）
   - 想先在 Vercel 預覽版測試，就把預覽網址也照同樣格式各加一行。
5. 建好後複製「用戶端 ID」（結尾是 `.apps.googleusercontent.com`）。這個 ID 不是密碼，放在網站裡沒關係。
6. 到 Vercel 這個專案 →「Settings」→「Environment Variables」，新增：
   - Name：`VITE_GOOGLE_CLIENT_ID`
   - Value：剛才複製的用戶端 ID
   - Production 和 Preview 都勾選，儲存後重新部署一次。

完成後打開 App，點「G 登入 Google」，登入後就能用「☁ 備份」和「↓ 還原」。從 iPhone 主畫面打開也一樣，會跳到 Google 登入頁，登入完自動回到 App。登入大約一小時後會過期，下次備份時再點一下 Google 帳號就好。
