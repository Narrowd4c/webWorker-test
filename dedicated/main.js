const btnMain = document.querySelector('#btn-main');
const btnPromise = document.querySelector('#btn-promise');
const btnWorker = document.querySelector('#btn-worker');
const btnCancel = document.querySelector('#btn-cancel');
const logEl = document.querySelector('#log');

function log(msg) {
  const line = document.createElement('div');
  line.className = 'line';
  line.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
  logEl.prepend(line);
}

function makeBigArray(size = 3_000_000) {
  return Array.from({ length: size }, () => Math.random() * size);
}

// --- rAF 計數器：callback 一定跑在主執行緒，主執行緒被卡住時會確實停止累加 ---
const rafCounterEl = document.querySelector('#rafCounter');
let rafCount = 0;
function tickRaf() {
  rafCount += 1;
  rafCounterEl.textContent = rafCount;
  requestAnimationFrame(tickRaf);
}
requestAnimationFrame(tickRaf);

// --- 主執行緒排序：故意示範會卡住 UI 的寫法 ---
btnMain.addEventListener('click', () => {
  log('主執行緒開始排序 300 萬筆資料…（rAF 計數器這時候會停止累加）');
  const data = makeBigArray();
  const start = performance.now();
  data.sort((a, b) => a - b);
  const cost = (performance.now() - start).toFixed(1);
  log(`主執行緒排序完成，耗時 ${cost}ms（過程中畫面完全沒反應）`);
});

// --- Promise 包裝排序：故意示範「非同步包裝救不了同步重運算」 ---
// Promise 只是排程手法，.then() callback 還是回到同一條主執行緒排隊執行，
// 排序本身依然是同步、佔用主執行緒，rAF 計數器一樣會凍結。
btnPromise.addEventListener('click', () => {
  log('用 Promise 包住排序…（rAF 計數器一樣會凍結，因為還是同一條執行緒）');
  const start = performance.now();
  new Promise((resolve) => {
    const data = makeBigArray();
    data.sort((a, b) => a - b); // 這裡還是同步、還是主執行緒
    resolve();
  }).then(() => {
    const cost = (performance.now() - start).toFixed(1);
    log(`Promise 包裝的排序完成，耗時 ${cost}ms（過程中畫面一樣沒反應）`);
  });
});

// --- Worker 排序：UI 保持順暢 ---
let worker = null;

function ensureWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./sort-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (event) => {
    const { cost } = event.data;
    log(`worker 排序完成，耗時 ${cost}ms（過程中轉圈完全沒停）`);
  };
  worker.onerror = (err) => log(`worker 發生錯誤：${err.message}`);
  return worker;
}

btnWorker.addEventListener('click', () => {
  const w = ensureWorker();
  log('丟給 worker 排序 300 萬筆資料…（rAF 計數器應該持續累加）');
  const data = makeBigArray();
  w.postMessage({ cmd: 'sort', payload: data });
});

btnCancel.addEventListener('click', () => {
  if (!worker) return log('目前沒有活著的 worker');
  worker.terminate();
  worker = null;
  log('worker 已被 terminate()');
});
