import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { root, readJson, writeLocalFile } from './lib.mjs';

const record = path.join(root, '.local', 'preview-server.json');
const endpoint = '/__dais/preview-id';

// Выполняется в документе. Нужен видимый текст или графика именно внутри экрана.
export function inspectScreen(slug) {
  if (document.querySelector('vite-error-overlay, [data-preview-error]')) return 'error';
  if (slug === null) return [...document.querySelectorAll('main.gallery .prototype-card[href^="#/"]')].some(visible) ? 'ready' : 'loading';
  const screen = document.querySelector('[data-prototype]');
  if (screen?.getAttribute('data-prototype') !== slug) return 'loading';
  function visible(element) {
    return element?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && element.getBoundingClientRect().width > 0;
  }
  const texts = document.createTreeWalker(screen, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const text = texts.currentNode;
    if (text.textContent.trim() && visible(text.parentElement)) return 'ready';
  }
  return [...screen.querySelectorAll('img,svg,canvas,input,textarea,select,button')].some(visible) ? 'ready' : 'waiting';
}

// Только для проверочного окна в Xvfb. Уникальный заголовок отличает его от стартовой вкладки.
function signalWindow(marker, inspect) {
  let failed = false;
  const fail = () => { failed = true; };
  addEventListener('error', fail);
  addEventListener('unhandledrejection', fail);
  setInterval(() => {
    const state = failed ? 'error' : inspect(location.hash.slice(2) || null);
    const title = marker + '-' + state;
    if (document.title !== title) document.title = title;
  }, 100);
}

export function previewServer() {
  return {
    name: 'dais-preview-server',
    transformIndexHtml(_html, { server, originalUrl }) {
      if (!server || !originalUrl?.includes('__dais_check=')) return;
      const marker = new URL(originalUrl, 'http://localhost').searchParams.get('__dais_check');
      if (!/^dais-[a-f0-9]{32}$/.test(marker)) return;
      return [{ tag: 'script', injectTo: 'head-prepend',
        children: '(' + signalWindow + ')(' + JSON.stringify(marker) + ', ' + inspectScreen + ')' }];
    },
    configureServer(server) {
      const http = server.httpServer;
      if (!http) return;
      const id = randomUUID();
      server.middlewares.use(endpoint, (_req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.end(id);
      });
      http.once('listening', () => {
        const address = http.address();
        if (typeof address !== 'object' || !address) return;
        const url = 'http://127.0.0.1:' + address.port;
        writeLocalFile(record, JSON.stringify({ url, id }));
      });
    },
  };
}

export async function activePreview() {
  const saved = readJson(record);
  if (!saved || !/^http:\/\/127\.0\.0\.1:\d+$/.test(saved.url)) return;
  try {
    const response = await fetch(saved.url + endpoint, { redirect: 'error', signal: AbortSignal.timeout(1500) });
    if (response.ok && await response.text() === saved.id) return saved;
  } catch { /* Запись остаётся после остановки Vite. */ }
}

export async function refreshPreview(before) {
  const current = await activePreview();
  if (!before || (current && current.id !== before.id)) return current;
  // Vite сам перезапускает принадлежащий проекту сервер при изменении своего конфига.
  const now = new Date();
  fs.utimesSync(path.join(root, 'vite.config.ts'), now, now);
  for (let attempt = 0; attempt < 30; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 200));
    const next = await activePreview();
    if (next && next.id !== before.id) return next;
  }
  throw new Error('Vite не подтвердил перезапуск. Запустите npm run dev из этой папки и проверьте вариант.');
}
