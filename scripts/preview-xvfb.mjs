/** Оконный Chromium и все команды X11 работают в одной сессии xvfb-run. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { root } from './lib.mjs';

const run = promisify(execFile);

export function backgroundEnv(env = process.env, platform = process.platform) {
  if (platform !== 'linux') return env;
  const { DISPLAY, WAYLAND_DISPLAY, WAYLAND_SOCKET, XAUTHORITY, ...background } = env;
  return background;
}

export async function checkXvfb(executable, url, clicks) {
  if (process.platform !== 'linux') throw new Error('Проверка через Xvfb доступна только в Linux.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-xvfb-'));
  const auth = path.join(dir, 'Xauthority');
  try {
    fs.writeFileSync(auth, '', { mode: 0o600 });
    const child = spawn('xvfb-run', ['-a', '-f', auth, '-s', '-screen 0 1440x1000x24 -nolisten tcp',
      process.execPath, import.meta.filename, dir, executable, url, ...clicks], {
      env: backgroundEnv(), stdio: 'inherit', detached: true,
    });
    // Отдельная группа позволяет при отмене остановить только наши процессы.
    const stop = () => {
      if (!child.pid || child.exitCode !== null || child.signalCode) return;
      try { process.kill(-child.pid, 'SIGTERM'); }
      catch (error) { if (error.code !== 'ESRCH') throw error; }
    };
    const timer = setTimeout(stop, 75_000);
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    try {
      const [code] = await once(child, 'exit');
      if (code !== 0) throw new Error('Проверка в Xvfb не пройдена.');
    } finally {
      clearTimeout(timer);
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
    }
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('Не найден xvfb-run. Для проверки без браузера используйте npm run components:check -- <slug>.');
    throw error;
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  }
}

async function x(...args) {
  const { stdout } = await run('xdotool', args, { timeout: 3000 });
  return stdout.trim();
}

async function waitForWindow(browser, marker, id) {
  let deadline = Date.now() + 45_000;
  let readySince;
  while (true) {
    if (browser.exitCode !== null || browser.signalCode) throw new Error('Браузер в Xvfb завершился до проверки.');
    if (!id) {
      try { id = await x('search', '--onlyvisible', '--limit', '1', '--name', marker + '-(loading|waiting|ready|error)'); }
      catch (error) { if (error.code !== 1) throw error; } // Окно ещё не появилось.
    }
    const title = id && await x('getwindowname', id);
    if (title?.includes(marker + '-error')) return { id, error: 'Ошибка отрисовки варианта' };
    if (title?.includes(marker + '-waiting')) deadline = Math.min(deadline, Date.now() + 8000);
    readySince = title?.includes(marker + '-ready') ? readySince ?? Date.now() : undefined;
    if (readySince && Date.now() - readySince >= 300) return { id };
    if (Date.now() >= deadline) {
      if (!id) throw new Error('Не найдено окно проверки. Проверьте запуск браузера и перезапустите Vite.');
      return { id, error: 'Нет видимого содержимого варианта' };
    }
    await delay(100);
  }
}

async function inspectWindow(browser, marker, clicks) {
  let { id, error } = await waitForWindow(browser, marker);
  await x('windowraise', id, 'windowfocus', id);
  for (const point of clicks) {
    if (error) break;
    const [left, top] = point.split(',');
    const geometry = await x('getwindowgeometry', '--shell', id);
    if (!(Number(left) < Number(geometry.match(/WIDTH=(\d+)/)?.[1]) &&
          Number(top) < Number(geometry.match(/HEIGHT=(\d+)/)?.[1]))) {
      throw new Error('Координаты за пределами окна: ' + point);
    }
    await x('mousemove', '--window', id, left, top, 'click', '1');
    ({ error } = await waitForWindow(browser, marker, id));
  }
  const file = path.join(root, '.local', 'preview-last.png');
  const { stdout } = await run('import', ['-window', id, 'png:-'], {
    encoding: 'buffer', timeout: 10_000, maxBuffer: 16 * 1024 * 1024,
  });
  fs.writeFileSync(file, stdout);
  console.log('Снимок Xvfb: ' + file);
  if (error) throw new Error(error);
  if (clicks.length) console.log('Результат кликов сверьте по снимку.');
}

async function inDisplay(dir, executable, url, ...clicks) {
  if (!/^:\d+$/.test(process.env.DISPLAY) || process.env.XAUTHORITY !== path.join(dir, 'Xauthority')) {
    throw new Error('Нет изолированного дисплея Xvfb.');
  }
  const marker = 'dais-' + randomUUID().replaceAll('-', '');
  const target = new URL(url);
  target.searchParams.set('__dais_check', marker);
  const browser = spawn(executable, ['--ozone-platform=x11', '--no-first-run', '--no-default-browser-check',
    '--window-size=1440,1000', '--window-position=0,0', '--force-device-scale-factor=1',
    '--user-data-dir=' + path.join(dir, 'profile'), '--app=' + target.href], { stdio: 'ignore' });
  await once(browser, 'spawn');
  try {
    await inspectWindow(browser, marker, clicks);
    console.log('Экран открылся: ' + url);
  } finally {
    if (browser.exitCode === null && !browser.signalCode) {
      browser.kill();
      try { await once(browser, 'exit', { signal: AbortSignal.timeout(3000) }); }
      catch { browser.kill('SIGKILL'); }
    }
  }
}

if (process.argv[1] === import.meta.filename) {
  try { await inDisplay(...process.argv.slice(2)); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
