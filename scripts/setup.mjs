/**
 * Установка и восстановление проекта. Запуск: npm run setup
 * Для первого запуска из Storybook: npm run setup -- --client gigacode --skill <путь к SKILL.md>
 */
import fs from 'node:fs';
import path from 'node:path';
import { homedir } from 'node:os';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { checkGigaCodePrograms, requireNode, npm, root } from './lib.mjs';
import { gigaCodeProfile, writeAgentConfigs } from './write-agent-configs.mjs';
import { syncSkills } from './sync-skills.mjs';
import { dependenciesInstalled, installFingerprint, markInstalled, registerProject, writeLocalFile } from './workspace.mjs';

function takeSetupLock() {
  const file = path.join(root, '.local', 'setup.pid');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(file, String(process.pid), { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const owner = Number(fs.readFileSync(file, 'utf8'));
    if (!Number.isSafeInteger(owner) || owner <= 0) throw new Error('В этом проекте уже начинается настройка.');
    try {
      process.kill(owner, 0);
    } catch (probeError) {
      if (probeError.code !== 'ESRCH') throw probeError;
      fs.unlinkSync(file);
      fs.writeFileSync(file, String(process.pid), { flag: 'wx' });
      return file;
    }
    throw new Error('Дождитесь завершения уже запущенной настройки проекта.');
  }
  return file;
}

const skillFolders = { gigacode: '.gigacode', codex: '.agents', claude: '.claude' };

function registerPersonalSkill(target) {
  const source = fs.readFileSync(path.join(root, 'skills', 'dais-prototypes', 'SKILL.md'), 'utf8');
  const content = source.trimEnd() + '\n\n## Последняя настроенная папка\n\nЗапасной путь к локальному проекту: ' + JSON.stringify(root) + '\n';
  writeLocalFile(target, content);
  if (fs.readFileSync(target, 'utf8') !== content) throw new Error('Не удалось проверить ' + target);
  console.log(`✓ Пользовательский скилл обновлён: ${target}`);
}

export async function setup({ client, skill, force, profileDir = homedir() } = {}) {
  if (client === 'gigacode') checkGigaCodePrograms();
  else requireNode();
  if ((client && !Object.hasOwn(skillFolders, client)) || (skill && !client)) {
    throw new Error('Для --skill укажите --client gigacode, codex или claude.');
  }
  const setupLock = takeSetupLock();
  const gigacodeDir = gigaCodeProfile(profileDir);
  try {
    if (client) {
      try {
        registerProject(root, profileDir);
      } catch (error) {
        console.warn(`○ Не удалось сохранить указатель проекта: ${error.message}. Папка проекта: ${root}`);
      }
      const clientDir = client === 'gigacode' ? gigacodeDir : path.join(profileDir, skillFolders[client]);
      const target = path.join(clientDir, 'skills', 'dais-prototypes', 'SKILL.md');
      try {
        registerPersonalSkill(target);
      } catch (error) {
        console.warn(`○ Обновление скилла в профиле не подтверждено: ${error.message}`);
        console.warn(`Разрешите запись в папку ${path.dirname(target)} и повторите из ${root}: npm run setup -- --client ${client}`);
        console.warn(`Для ручного обновления скопируйте ${path.join(root, 'skills', 'dais-prototypes', 'SKILL.md')} в ${target}`);
      }
    }

    const installRequired = force || !dependenciesInstalled(root);
    if (installRequired) {
      const fingerprint = installFingerprint(root);
      markInstalled(root, null);
      console.log('Устанавливаем зависимости из package-lock.json. На Windows это может занять несколько минут…');
      const started = Date.now();
      npm(['ci', '--no-audit', '--no-fund']);
      console.log(`✓ npm ci завершён за ${Math.round((Date.now() - started) / 1000)} с.`);
      npm(['run', 'doctor']);
      markInstalled(root, fingerprint);
    } else {
      console.log('✓ Зависимости уже установлены для этой ревизии lockfile.');
    }

    await writeAgentConfigs(root, { client, gigacodeDir });
    syncSkills(root);
    npm(['run', 'mcp:check']);
    console.log(`✓ Проект готов: ${root}`);
    console.log('Демо «Коллекция»: /#/collection на локальном сервере. Запуск: npm run dev. Для проверки MCP вызовите get_component(Button) в чате.');
    return { installed: installRequired };
  } finally {
    fs.rmSync(setupLock, { force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: {
      client: { type: 'string' },
      skill: { type: 'string' },
      force: { type: 'boolean' },
    } });
    await setup(values);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
