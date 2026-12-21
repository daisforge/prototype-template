/**
 * Настраивает DAIS MCP и проектные разрешения GigaCode.
 */
import fs from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeLocalFile } from './workspace.mjs';
import gigaCodeDefaults from './gigacode-settings.json' with { type: 'json' };

export const gigaCodeProfile = (home = homedir()) => path.resolve(process.env.GIGACODE_HOME || path.join(home, '.gigacode'));
const workspaceSettings = '.gigacode/settings.json';
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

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
  let source;
  try {
    source = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    source = '{}\n';
  }
  const errors = [];
  const settings = jsonc.parse(source, errors, { allowTrailingComma: true });
  if (errors.length || !isObject(settings) || (settings.mcpServers !== undefined && !isObject(settings.mcpServers))) {
    throw new Error(`Исправьте синтаксис ${file}; настройка не перезаписывает повреждённые файлы.`);
  }
  return { source, settings };
}

function setValue(jsonc, source, keys, value) {
  return jsonc.applyEdits(source, jsonc.modify(source, keys, value, { formattingOptions: { insertSpaces: true, tabSize: 2 } }));
}

function validatePermissions({ file, settings }) {
  const { tools = {}, permissions = {} } = settings;
  if (!isObject(tools) || !isObject(permissions) || ['allow', 'ask', 'deny'].some(key =>
    permissions[key] !== undefined && (!Array.isArray(permissions[key]) || permissions[key].some(rule => typeof rule !== 'string')))) {
    throw new Error(`Проверьте tools и permissions в ${file}. Правила allow, ask и deny должны быть массивами строк.`);
  }
}

// Compare the fixed parts conservatively. A narrower restriction on arguments
// also rules out seeding a broader command, including its Windows spelling.
function overlapsRestriction(rule, restriction) {
  const pattern = restriction.trim();
  if (pattern === 'Bash' || pattern === 'Skill') return rule.startsWith(pattern + '(');
  if (!pattern.startsWith('Bash(') || !rule.startsWith('Bash(')) {
    return pattern.includes('*') ? rule.startsWith(pattern.split('*', 1)[0]) : rule === pattern;
  }
  const prefix = value => {
    const command = value.slice(5, -1).trim().toLowerCase().replace(/\s+/g, ' ')
      .replace(/:\*$/, ' *').replace(/^npm\.cmd(?= |$)/, 'npm');
    return command.includes('*') ? command.split('*', 1)[0] : command + ' ';
  };
  const allowed = prefix(rule);
  const restricted = prefix(pattern);
  return allowed.startsWith(restricted) || restricted.startsWith(allowed);
}

function addGigaCodeDefaults(jsonc, workspace, profile, allowMcp) {
  const { settings } = workspace;
  let { source } = workspace;
  for (const [key, value] of Object.entries(gigaCodeDefaults.tools)) {
    if (settings.tools?.[key] === undefined && profile.tools?.[key] === undefined) {
      source = setValue(jsonc, source, ['tools', key], value);
    }
  }
  const permissions = [settings.permissions ?? {}, profile.permissions ?? {}];
  const existing = new Set(permissions.flatMap(({ allow }) => allow ?? []));
  const restricted = permissions.flatMap(({ ask = [], deny = [] }) => [...ask, ...deny]);
  const rules = gigaCodeDefaults.permissions.allow.filter(rule => allowMcp || !rule.startsWith('mcp__'));
  if (process.platform === 'win32') {
    rules.push(...rules.filter(rule => rule.startsWith('Bash(npm ')).map(rule => rule.replace('npm ', 'npm.cmd ')));
  }
  const added = rules.filter(rule => !existing.has(rule) && !restricted.some(item => overlapsRestriction(rule, item)));
  if (!added.length) return source;
  if (!settings.permissions?.allow) return setValue(jsonc, source, ['permissions', 'allow'], added);
  // Append in place so comments next to existing rules survive.
  for (const rule of added) source = setValue(jsonc, source, ['permissions', 'allow', -1], rule);
  return source;
}

