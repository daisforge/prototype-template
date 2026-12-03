/** Быстрая проверка живого экрана через установленный Chromium и встроенный WebSocket Node. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { root } from './lib.mjs';
import { selectPrototype } from './prototypes.mjs';
import { activePreview } from './preview-server.mjs';

function browserPath() {
  const windows = process.platform === 'win32';
  const names = windows ? ['msedge.exe', 'chrome.exe', 'chromium.exe']
    : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'];
  const windowsDrive = process.env.SystemDrive || path.parse(process.env.SystemRoot || os.homedir()).root;
  const installDirs = windows ? [
    process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.ProgramW6432, process.env.LOCALAPPDATA,
    path.join(windowsDrive, path.sep, 'Program Files (x86)'), path.join(windowsDrive, path.sep, 'Program Files'),
    path.join(os.homedir(), 'AppData', 'Local'),
  ] : [];
  const candidates = [
    process.env.CHROMIUM_EXECUTABLE_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/opt/Sberbrowser/sberbrowser/sberbrowser-browser',
    ...installDirs.filter(Boolean).flatMap(dir =>
      ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe'].map(file => path.join(dir, file))),
    ...(process.env.PATH ?? '').split(path.delimiter).filter(path.isAbsolute).flatMap(dir => names.map(name => path.join(dir, name))),
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try { fs.accessSync(candidate, fs.constants.X_OK); return candidate; } catch { /* Следующий кандидат */ }
  }
  throw new Error('Браузер не найден. Укажите CHROMIUM_EXECUTABLE_PATH или откройте экран инструментом клиента.');
}

// Выполняется в документе. Нужен видимый текст или графика именно внутри экрана.
function inspectScreen(slug) {
  if (document.querySelector('vite-error-overlay, [data-preview-error]')) return 'error';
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

async function check(slug, screenshot) {
  const server = await activePreview();
  if (!server) throw new Error('Запустите npm run dev в папке этого проекта.');
  const executable = browserPath();
  const url = server.url + '/#/' + slug;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-preview-'));
  const child = spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0', '--window-size=1440,1000', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
  let launchError;
  child.once('error', error => { launchError = error; });
  let socket;
  let nextId = 0;
  const pending = new Map();
  function command(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('Браузер не ответил на ' + method)); }, 12_000);
      pending.set(id, message => {
        clearTimeout(timer);
        if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  try {
    const launchDeadline = Date.now() + 30_000;
    const portFile = path.join(profile, 'DevToolsActivePort');
    while (!fs.existsSync(portFile)) {
      if (launchError || child.exitCode !== null || Date.now() > launchDeadline) throw new Error('Не удалось запустить браузер: ' + (launchError?.message ?? executable));
      await delay(80);
    }
    const port = fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0];
    const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list', { signal: AbortSignal.timeout(12_000) })).json();
    socket = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
    await once(socket, 'open', { signal: AbortSignal.timeout(12_000) });
    let runtimeError;
    socket.onmessage = event => {
      const message = JSON.parse(event.data);
      if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params.exceptionDetails;
        runtimeError = details.exception?.description ?? details.text;
      }
      pending.get(message.id)?.(message);
      pending.delete(message.id);
    };
    await command('Runtime.enable');
    await command('Page.enable');
    await command('Page.navigate', { url });
    // Первый запрос к Vite может запустить оптимизацию пакетов на холодном диске.
    const loadDeadline = Date.now() + 45_000;
    let screenDeadline = loadDeadline;
    let state;
    let visibleSince;
    do {
      await delay(100);
      const data = await command('Runtime.evaluate', { expression: '(' + inspectScreen + ')(' + JSON.stringify(slug) + ')' });
      state = data.result.value;
      if (state === 'waiting') screenDeadline = Math.min(screenDeadline, Date.now() + 8000);
      visibleSince = state === 'ready' ? visibleSince ?? Date.now() : undefined;
    } while (!runtimeError && state !== 'error' && !(visibleSince && Date.now() - visibleSince >= 200) && Date.now() < screenDeadline);
    if (screenshot || runtimeError || state !== 'ready') {
      const file = path.join(root, '.local', 'preview-last.png');
      const shot = await command('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      console.log('Снимок: ' + file);
    }
    if (runtimeError || state !== 'ready') throw new Error(runtimeError?.split('\n')[0] ?? (state === 'error' ? 'Ошибка отрисовки варианта' : 'Нет видимого содержимого варианта'));
    console.log('Экран открылся: ' + url);
  } finally {
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ id: ++nextId, method: 'Browser.close' }));
      socket.close();
    }
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      try { await once(child, 'exit', { signal: AbortSignal.timeout(1500) }); }
      catch { child.kill(); }
    }
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  }
}

try {
  const [slug, flag, ...extra] = process.argv.slice(2);
  if (extra.length || (flag && flag !== '--screenshot')) throw new Error('prototype:check -- <slug> [--screenshot]');
  await check(selectPrototype(root, slug), flag === '--screenshot');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
