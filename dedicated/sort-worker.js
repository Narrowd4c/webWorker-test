// worker 檔案裡沒有 window / document，只有 self
self.onmessage = (event) => {
  const { cmd, payload } = event.data;
  if (cmd !== 'sort') return;

  const start = performance.now();
  const sorted = [...payload].sort((a, b) => a - b);
  const cost = (performance.now() - start).toFixed(1);

  self.postMessage({ sorted, cost });
};
