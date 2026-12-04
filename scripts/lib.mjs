import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
/**
 * Общие функции для служебных скриптов: путь к проекту, запуск команд и npm, проверка Node.
 * Импортируется другими модулями; отдельно запускать не требуется.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', stdio: 'inherit', ...options });
  if (result.error) throw new Error(`${command}: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${command} завершился с кодом ${result.status}`);
  return result.stdout?.trim();
}
export function npm(args, options) {
  // npm_execpath avoids .cmd shell quoting differences on Windows.
  return process.env.npm_execpath
    ? run(process.execPath, [process.env.npm_execpath, ...args], options)
    : run(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { ...options, shell: process.platform === 'win32' });
}
function supportedNode() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  return (major === 22 && minor >= 14) || major >= 24;
}

export function requireNode() {
  if (!supportedNode()) {
    throw new Error(`Нужен Node 22.14+ (22.x) или 24+. Установлен ${process.version}. См. README.`);
  }
}

// Этот шаг выполняется до изменений проекта и профиля, без зависимостей шаблона.
export function checkGigaCodePrograms() {
  const missing = [];
  if (!supportedNode()) missing.push(`Node.js 22.x от 22.14 либо 24+ (сейчас ${process.versions.node})`);
  try {
    const version = npm(['--version'], { stdio: 'pipe' });
    if (!(Number(version.split('.')[0]) >= 10)) missing.push(`npm 10+ (сейчас ${version})`);
  } catch {
    missing.push('npm 10+ (команда недоступна)');
  }
  try {
    run('git', ['--version'], { stdio: 'pipe' });
  } catch {
    missing.push('Git (команда недоступна)');
  }
  if (missing.length) {
    throw new Error(['Откройте UserSoft и установите или обновите нужные программы.',
      ...missing.map(program => '• ' + program),
      'Затем вернитесь в чат и напишите «Продолжи».'].join('\n'));
  }
}

export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error(`Не удалось прочитать ${file}: ${error.message}`, { cause: error });
    return undefined;
  }
}

export function writeLocalFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temp, content);
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}
