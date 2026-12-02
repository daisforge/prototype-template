/**
 * Создаёт или обновляет настройки Dais MCP для Codex, Claude и GigaCode,
 * сохраняя другие настройки. Вызывается при setup; также доступен прямой запуск через node.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeLocalFile } from './workspace.mjs';

function launcherConfig(projectRoot) {
  return { command: process.execPath, args: [path.join(projectRoot, 'scripts', 'mcp-server.mjs')], cwd: projectRoot };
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

export async function writeGigaCodeUserConfig(projectRoot, gigacodeDir) {
  const jsonc = await import('jsonc-parser');
  const file = path.join(gigacodeDir, 'settings.json');
  const { source, settings } = readMcpConfig(jsonc, file);
  const existing = settings.mcpServers?.['dais-ui'];
  const server = launcherConfig(projectRoot);
  if (existing !== undefined) {
    const launcher = existing?.args?.[0];
    const isTemplateLauncher = typeof launcher === 'string'
      && path.isAbsolute(launcher)
      && typeof existing.cwd === 'string'
      && launcher === path.join(existing.cwd ?? '', 'scripts', 'mcp-server.mjs');
    if (!isTemplateLauncher) throw new Error('В профиле уже есть другая настройка dais-ui');
  }
  writeLocalFile(file, setDaisServer(jsonc, source, { ...existing, ...server }));
  return file;
}


export async function writeAgentConfigs(projectRoot) {
  // Imported after npm ci; the initial setup script itself needs only Node.
  const { parse, stringify } = await import('smol-toml');
  const jsonc = await import('jsonc-parser');
  const server = launcherConfig(projectRoot);
  const tomlFile = path.join(projectRoot, '.codex', 'config.toml');
  const toml = fs.existsSync(tomlFile) ? parse(fs.readFileSync(tomlFile, 'utf8')) : {};
  toml.mcp_servers ??= {};
  toml.mcp_servers['dais-ui'] = server;
  const pending = [[tomlFile, stringify(toml)]];
  for (const rel of ['.mcp.json', '.gigacode/settings.json', '.gigacode_vsc/gigacode.jsonc']) {
    const file = path.join(projectRoot, rel);
    const { source } = readMcpConfig(jsonc, file);
    pending.push([file, setDaisServer(jsonc, source, server)]);
  }
  // Parse every existing config before writing any; preserve other servers/settings.
  for (const [file, content] of pending) writeLocalFile(file, content);
  console.log('MCP настроен для Codex, Claude Code, GigaCode CLI и GigaCode VS Code.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { root } = await import('./lib.mjs');
  await writeAgentConfigs(root);
}
