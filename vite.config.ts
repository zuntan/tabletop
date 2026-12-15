import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { buildCommit } from './scripts/build-info.mjs';

export default defineConfig(({mode})=>({
  define: { __TABLETOP_COMMIT__: JSON.stringify(buildCommit(fileURLToPath(new URL('.', import.meta.url)))) },
  base:mode==='pages'||mode==='desktop'?'./':'/',
  server: { host: '127.0.0.1' },
  build: {
    outDir:mode==='desktop'?'dist-desktop':mode==='pages'?'dist-pages':'dist',
    target: 'es2022',
    rollupOptions: { ...(mode==='desktop'?{input:{preview:fileURLToPath(new URL('./preview.html',import.meta.url)),overview:fileURLToPath(new URL('./overview.html',import.meta.url)),main:fileURLToPath(new URL('./index.html',import.meta.url)),panel:fileURLToPath(new URL('./panel.html',import.meta.url)),modal:fileURLToPath(new URL('./modal.html',import.meta.url))}}:{}), output: { banner: '/*! Tabletop: third-party code is mechanically bundled/minified. Copyrights, licenses and source availability: licenses/THIRD_PARTY_NOTICES.txt in this distribution */' } },
  },
}));
