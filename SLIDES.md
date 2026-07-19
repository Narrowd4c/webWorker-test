# Web Worker 兩部曲：Dedicated / Service

給一年經驗的 Vue 前端工程師：從 Dedicated Worker 到 Service Worker，搞懂兩種 Worker 各自解決什麼問題、怎麼寫、會踩什麼坑。

---

## 開場：為什麼需要 Worker

瀏覽器的 JavaScript 主執行緒（Main Thread）同時負責：執行你的 JS、計算 Vue 的 reactivity 與虛擬 DOM、處理使用者輸入、還有畫面的 layout / paint。任何一件事跑太久，其他事情都得排隊——這就是「掉幀」「按鈕沒反應」的根本原因。

Web Worker 讓你在**背景執行緒**跑 JS，跟主執行緒之間用訊息傳遞（`postMessage`）溝通，彼此不共享記憶體、不搶主執行緒的時間。今天要講的兩種 Worker 解決的問題完全不同：

| 種類 | 誰能連上它 | 典型用途 | 生命週期 |
|---|---|---|---|
| **Dedicated Worker** | 只有建立它的那個 tab / page | 單一頁面的重運算（解析、排序、圖片處理） | 跟著頁面存活，關掉分頁就消失 |
| **Service Worker** | 整個 origin，甚至頁面沒開著也在 | 離線快取、PWA、推播通知、攔截 fetch | 獨立於任何頁面，由瀏覽器排程啟停 |

> **先破一個常見誤解：** 兩者都不是「執行緒」的封裝而已——它們是完全不同的瀏覽器物件與生命週期模型。Dedicated Worker 是「訊息傳遞的運算環境」，Service Worker 是「攔截網路請求的代理」，用途幾乎不重疊。

---

## 01 · Dedicated Worker

最常用、也是理解 Worker 概念的基礎。建立即用，`postMessage` 傳資料、`onmessage` 收資料，全部非同步。

### 先破一個常見誤解：Promise 不是 Worker

很多人以為「非同步」跟「並行」是同一件事，包一層 `async/await` 或 `Promise` 就能避免卡頓——不是的。**Promise 解決的是「等待期間不卡住」，並沒有換執行緒**：`.then()` 的 callback 執行時，依然要回到**同一條主執行緒**排隊；只有 Worker 才是真的另外開一條 OS thread，跟主執行緒同時跑。

**Promise 包裝：一樣會卡**

```js
new Promise((resolve) => {
  data.sort((a, b) => a - b); // 還是同步、還是主執行緒
  resolve();
}).then(() => renderList());
// UI 一樣凍結整段排序的時間
```

**Worker：真的不會卡**

```js
worker.postMessage({ payload: data });
// 排序在另一條 thread 跑，主執行緒同時間
// 還能處理輸入、更新畫面
```

| | Promise / async-await | Worker |
|---|---|---|
| 解決什麼 | 「等待」不卡住（I/O、timer） | 「運算」不卡住（CPU 密集） |
| 執行緒數量 | 1 條（主執行緒） | 2 條以上 |
| callback 執行在哪 | 回到主執行緒排隊執行 | 在 worker 自己的執行緒執行 |
| 兩件事會同時發生嗎 | 不會，只是插空隙 | 會，真的同時 |
| 能救同步重運算嗎 | 不能，包再多層一樣卡 | 能 |

> **現場實測數據：** demo 專案的 Dedicated Worker 頁面有三顆按鈕（主執行緒排序 / Promise 包裝排序 / Worker 排序），旁邊搭配一個 `requestAnimationFrame` 計數器（不能用 CSS `transform` 動畫來看，那種動畫會被丟給 compositor thread，主執行緒卡住它也不會停）。實測：主執行緒排序時 rAF 掉到 ~2.5 fps，Promise 包裝排序同樣掉到 ~1.8 fps，Worker 排序維持 ~52 fps。

### 基本用法

**main.js**

```js
// 建立 worker，指向獨立的檔案，且必須是 module 或 classic script
const worker = new Worker('./sort-worker.js', { type: 'module' });

// 送資料給 worker（會被結構化複製，不是傳參考）
worker.postMessage({ cmd: 'sort', payload: bigArray });

// 收 worker 算完的結果
worker.onmessage = (event) => {
  const { sorted } = event.data;
  renderList(sorted); // 這裡才碰 DOM，主執行緒完全沒被卡住
};

worker.onerror = (err) => console.error('worker 掛了：', err.message);

// 用完記得關掉，釋放資源
// worker.terminate()
```