function configureGigaCodeProfile(jsonc, projectRoot, profile, client) {
  if (!profile) return false;
  try {
    const { source, settings, file } = profile;
    const existing = settings.mcpServers?.['dais-ui'];
    // A plain setup keeps using the profile if DAIS is already registered for this checkout.
    if (client !== 'gigacode' && !isTemplateLauncher(existing, projectRoot)) return false;
    if (existing !== undefined && !isTemplateLauncher(existing)) throw new Error('В профиле уже есть другая настройка dais-ui.');
    const server = launcherConfig(projectRoot);
    if (existing?.command !== server.command || existing?.cwd !== server.cwd || existing?.args[0] !== server.args[0]) {
      writeLocalFile(file, setValue(jsonc, source, ['mcpServers', 'dais-ui'], { ...existing, ...server }));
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
  const codexServer = toml.mcp_servers['dais-ui'];
  const needsConfig = codexServer === undefined || (isTemplateLauncher(codexServer) &&
    (codexServer.command !== server.command || codexServer.cwd !== server.cwd || codexServer.args[0] !== server.args[0]));
  if (needsConfig) toml.mcp_servers['dais-ui'] = { ...codexServer, ...server };
  else if (!isTemplateLauncher(codexServer)) console.warn('○ Сохранена пользовательская настройка dais-ui в .codex/config.toml.');
  // Parse project settings before writing any file so broken configs can be fixed without partial changes.
  const projectConfigs = ['.mcp.json', workspaceSettings, '.gigacode_vsc/gigacode.jsonc'].map(rel => {
    const file = path.join(projectRoot, rel);
    return { rel, file, ...readMcpConfig(jsonc, file) };
  });
  const [shared, workspace] = projectConfigs;
  let profile;
  if (gigacodeDir) {
    const file = path.join(gigacodeDir, 'settings.json');
    const resolveDir = dir => fs.existsSync(dir) ? fs.realpathSync(dir) : path.resolve(dir);
    if (resolveDir(gigacodeDir) === resolveDir(path.dirname(workspace.file))) {
      throw new Error('Профиль GigaCode должен быть вне .gigacode проекта.');
    }
    try {
      profile = { file, ...readMcpConfig(jsonc, file) };
    } catch (error) {
      if (client === 'gigacode') console.warn(`○ Не удалось прочитать профиль GigaCode. Выдача разрешений отложена. ${error.message}`);
    }
  }
  // Seed once per checkout. A later update must not regrant a rule the user removed.
  const marker = path.join(projectRoot, '.local', 'gigacode-defaults-applied');
  const applyDefaults = client === 'gigacode' && (!gigacodeDir || profile) && !fs.existsSync(marker);
  if (applyDefaults) {
    validatePermissions(workspace);
    if (profile) validatePermissions(profile);
    const allowMcp = [workspace, shared, profile].every(config => {
      const entry = config?.settings.mcpServers?.['dais-ui'];
      // setup migrates the profile launcher from a previous checkout to this one.
      return entry === undefined || isGeneratedEntry(entry, config === profile ? entry?.cwd : projectRoot);
    });
    workspace.source = addGigaCodeDefaults(jsonc, workspace, profile?.settings ?? {}, allowMcp);
  }
  const profileConfigured = configureGigaCodeProfile(jsonc, projectRoot, profile, client);
  const pending = needsConfig ? [[tomlFile, stringify(toml)]] : [];
  for (const { rel, file, source, settings } of projectConfigs) {
    const existing = settings.mcpServers?.['dais-ui'];
    let updated = source;
    if (existing !== undefined && !isGeneratedEntry(existing, projectRoot)) {
      console.warn(`○ Сохранена пользовательская настройка dais-ui в ${rel}.`);
    } else {
      // Both workspace settings and .mcp.json override the GigaCode profile. Claude uses .mcp.json.
      const profileOnly = profileConfigured && (rel === workspaceSettings || (rel === '.mcp.json' && client !== 'claude'));
      if (!profileOnly || existing !== undefined) {
        updated = setValue(jsonc, source, ['mcpServers', 'dais-ui'], profileOnly ? undefined : server);
      }
    }
    if (updated !== source || (applyDefaults && rel === workspaceSettings)) pending.push([file, updated]);
  }
  for (const [file, content] of pending) writeLocalFile(file, content);
  if (applyDefaults) {
    writeLocalFile(marker, '1\n');
    console.log('✓ Настройки GigaCode сохранены в .gigacode/settings.json. Откройте проект заново. Доступность Sandbox и подтверждения зависят от клиента.');
  }
  console.log('✓ Настройки MCP сохранены.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { root } = await import('./lib.mjs');
  await writeAgentConfigs(root, { gigacodeDir: gigaCodeProfile() });
}
