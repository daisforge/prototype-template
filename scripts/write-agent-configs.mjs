/**
 * Создаёт или обновляет настройки DAIS MCP, сохраняя пользовательские записи.
 */
import fs from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeLocalFile } from './workspace.mjs';

export const gigaCodeProfile = (home = homedir()) => path.resolve(process.env.GIGACODE_HOME || path.join(home, '.gigacode'));

function launcherConfig(projectRoot) {
  return { command: process.execPath, args: [path.join(projectRoot, 'scripts', 'mcp-server.mjs')], cwd: projectRoot };
}

function isTemplateLauncher(config, projectRoot = config?.cwd) {
  if (typeof projectRoot !== 'string' || typeof config?.cwd !== 'string' || !path.isAbsolute(config.cwd)
    || typeof config.command !== 'string' || !path.isAbsolute(config.command)
    || !Array.isArray(config.args) || config.args.length !== 1
    || typeof config.args[0] !== 'string' || !path.isAbsolute(config.args[0])) return false;

  const launcher = launcherConfig(projectRoot);
  return path.relative(launcher.cwd, config.cwd) === ''
    && path.relative(launcher.args[0], config.args[0]) === ''
    && ['node', 'node.exe', path.basename(process.execPath).toLowerCase()].includes(path.basename(config.command).toLowerCase());
}

function isGeneratedEntry(config, projectRoot) {
  return isTemplateLauncher(config, projectRoot) && Object.keys(config).length === 3;
}

function readMcpConfig(jsonc, file) {
  const source = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '{}\n';
  const errors = [];
  const settings = jsonc.parse(source, errors, { allowTrailingComma: true });
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  if (errors.length || !object(settings) || (settings.mcpServers !== undefined && !object(settings.mcpServers))) {
    throw new Error(`Исправьте синтаксис ${file}; настройка не перезаписывает повреждённые файлы.`);
  }
  return { source, settings };
}

function setDaisServer(jsonc, source, server) {
  return jsonc.applyEdits(source, jsonc.modify(source, ['mcpServers', 'dais-ui'], server, { formattingOptions: { insertSpaces: true, tabSize: 2 } }));
}

function configureGigaCodeProfile(jsonc, projectRoot, profile, client) {
  if (!profile) return false;
  const file = path.join(profile, 'settings.json');
  try {
    const { source, settings } = readMcpConfig(jsonc, file);
    const existing = settings.mcpServers?.['dais-ui'];
    // A plain setup keeps using the profile if DAIS is already registered for this checkout.
    if (client !== 'gigacode' && !isTemplateLauncher(existing, projectRoot)) return false;
    if (existing !== undefined && !isTemplateLauncher(existing)) throw new Error('В профиле уже есть другая настройка dais-ui.');
    const server = launcherConfig(projectRoot);
    if (existing?.command !== server.command || existing?.cwd !== server.cwd || existing?.args[0] !== server.args[0]) {
      writeLocalFile(file, setDaisServer(jsonc, source, { ...existing, ...server }));
    }
    console.log(`✓ MCP GigaCode настроен в профиле: ${file}`);
    return true;
  } catch (error) {
    if (client === 'gigacode') console.warn(`○ MCP в профиле GigaCode: ${error.message} Откройте папку прототипов и подтвердите dais-ui, если клиент попросит.`);
    return false;
  }
}

export async function writeAgentConfigs(projectRoot, { client, gigacodeDir } = {}) {
  // Imported after npm ci; the initial setup script itself needs only Node.
  const { parse, stringify } = await import('smol-toml');
  const jsonc = await import('jsonc-parser');
  const server = launcherConfig(projectRoot);
  const tomlFile = path.join(projectRoot, '.codex', 'config.toml');
  const toml = fs.existsSync(tomlFile) ? parse(fs.readFileSync(tomlFile, 'utf8')) : {};
  toml.mcp_servers ??= {};
  toml.mcp_servers['dais-ui'] = server;
  // Parse project settings before writing any file so broken configs can be fixed without partial changes.
  const projectConfigs = ['.mcp.json', '.gigacode/settings.json', '.gigacode_vsc/gigacode.jsonc'].map(rel => {
    const file = path.join(projectRoot, rel);
    return { rel, file, ...readMcpConfig(jsonc, file) };
  });
  const profileConfigured = configureGigaCodeProfile(jsonc, projectRoot, gigacodeDir, client);
  const pending = [[tomlFile, stringify(toml)]];
  for (const { rel, file, source, settings } of projectConfigs) {
    const existing = settings.mcpServers?.['dais-ui'];
    if (existing !== undefined && !isGeneratedEntry(existing, projectRoot)) {
      console.warn(`○ Сохранена пользовательская настройка dais-ui в ${rel}.`);
      continue;
    }
    // Both workspace settings and .mcp.json override the GigaCode profile. Claude uses .mcp.json.
    const profileOnly = profileConfigured && (rel === '.gigacode/settings.json' || (rel === '.mcp.json' && client !== 'claude'));
    if (!profileOnly || existing !== undefined) {
      pending.push([file, setDaisServer(jsonc, source, profileOnly ? undefined : server)]);
    }
  }
  for (const [file, content] of pending) writeLocalFile(file, content);
  console.log('✓ Настройки MCP сохранены.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { root } = await import('./lib.mjs');
  await writeAgentConfigs(root, { gigacodeDir: gigaCodeProfile() });
}