**sort-worker.js**

```js
// worker 檔案裡沒有 window、沒有 document，只有 self
self.onmessage = (event) => {
  const { cmd, payload } = event.data;
  if (cmd === 'sort') {
    const sorted = [...payload].sort((a, b) => a - b); // 假設是重運算
    self.postMessage({ sorted });
  }
};
```

### postMessage 傳的是「複製」，不是「參考」

資料會經過 Structured Clone Algorithm 深拷貝，物件、Array、Map、Set 都可以傳，但 **function、DOM 節點、Vue 的 reactive proxy 不行**——這是新手最常踩的坑：把一個 `ref()` 或 reactive 物件直接丟進 `postMessage`，會拋錯或行為怪異，記得先 `toRaw()` 或手動轉成 plain object。

**大量資料時：Transferable Objects**

正常 `postMessage` 會經過 Structured Clone Algorithm 深拷貝——在記憶體裡整份複製一次。物件、Array 這種小資料複製很便宜，但如果是一個裝了 50MB 影像 pixel 資料的 `ArrayBuffer`，深拷貝就要配置新記憶體、逐 byte 複製、序列化再反序列化，可能要幾十到上百毫秒，而且複製期間兩份資料同時佔記憶體。

用第二參數把所有權「轉移」給對方，不搬動任何 byte，速度接近瞬間，不管資料多大：

```js
worker.postMessage({ buf }, [buf]);
```

轉移之後，原本那個 `buf` 變數在主執行緒還存在，但會變成 **detached（分離）狀態**——`byteLength` 變成 `0`，任何存取都拿不到資料，不會報錯但東西已經不在那裡了：

```js
const buf = new ArrayBuffer(1024);
worker.postMessage({ buf }, [buf]);

console.log(buf.byteLength); // 0，已經被轉移走了，不能再讀寫
```

這是刻意設計的安全機制：如果轉移後兩條執行緒還能同時讀寫同一塊記憶體，就會出現資料競爭（race condition），跟 JS 單執行緒的心智模型互相矛盾，所以規範直接設計成「轉移即失去所有權」。

目前可轉移的型別主要是 `ArrayBuffer`、`MessagePort`、`ImageBitmap`、`OffscreenCanvas`；一般 plain object、Array 還是只能走深拷貝，沒有轉移選項。典型使用場景是 Canvas 像素資料、WebAssembly 記憶體 buffer、大型音訊/影片 buffer——資料量大、且處理完不需要原本那份的情境。

**Worker 裡不能做的事**

- 不能碰 `document` / DOM
- 不能用 `window`（要用 `self`）
- 不能直接 `alert()`、操作 localStorage 同步 API
- `fetch`、`WebSocket`、`IndexedDB` 都可以用

> **Vue 專案裡怎麼接？** 用 Vite 的話有原生語法 `import MyWorker from './my.worker.js?worker'`，拿到的就是 worker constructor，包成一個 composable（例如 `useSortWorker()`），在 `onUnmounted` 裡 `terminate()`，避免記憶體洩漏。今天的範例先用最原始的 `new Worker(url)` 讓你看清楚底層行為，之後套進專案只是換個匯入方式。

---

## 02 · Service Worker

這是兩者中概念差最多的一個：Service Worker 不共享 UI 的生命週期，它常駐在瀏覽器背景，攔截整個 origin 的 `fetch` 請求，是 PWA 離線能力、推播通知的基礎。

### 先破兩個常見誤解

**誤解一：跟 Dedicated Worker 是同一類東西。** 名字都叫 worker，但用途完全不重疊——Dedicated Worker 是拿來做**運算**的背景執行緒，Service Worker 是站在瀏覽器與網路中間的**代理**，它甚至攔不到自己頁面的 CPU 密集運算，只攔得到 `fetch` 這一件事。

**誤解二：跟瀏覽器原生 HTTP Cache 是同一回事。** 兩者都會讓「不用打網路就有回應」，差異在於**誰做決定**：

| | 瀏覽器 HTTP Cache | Service Worker + Cache Storage |
|---|---|---|
| 誰決定要不要用快取 | 伺服器（response header 如 `Cache-Control`） | 你寫的 JS 邏輯，完全自己決定 |
| 能離線時還回應嗎 | 不行，快取過期或沒設定就一定要連網 | 可以，你可以強制「永遠先回快取」 |
| 能攔截、改寫回應嗎 | 不行 | 可以，甚至可以自己組一個假回應 |
| 要自己寫程式碼維護嗎 | 不用，瀏覽器自動處理 | 要，install/activate/fetch 都要自己寫 |

