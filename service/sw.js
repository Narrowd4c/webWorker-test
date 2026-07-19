import axios from 'axios';

// Service Worker 裡沒有 XMLHttpRequest，axios 預設 adapter 會直接失敗，
// 必須明確指定改用 fetch adapter —— 這是把既有 axios 邏輯搬進 SW 常踩的坑。
const api = axios.create({ adapter: 'fetch' });

const CACHE_NAME = 'api-cache-v1';
const TARGET_HOST = 'jsonplaceholder.typicode.com';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // 只攔截測試用的 API 請求，其餘（含 index.html、main.js）交給瀏覽器原生處理
  if (!request.url.includes(TARGET_HOST)) return;

  event.respondWith(handleApiRequest(request));
});

async function handleApiRequest(request) {
  const cache = await caches.open(CACHE_NAME);

  // 1. Cache First：有快取就直接回，完全不打網路
  const cached = await cache.match(request.url);
  if (cached) {
    console.log('[SW] serve from cache:', request.url);
    return cached;
  }

  // 2. 沒快取才透過 axios 打一次網路，存進快取供下次使用
  console.log('[SW] no cache, fetching:', request.url);
  try {
    const res = await api.get(request.url);
    const response = new Response(JSON.stringify(res.data), {
      headers: {
        'Content-Type': 'application/json',
        'x-from-sw-cache': 'false',
      },
    });

    // 快取裡存的版本標記成「未來會是快取命中」，方便 demo 用 header 分辨
    const cachedResponse = new Response(JSON.stringify(res.data), {
      headers: {
        'Content-Type': 'application/json',
        'x-from-sw-cache': 'true',
      },
    });
    cache.put(request.url, cachedResponse);

    return response;
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
