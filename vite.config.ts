import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** 빌드 결과를 모두 미리 받아 두는 서비스 워커를 만든다. 오프라인에서도 시험을 볼 수 있다. */
function offline(): Plugin {
  return {
    name: 'bonryeong-offline',
    apply: 'build',
    generateBundle(_, bundle) {
      // 글꼴 조각은 수백 개라 처음 쓸 때 저장한다
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && !/\.woff2?$/.test(f));
      const assets = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png', ...files.map((f) => `/${f}`)];
      const version = Date.now().toString(36);
      const sw = `const CACHE = 'bonryeong-${version}';
const ASSETS = ${JSON.stringify(assets)};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('/')));
    return;
  }
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && /\/assets\//.test(req.url)) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
    },
  };
}

export default defineConfig({
  plugins: [react(), offline()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  worker: { format: 'es' },
});