> **一句話分清楚：** HTTP Cache 是瀏覽器**被動**照著伺服器說的規則做；Service Worker 是你**主動**寫程式碼決定每一個請求要不要打網路、打不到網路時要回什麼——這正是 PWA 能離線運作的關鍵，單靠 HTTP Cache 做不到。

### 生命週期：register → install → activate → 開始攔截

1. **register** — 頁面主動註冊，告訴瀏覽器「這支 sw.js 要接管本頁」
2. **install** — 下載完成後觸發一次，適合預先快取靜態資源
3. **waiting** — 新版本裝好了，但舊版還在服務現有分頁，先待命
4. **activate** — 舊分頁都關掉／或呼叫 `skipWaiting` 後，新版接管，清理舊快取
5. **fetch** — 之後每個網路請求都會先經過這裡，你可以決定回應來源

**main.js（在 app 進入點註冊一次）**

```js
if ('serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('/sw.js')
    .then((reg) => console.log('SW 註冊成功', reg.scope))
    .catch((err) => console.error('SW 註冊失敗', err));
}
```

**sw.js（Cache-First 範例，最基本的離線策略）**

```js
const CACHE_NAME = 'app-shell-v1';
const ASSETS = ['/', '/index.html', '/assets/app.js', '/assets/app.css'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  // 版本升級時，清掉舊版快取
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((cached) => cached ?? fetch(event.request))
  );
});
```

**三種快取策略，選對場景**

- **Cache First**：靜態資源（JS/CSS/字型）— 快，但版本要靠檔名 hash 更新
- **Network First**：API 資料 — 拿到最新資料，離線時退回快取
- **Stale-While-Revalidate**：先回快取讓畫面秒開，背景偷偷更新快取

**最容易踩的坑**

- 改了 sw.js，使用者**不會馬上**用到新版——舊 SW 還在服務分頁，要重新整理兩次或呼叫 `skipWaiting()`
- 本機開發用 `http://localhost` 沒問題，**正式環境必須是 HTTPS**
- 快取策略沒設好，會讓使用者永遠看到舊版 UI（俗稱「SW 快取地獄」）

> **在 Vue 專案裡：** 幾乎不會手寫上面這份 sw.js。實務上用 `vite-plugin-pwa`（背後是 Workbox）自動產生、自動處理版本更新提示，今天手刻是為了讓你看懂它幫你做了什麼，出事時才知道去哪裡查。

### DevTools 測離線的方法

1. 打開 DevTools（`Cmd+Option+I` / `F12`）
2. 切到 **Network** 分頁
3. 找到上方工具列預設寫 **No throttling** 的下拉選單，點開它
4. 選 **Offline**

之後所有網路請求都會被瀏覽器直接判定失敗（模擬斷網），除非有 Service Worker 攔截並用 `caches.match()` 回應。`Application → Service Workers` 分頁裡也有一個效果相同的 `Offline` checkbox。

> 這個開關只影響瀏覽器的網路層，不會關掉 Service Worker 本身——SW 是不是能回應完全看 `fetch` handler 裡的邏輯，跟 Network 面板無關。Safari 沒有這個下拉選單，要測得用系統層級關網路。

---

## 總結：選哪一種，看你要解決的是「運算」還是「網路」

| | Dedicated Worker | Service Worker |
|---|---|---|
| 解決什麼 | 單頁重運算卡 UI | 離線快取、PWA、推播 |
| 溝通方式 | postMessage / onmessage | 攔截 fetch 事件 |
| 存活範圍 | 單一頁面 | 整個 origin，頁面關了也在 |
| 瀏覽器支援 | 非常廣 | 現代瀏覽器都支援（需 HTTPS） |
| Vue 專案怎麼用 | `?worker` + composable | `vite-plugin-pwa` |

### 現場練習建議

- **Dedicated**：拿一段「計算 100 萬筆資料的總和」丟主執行緒 vs 丟 worker，直接讓學員看畫面卡不卡。
- **Service**：註冊 SW 快取首頁後，開 DevTools 切 Offline，重新整理，畫面依然能開。

---

## 對應的可執行 Demo

專案內 `dedicated/`、`service/` 兩個資料夾各自對應 Dedicated Worker 與 Service Worker，`pnpm dev` 啟動後從 `index.html` 點進去即可操作。
