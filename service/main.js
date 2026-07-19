const API_URL = 'https://jsonplaceholder.typicode.com/todos/1';

const statusEl = document.querySelector('#sw-status');
const logEl = document.querySelector('#log');
const fetchBtn = document.querySelector('#fetch-btn');
const clearBtn = document.querySelector('#clear-btn');
const unregisterBtn = document.querySelector('#unregister-btn');

function log(msg) {
  const line = document.createElement('div');
  line.className = 'line';
  line.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
  logEl.prepend(line);
}

if (!('serviceWorker' in navigator)) {
  statusEl.textContent = '此瀏覽器不支援 Service Worker';
  statusEl.className = 'badge warn';
} else {
  navigator.serviceWorker
    .register('./sw.js', { type: 'module' })
    .then((reg) => {
      statusEl.textContent = 'SW 已註冊';
      statusEl.className = 'badge ok';
      log(`Service Worker 註冊成功，scope: ${reg.scope}`);
    })
    .catch((err) => {
      statusEl.textContent = 'SW 註冊失敗';
      statusEl.className = 'badge warn';
      log(`註冊失敗：${err.message}`);
    });
}

fetchBtn.addEventListener('click', async () => {
  const start = performance.now();
  const res = await fetch(API_URL);
  const cost = (performance.now() - start).toFixed(1);
  const fromSW = res.headers.get('x-from-sw-cache') === 'true';
  const data = await res.json();
  log(`${fromSW ? '⚡ 命中 SW 快取' : '🌐 打了真實網路'}，耗時 ${cost}ms，title: ${data.title}`);
});

clearBtn.addEventListener('click', async () => {
  const keys = await caches.keys();
  await Promise.all(keys.map((k) => caches.delete(k)));
  log('已清空所有 Cache Storage');
});

unregisterBtn.addEventListener('click', async () => {
  const reg = await navigator.serviceWorker.getRegistration();
  if (reg) {
    await reg.unregister();
    log('Service Worker 已 unregister，重新整理頁面才會完全生效');
  }
});
