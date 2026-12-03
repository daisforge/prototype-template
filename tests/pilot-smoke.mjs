/** Установка в чистый профиль, повторный вход, вызов MCP и скачивание HTML. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { execFile, spawnSync } from 'node:child_process';
import { root } from '../scripts/lib.mjs';
import { setup } from '../scripts/setup.mjs';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dais smoke '));
const foreign = path.join(home, 'another workspace');
const slug = 'pilot-smoke';
const marker = path.join(root, '.local', 'dais-prototype.json');
const originalMarker = fs.existsSync(marker) ? fs.readFileSync(marker) : undefined;
const variant = path.join(root, 'src', 'prototypes', slug);
assert.ok(!fs.existsSync(variant), 'Папка для проверки свободна');

function node(script, args = [], cwd = root) {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts', script), ...args], {
    cwd, encoding: 'utf8', timeout: 15 * 60_000,
  });
  assert.equal(result.status, 0, [result.error?.message, result.stdout, result.stderr].filter(Boolean).join('\n'));
  return result.stdout;
}

try {
  fs.mkdirSync(foreign, { recursive: true });
  const downloaded = path.join(home, 'SKILL.md');
  fs.writeFileSync(downloaded, '---\nname: dais-prototypes\ndescription: Локальное прототипирование DAIS UI.\n---\n');
  const config = path.join(home, '.gigacode', 'settings.json');
  fs.mkdirSync(path.dirname(config), { recursive: true });
  fs.writeFileSync(config, '{"mcpServers":{"other":{"command":"other"}},"otherSetting":true}');

  const options = { client: 'gigacode', skill: downloaded, profileDir: home };
  const projectSettings = [path.join(root, '.gigacode', 'settings.json'), path.join(root, '.mcp.json')];
  const profileServer = () => JSON.parse(fs.readFileSync(config, 'utf8')).mcpServers['dais-ui'];
  const assertProfileOnly = () => {
    assert.equal(profileServer().cwd, root);
    for (const file of projectSettings) {
      if (fs.existsSync(file)) assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).mcpServers['dais-ui'], undefined);
    }
  };
  const profileSkill = path.join(home, '.gigacode', 'skills', 'dais-prototypes', 'SKILL.md');
  fs.mkdirSync(path.dirname(profileSkill), { recursive: true });
  fs.copyFileSync(downloaded, profileSkill);
  // Недоступный указатель не должен мешать установке скилла с запасным путём.
  const registryFile = path.join(home, '.dais-prototypes', 'project.json');
  fs.mkdirSync(registryFile, { recursive: true });
  await setup(options);
  assert.ok(fs.readFileSync(profileSkill, 'utf8').includes(JSON.stringify(root)));
  fs.rmdirSync(registryFile);
  assertProfileOnly();
  for (const file of projectSettings) {
    fs.writeFileSync(file, JSON.stringify({ custom: true, mcpServers: { 'dais-ui': profileServer(), other: { command: 'other' } } }));
  }
  const retry = await setup(options);
  assert.equal(retry.installed, false);
  assertProfileOnly();
  assert.equal((await setup({ profileDir: home })).installed, false);
  assertProfileOnly();
  for (const file of projectSettings) {
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { custom: true, mcpServers: { other: { command: 'other' } } });
  }
  console.log('✓ Повторный setup убрал дубли предыдущего установщика и сохранил пользовательские настройки.');

  const registry = JSON.parse(fs.readFileSync(path.join(home, '.dais-prototypes', 'project.json'), 'utf8'));
  assert.equal(registry.projectDir, root);
  const personal = fs.readFileSync(path.join(home, '.gigacode', 'skills', 'dais-prototypes', 'SKILL.md'), 'utf8');
  assert.ok(personal.includes(JSON.stringify(root)));
  assert.equal(personal.split('\n## Последняя настроенная папка')[0].trimEnd(),
    fs.readFileSync(path.join(root, 'skills/dais-prototypes/SKILL.md'), 'utf8').trimEnd());
  const projectSkill = 'skills/dais-prototype/SKILL.md';
  assert.equal(fs.readFileSync(path.join(root, '.gigacode', projectSkill), 'utf8'),
    fs.readFileSync(path.join(root, '.agents', projectSkill), 'utf8'));

  node('new-prototype.mjs', [slug, 'Проверка пилота']);
  node('workspace.mjs', ['use', slug]);
  const status = JSON.parse(node('workspace.mjs', ['status'], foreign));
  assert.equal(status.selectedPrototype, slug);
  assert.equal(status.route, `/#/${slug}`);
  assert.equal(status.dependenciesReady, true);
  console.log('✓ Новый процесс из другой папки восстановил тот же вариант.');

  const settings = JSON.parse(fs.readFileSync(config, 'utf8'));
  assert.equal(settings.otherSetting, true);
  assert.equal(settings.mcpServers.other.command, 'other');
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js');
  const transport = new StdioClientTransport({ ...settings.mcpServers['dais-ui'], cwd: foreign });
  const client = new Client({ name: 'dais-pilot-check', version: '1' });
  try {
    await client.connect(transport);
    const button = await client.callTool({ name: 'get_component', arguments: { name: 'Button' } });
    assert.ok(!button.isError && JSON.stringify(button).includes('Button'));
  } finally { await client.close(); }
  console.log('✓ MCP из пользовательского конфига ответил на get_component(Button).');

  const { createServer } = await import('vite');
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
  try {
    await server.listen();
    const check = (env = process.env) => promisify(execFile)(process.execPath, [path.join(root, 'scripts/check-preview.mjs'), slug], { cwd: foreign, env });
    const previewEnv = { ...process.env };
    if (process.platform === 'win32') {
      // Некоторые клиенты передают неполное окружение установленному Node.
      for (const key of Object.keys(previewEnv)) {
        if (['programfiles(x86)', 'programfiles', 'programw6432', 'localappdata', 'chromium_executable_path'].includes(key.toLowerCase())) delete previewEnv[key];
      }
    }
    await check(previewEnv);
    const screenFile = path.join(variant, 'index.tsx');
    const original = fs.readFileSync(screenFile, 'utf8');
    try {
      fs.writeFileSync(screenFile, original.replace('return <Layout', "throw new Error('Проверка падения экрана');\n  return <Layout"));
      await assert.rejects(check, /Проверка падения экрана|Ошибка отрисовки/);
      assert.ok(fs.statSync(path.join(root, '.local', 'preview-last.png')).size > 0);
    } finally { fs.writeFileSync(screenFile, original); }
    console.log('✓ Браузер различил живой вариант и упавший экран под рабочей шапкой.');
    const address = server.resolvedUrls.local[0];
    const url = new URL(address);
    const download = (id, origin, method = 'POST') => fetch(new URL(`/__dais/export/${id}`, url), {
      method, headers: { Origin: origin },
    });
    assert.equal((await download(slug, 'https://other.invalid')).status, 403);
    assert.equal((await download(slug, url.origin, 'GET')).status, 405);
    assert.equal((await download('no-such-screen', url.origin)).status, 404);
    const response = await download(slug, url.origin);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Disposition'), `attachment; filename="${slug}.html"`);
    const html = await response.text();
    assert.match(html, /Проверка пилота/);
    assert.doesNotMatch(html, /Скачать HTML|<script[^>]+src=/);
    console.log('✓ localhost вернул автономный HTML выбранного экрана.');
  } finally { await server.close(); }
} finally {
  fs.rmSync(variant, { recursive: true, force: true });
  if (originalMarker) fs.writeFileSync(marker, originalMarker);
  else fs.rmSync(marker, { force: true });
  fs.rmSync(home, { recursive: true, force: true });
}
