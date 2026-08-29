# Web Worker 兩部曲 — Dedicated / Service

給一年經驗 Vue 工程師的深入實作分享，用兩個可執行的 Demo 說明 Dedicated Worker 與 Service Worker 各自解決的問題。

## Demo 內容

### 01 · Dedicated Worker
排序大量資料，比較主執行緒同步排序、`Promise` 包裝排序、Worker 排序三種方式下 UI 是否會卡頓。

- `dedicated/main.js`：建立 Worker 並用 `postMessage` 溝通
- `dedicated/sort-worker.js`：實際在 Worker 執行緒中執行排序

### 02 · Service Worker
註冊 Service Worker 攔截 API 請求並快取，可在 DevTools 切換 Offline 觀察離線行為。

- `service/main.js`：註冊 Service Worker
- `service/sw.js`：攔截 fetch、快取策略

> 需要 HTTPS 或 localhost 才能註冊 Service Worker。

## 開始使用

```bash
pnpm install
pnpm dev
```

啟動後開啟瀏覽器進入 `index.html`，點選對應連結進入各自的 Demo。

## 專案結構

```
.
├── index.html          # Demo 入口頁
├── dedicated/           # Dedicated Worker 範例
├── service/              # Service Worker 範例
├── debounce.js          # debounce / throttle 工具函式
├── SLIDES.md             # 簡報逐頁內容
└── GEMINI_PROMPT.md   # 用 Gemini 生成簡報的 prompt 集
```

## 相關資源

- `SLIDES.md`：完整簡報逐頁講稿內容
- `GEMINI_PROMPT.md`：用 Google 簡報 Gemini 側邊欄逐頁生成簡報的 prompt
