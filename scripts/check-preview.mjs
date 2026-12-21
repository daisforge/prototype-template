/** Быстрая проверка живого экрана через установленный Chromium и встроенный WebSocket Node. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { root } from './lib.mjs';
import { selectPrototype } from './prototypes.mjs';
import { activePreview, inspectScreen } from './preview-server.mjs';
import { checkXvfb, backgroundEnv } from './preview-xvfb.mjs';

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
    ...installDirs.filter(Boolean).flatMap(dir =>
      ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe'].map(file => path.join(dir, file))),
    ...(process.env.PATH ?? '').split(path.delimiter).filter(path.isAbsolute).flatMap(dir => names.map(name => path.join(dir, name))),
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try { fs.accessSync(candidate, fs.constants.X_OK); return candidate; } catch { /* Следующий кандидат */ }
  }
  throw new Error('Браузер не найден. Укажите путь к браузеру на базе Chromium в CHROMIUM_EXECUTABLE_PATH.');
}

export class DevToolsUnavailable extends Error {}

// Файл с портом может появиться раньше, чем DevTools начнёт отвечать и откроет вкладку.
export async function waitForPage(profile, child) {
  const portFile = path.join(profile, 'DevToolsActivePort');
  const deadline = AbortSignal.timeout(30_000);
  let launchError;
  let stderr = '';
  child.stderr?.setEncoding('utf8').on('data', chunk => {
    if (/remote debugging is disallowed/i.test(stderr + chunk)) {
      launchError = new DevToolsUnavailable('Браузер запретил удалённую отладку.');
    }
    stderr = (stderr + chunk).slice(-128);
  });
  child.once('error', error => { launchError = error; });
  let reason = 'нет порта DevTools';
  while (!deadline.aborted) {
    if (launchError) throw launchError;
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new DevToolsUnavailable('Браузер завершился до открытия вкладки (' + (child.signalCode ?? child.exitCode) + ')');
    }
    let port;
    try {
      port = fs.readFileSync(portFile, 'utf8').match(/^(\d+)\r?\n/)?.[1];
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (port) {
      try {
        const signal = AbortSignal.any([deadline, AbortSignal.timeout(12_000)]);
        const response = await fetch('http://127.0.0.1:' + port + '/json/list', { signal, redirect: 'error' });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const tabs = await response.json();
        const page = tabs.find(tab => tab.type === 'page' && tab.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
        reason = 'нет вкладки';
      } catch (error) {
        reason = error.cause?.message ?? error.message;
      }
    }
    await delay(80);
  }
  throw new DevToolsUnavailable('DevTools не готов за 30 секунд: ' + reason);
}

export async function check(slug, screenshot, scenario, { xvfb, clicks = [] } = {}) {
  const server = await activePreview();
  if (!server) throw new Error('Запустите npm run dev в папке этого проекта.');
  const executable = browserPath();
  const url = server.url + (slug === null ? '/' : '/#/' + slug);
  if (!xvfb && !clicks.length) {
    try {
      return await checkCdp(executable, url, slug, screenshot, scenario);
    } catch (error) {
      // Не скрываем ошибку рендера и не пропускаем сценарий, требующий CDP.
      if (!(error instanceof DevToolsUnavailable) || process.platform !== 'linux' || scenario) throw error;
      console.warn(error.message + ' Пробуем отдельный дисплей Xvfb.');
    }
  }
  if (scenario) throw new Error('Для сценария JavaScript требуется CDP.');
  await checkXvfb(executable, url, clicks);
}

async function checkCdp(executable, url, slug, screenshot, scenario) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-preview-'));
  const child = spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0', '--window-size=1440,1000', '--user-data-dir=' + profile, 'about:blank'], {
    env: backgroundEnv(), stdio: ['ignore', 'ignore', 'pipe'],
  });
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
    socket = new WebSocket(await waitForPage(profile, child));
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
    if (scenario && state === 'ready' && !runtimeError) {
      const result = await command('Runtime.evaluate', { expression: '(' + scenario + ')()', awaitPromise: true });
      if (result.exceptionDetails) runtimeError = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text;
    }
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
      if (!socket) child.kill();
      try { await once(child, 'close', { signal: AbortSignal.timeout(1500) }); }
      catch {
        if (child.exitCode === null && !child.signalCode) {
          child.kill('SIGKILL');
          await once(child, 'exit', { signal: AbortSignal.timeout(3000) });
        }
      }
    }
    await fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  }
}

export function previewArgs(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    gallery: { type: 'boolean' }, screenshot: { type: 'boolean' }, xvfb: { type: 'boolean' },
    click: { type: 'string', multiple: true, default: [] },
  } });
  if (positionals.length > 1 || (values.gallery && positionals.length)) {
    throw new Error('prototype:check -- <slug> | --gallery [--screenshot] [--xvfb] [--click X,Y]');
  }
  for (const point of values.click) {
    if (!/^\d{1,4},\d{1,4}$/.test(point)) throw new Error('Укажите координаты в пикселях: --click X,Y');
  }
  return { slug: values.gallery ? null : positionals[0], screenshot: !!values.screenshot,
    xvfb: !!values.xvfb || values.click.length > 0, clicks: values.click };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const options = previewArgs(process.argv.slice(2));
    const selected = options.slug === null ? null : selectPrototype(root, options.slug);
    if (selected) {
      try {
        const { checkComponents, printComponentWarnings } = await import('./check-components.mjs');
        const report = checkComponents(root, selected);
        console.log('DAIS в JSX — ' + (report.components.join(', ') || 'прямых использований не найдено'));
        printComponentWarnings(report);
      } catch (error) {
        console.warn('Не удалось проверить компоненты. ' + error.message);
      }
    }
    await check(selected, options.screenshot, undefined, options);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
