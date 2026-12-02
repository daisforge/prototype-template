/**
 * Установка и восстановление проекта. Запуск: npm run setup
 * Для первого запуска из Storybook: npm run setup -- --client gigacode --skill <путь к SKILL.md>
 */
import fs from 'node:fs';
import path from 'node:path';
import { homedir } from 'node:os';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { requireNode, npm, root } from './lib.mjs';
import { writeAgentConfigs, writeGigaCodeUserConfig } from './write-agent-configs.mjs';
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

function registerPersonalSkill(source, clientDir) {
  const target = path.join(clientDir, 'skills', 'dais-prototypes', 'SKILL.md');
  if (source) {
    const skill = fs.readFileSync(source, 'utf8');
    if (!/^---\r?\nname: dais-prototypes\r?\n/.test(skill)) throw new Error('Ожидался файл SKILL.md с именем dais-prototypes.');
    // В некоторых сборках GigaCode каталог профиля доступен загрузчику навыков,
    // но недоступен файловому инструменту. Путь остаётся в самом скилле.
    const guidance = '\n\n## Последняя настроенная папка\n\nЗапасной путь к локальному проекту: ' + JSON.stringify(root) + '\n';
    const content = skill.split('\n## Последняя настроенная папка\n')[0].trimEnd() + guidance;
    writeLocalFile(target, content);
  }
  if (fs.existsSync(target)) console.log(`✓ Пользовательский скилл: ${target}`);
  else console.log('○ Пользовательский скилл ещё не сохранён. Передайте путь к скачанному SKILL.md через --skill.');
}

export async function setup({ client, skill, force, profileDir = homedir() } = {}) {
  requireNode();
  if ((client && !Object.hasOwn(skillFolders, client)) || (skill && !client)) {
    throw new Error('Для --skill укажите --client gigacode, codex или claude.');
  }
  const setupLock = takeSetupLock();
  const gigacodeDir = path.resolve(process.env.GIGACODE_HOME || path.join(profileDir, '.gigacode'));
  try {
    if (client) {
      try {
        registerProject(root, profileDir);
        const clientDir = client === 'gigacode' ? gigacodeDir : path.join(profileDir, skillFolders[client]);
        registerPersonalSkill(skill, clientDir);
      } catch (error) {
        console.warn(`○ Пользовательская регистрация: ${error.message}. Для продолжения откройте ${root}.`);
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

    await writeAgentConfigs(root);
    syncSkills(root);
    if (client === 'gigacode') {
      try {
        const file = await writeGigaCodeUserConfig(root, gigacodeDir);
        console.log(`✓ MCP зарегистрирован в профиле GigaCode: ${file}`);
      } catch (error) {
        console.warn(`○ Пользовательский MCP: ${error.message}. Откройте проект в GigaCode для проектного MCP.`);
      }
    }
    npm(['run', 'mcp:check']);
    console.log(`✓ Проект готов: ${root}`);
    console.log('Запуск: npm run dev. После добавления MCP перезапустите клиент и вызовите в нём get_component(Button).');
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
