import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        dedicated: resolve(__dirname, 'dedicated/index.html'),
        service: resolve(__dirname, 'service/index.html'),
      },
    },
  },
});
