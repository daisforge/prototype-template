/**
 * Тестирует сохранение настроек при повторном setup, обработку повреждённых конфигов
 * защиту при создании вариантов и изоляцию автономного HTML/исходных PNG. Запуск: npm test, в том числе в GitHub Actions.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { parse as parseToml } from 'smol-toml';
import { parse as parseJsonc } from 'jsonc-parser';
import { writeAgentConfigs } from '../scripts/write-agent-configs.mjs';
import gigaCodeDefaults from '../scripts/gigacode-settings.json' with { type: 'json' };
import { root, writeLocalFile } from '../scripts/lib.mjs';
import { installDependencies } from '../scripts/setup.mjs';
import { syncSkills } from '../scripts/sync-skills.mjs';
import { selectPrototype } from '../scripts/prototypes.mjs';
import { exportJsx } from '../scripts/export-jsx.mjs';
import { DevToolsUnavailable, previewArgs, waitForPage } from '../scripts/check-preview.mjs';
import { backgroundEnv } from '../scripts/preview-xvfb.mjs';
import { previewServer } from '../scripts/preview-server.mjs';
import { workspaceStatus } from '../scripts/workspace.mjs';
import { createUpdateCheck, templateVersion } from '../scripts/template-version.mjs';
import { build } from 'vite';

test('помнит «Инициативы» после переноса, не подменяет явный ID и собственный registry', t => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-registry-'));
  t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  const add = slug => {
    const dir = path.join(project, 'src/prototypes', slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.tsx'), '');
  };
  fs.mkdirSync(path.join(project, '.local'));
  fs.writeFileSync(path.join(project, '.local/dais-prototype.json'), '{"lastPrototype":"registry"}');
  add('dashboard');
  assert.equal(workspaceStatus(project).lastPrototype, null);
  add('collection');
  assert.equal(workspaceStatus(project).route, '/#/collection');
  assert.equal(workspaceStatus(project, 'registry').selectedPrototype, null);
  add('registry');
  assert.equal(workspaceStatus(project).route, '/#/registry');
});

test('повторная настройка сохраняет другие MCP, настройки и пользовательские макеты', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-config-test-'));
  try {
    fs.mkdirSync(path.join(folder, '.codex'), { recursive: true });
    fs.mkdirSync(path.join(folder, 'src/prototypes/custom'), { recursive: true });
    fs.writeFileSync(path.join(folder, 'src/prototypes/custom/index.tsx'), 'user content');
    fs.writeFileSync(path.join(folder, '.codex/config.toml'), 'model = "user-model"\n[mcp_servers.other]\ncommand = "other-server"\n');
    fs.writeFileSync(path.join(folder, '.mcp.json'), '{"mcpServers":{"other":{"command":"other-server"}},"custom":true}');
    await writeAgentConfigs(folder);
    await writeAgentConfigs(folder);
    const toml = parseToml(fs.readFileSync(path.join(folder, '.codex/config.toml'), 'utf8'));
    assert.equal(toml.model, 'user-model');
    assert.equal(toml.mcp_servers.other.command, 'other-server');
    assert.equal(toml.mcp_servers['dais-ui'].cwd, folder);
    const json = parseJsonc(fs.readFileSync(path.join(folder, '.mcp.json'), 'utf8'));
    assert.equal(json.mcpServers.other.command, 'other-server');
    assert.equal(json.custom, true);
    assert.equal(fs.readFileSync(path.join(folder, 'src/prototypes/custom/index.tsx'), 'utf8'), 'user content');
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test('повреждённые конфиги не приводят к частичной перезаписи', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-bad-config-'));
  try {
    fs.writeFileSync(path.join(folder, '.mcp.json'), '{bad');
    await assert.rejects(writeAgentConfigs(folder), /синтаксис/);
    assert.equal(fs.existsSync(path.join(folder, '.codex/config.toml')), false);
    assert.equal(fs.readFileSync(path.join(folder, '.mcp.json'), 'utf8'), '{bad');
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test('GigaCode переносит созданные setup записи в профиль и сохраняет результат при повторной настройке', async t => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-giga-config-'));
  t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  const gigacodeDir = path.join(project, 'profile');
  const profileFile = path.join(gigacodeDir, 'settings.json');
  const workspaceFile = path.join(project, '.gigacode/settings.json');
  const sharedFile = path.join(project, '.mcp.json');
  const read = file => parseJsonc(fs.readFileSync(file, 'utf8'));
  fs.mkdirSync(gigacodeDir);
  await writeAgentConfigs(project);
  const old = read(workspaceFile).mcpServers['dais-ui'];
  const previous = path.join(project, 'another-checkout');
  fs.writeFileSync(profileFile, JSON.stringify({ mcpServers: {
    other: { command: 'other-server' },
    'dais-ui': { ...old, cwd: previous, args: [path.join(previous, 'scripts', 'mcp-server.mjs')] },
  } }));
  old.command = path.join(project, 'previous Node', process.platform === 'win32' ? 'node.exe' : 'node');
  fs.writeFileSync(workspaceFile, JSON.stringify({ permissions: { allow: ['test'] }, mcpServers: { 'dais-ui': old } }));
  fs.writeFileSync(sharedFile, JSON.stringify({ mcpServers: { 'dais-ui': old, other: { command: 'other-server' } } }));

  let initial;
  for (const client of ['gigacode', undefined, 'gigacode']) {
    await writeAgentConfigs(project, { client, gigacodeDir });
    const workspace = read(workspaceFile);
    assert.deepEqual(workspace.mcpServers, {});
    assert.equal(workspace.permissions.allow[0], 'test');
    assert.deepEqual(workspace.permissions.allow.slice(1, 1 + gigaCodeDefaults.permissions.allow.length), gigaCodeDefaults.permissions.allow);
    initial ??= fs.readFileSync(workspaceFile, 'utf8');
    assert.equal(fs.readFileSync(workspaceFile, 'utf8'), initial);
    assert.deepEqual(read(sharedFile).mcpServers, { other: { command: 'other-server' } });
    assert.equal(read(profileFile).mcpServers['dais-ui'].command, process.execPath);
    assert.equal(read(profileFile).mcpServers.other.command, 'other-server');
    assert.equal(read(path.join(project, '.gigacode_vsc/gigacode.jsonc')).mcpServers['dais-ui'].cwd, project);
  }
});

test('GigaCode задаёт Sandbox и правила только в проекте, даже если MCP целиком в профиле', async t => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-giga-rules-'));
  t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  const gigacodeDir = path.join(project, 'profile');
  const options = { client: 'gigacode', gigacodeDir };
  const file = path.join(project, '.gigacode/settings.json');
  const read = rel => JSON.parse(fs.readFileSync(path.join(project, rel), 'utf8'));
  await writeAgentConfigs(project, options);
  const workspace = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(workspace.tools, { sandbox: 'workspace', approvalMode: 'auto-edit' });
  assert.equal(workspace.mcpServers, undefined);
  assert.deepEqual(Object.keys(read('profile/settings.json')), ['mcpServers']);
  assert.deepEqual(Object.keys(read('.gigacode_vsc/gigacode.jsonc')), ['mcpServers']);
  const rules = workspace.permissions.allow;
  assert.equal(new Set(rules).size, rules.length);
  for (const rule of ['Bash(node scripts/workspace.mjs status *)', 'Bash(node scripts/workspace.mjs use *)',
    'Bash(npm run prototype:new -- *)', 'Bash(npm run prototype:check -- *)', 'Bash(npm run dev)',
    'Bash(npm run typecheck)', 'Bash(npm run export:html -- *)', 'mcp__dais-ui__get_component', 'Skill(dais-prototype)']) {
    assert.ok(rules.includes(rule), rule);
  }
  assert.equal(rules.includes('Bash(npm.cmd run typecheck)'), process.platform === 'win32');
  const commands = Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts);
  for (const rule of rules) {
    if (/^(Skill\(dais-(prototype|export-html)\)|mcp__dais-ui__[a-z_]+|Bash\(node scripts\/workspace\.mjs (status|use) \*\))$/.test(rule)) continue;
    const match = /^Bash\(npm(?:\.cmd)? run (dev|prototype:new|prototype:check|components:check|typecheck|doctor|mcp:check|build|export:html)(?: -- \*)?\)$/.exec(rule);
    assert.ok(match && commands.includes(match[1]), rule);
  }
  // An update must not restore a user-revoked permission.
  rules.splice(rules.indexOf('Bash(npm run dev)'), 1);
  workspace.tools.sandbox = false;
  fs.writeFileSync(file, JSON.stringify(workspace));
  await writeAgentConfigs(project, options);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), workspace);
});

test('GigaCode сохраняет настройки, комментарии и запреты пользователя и не доверяет подменённому MCP', async t => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-giga-custom-'));
  t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  const gigacodeDir = path.join(project, 'profile');
  const file = path.join(project, '.gigacode/settings.json');
  fs.mkdirSync(path.dirname(file));
  fs.mkdirSync(gigacodeDir);
  fs.writeFileSync(path.join(gigacodeDir, 'settings.json'), '{"tools":{"sandbox":"workspace-offline"},"permissions":{"deny":["Bash(npm run build)"]}}');
  fs.writeFileSync(file, `{
    "tools": { "approvalMode": "auto", "other": 1 },
    "permissions": {
      "allow": ["Bash(npm run dev)", /* keep */ "custom",],
      "ask": ["Bash(npm run doctor)"], "deny": ["Bash(npm run typecheck)"]
    },
    "mcpServers": { "dais-ui": { "command": "custom" } }
  }`);
  await writeAgentConfigs(project, { client: 'gigacode', gigacodeDir });
  const source = fs.readFileSync(file, 'utf8');
  assert.ok(source.includes('/* keep */'));
  const errors = [];
  const { tools, permissions, mcpServers } = parseJsonc(source, errors, { allowTrailingComma: true });
  assert.deepEqual(errors, []);
  assert.deepEqual(tools, { approvalMode: 'auto', other: 1 });
  assert.equal(mcpServers['dais-ui'].command, 'custom');
  assert.deepEqual(permissions.ask, ['Bash(npm run doctor)']);
  assert.deepEqual(permissions.deny, ['Bash(npm run typecheck)']);
  assert.deepEqual(permissions.allow.slice(0, 2), ['Bash(npm run dev)', 'custom']);
  assert.equal(permissions.allow.filter(rule => rule === 'Bash(npm run dev)').length, 1);
  assert.ok(permissions.allow.includes('Bash(node scripts/workspace.mjs status *)'));
  assert.ok(!permissions.allow.some(rule => rule.startsWith('mcp__') || /npm(?:\.cmd)? run (doctor|typecheck|build)/.test(rule)));
});

test('ограничения GigaCode по префиксу и шаблону охватывают npm и npm.cmd', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-giga-prefix-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [index, restriction] of ['Bash(npm run *)', 'Bash(npm.cmd run)', 'Bash(npm:*)', 'Bash(npm.cmd *)'].entries()) {
    const project = path.join(root, String(index));
    const gigacodeDir = path.join(project, 'profile');
    const file = path.join(project, '.gigacode/settings.json');
    fs.mkdirSync(gigacodeDir, { recursive: true });
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(path.join(gigacodeDir, 'settings.json'), JSON.stringify({ permissions: { deny: [restriction] } }));
    fs.writeFileSync(file, JSON.stringify({ permissions: { ask: ['Bash(node scripts/workspace.mjs use private)', 'mcp__dais-ui__*'] } }));
    await writeAgentConfigs(project, { client: 'gigacode', gigacodeDir });
    const { permissions } = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(permissions.allow, ['Skill(dais-prototype)', 'Skill(dais-export-html)', 'Bash(node scripts/workspace.mjs status *)']);
  }
});

test('ошибка чтения профиля GigaCode откладывает выдачу разрешений до следующего setup', async t => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-giga-retry-'));
  t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  const gigacodeDir = path.join(project, 'profile');
  const profile = path.join(gigacodeDir, 'settings.json');
  const workspace = () => JSON.parse(fs.readFileSync(path.join(project, '.gigacode/settings.json'), 'utf8'));
  const marker = path.join(project, '.local/gigacode-defaults-applied');
  fs.mkdirSync(gigacodeDir);
  fs.writeFileSync(profile, '{bad');
  await writeAgentConfigs(project, { client: 'gigacode', gigacodeDir });
  assert.equal(fs.readFileSync(profile, 'utf8'), '{bad');
  assert.deepEqual(Object.keys(workspace()), ['mcpServers']);
  assert.equal(fs.existsSync(marker), false);
  fs.writeFileSync(profile, JSON.stringify({ permissions: { ask: ['Bash(npm.cmd run build *)'] } }));
  await writeAgentConfigs(project, { client: 'gigacode', gigacodeDir });
  const rules = workspace().permissions.allow;
  assert.ok(!rules.some(rule => rule.includes('run build')));
  assert.ok(rules.includes('Bash(npm run dev)'));
  assert.equal(fs.existsSync(marker), true);
});

test('только явный выбор GigaCode добавляет разрешения, повреждённые настройки не меняются', async t => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-giga-invalid-'));
  t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  const gigacodeDir = path.join(project, 'profile');
  const file = path.join(project, '.gigacode/settings.json');
  for (const client of [undefined, 'codex', 'claude']) {
    await writeAgentConfigs(project, { client, gigacodeDir });
    assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8'))), ['mcpServers']);
  }
  await assert.rejects(writeAgentConfigs(project, { client: 'gigacode', gigacodeDir: path.dirname(file) }), /Профиль GigaCode/);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8'))), ['mcpServers']);
  for (const invalid of [{ permissions: { allow: 'Bash' } }, { tools: [] }, { permissions: { deny: [null] } }]) {
    const source = JSON.stringify(invalid);
    fs.writeFileSync(file, source);
    await assert.rejects(writeAgentConfigs(project, { client: 'gigacode', gigacodeDir }), /permissions/);
    assert.equal(fs.readFileSync(file, 'utf8'), source);
    assert.equal(fs.existsSync(gigacodeDir), false);
  }
});

test('GigaCode сохраняет пользовательский MCP и использует проектный при недоступном профиле', async t => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-giga-fallback-'));
  t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  const gigacodeDir = path.join(project, 'profile');
  const profileFile = path.join(gigacodeDir, 'settings.json');
  const sharedFile = path.join(project, '.mcp.json');
  const custom = '{"mcpServers":{"dais-ui":{"httpUrl":"http://localhost:3000/mcp"}}}';
  fs.mkdirSync(gigacodeDir);
  fs.writeFileSync(profileFile, custom);
  fs.writeFileSync(sharedFile, custom);
  await writeAgentConfigs(project, { client: 'gigacode', gigacodeDir });
  assert.equal(fs.readFileSync(profileFile, 'utf8'), custom);
  assert.equal(fs.readFileSync(sharedFile, 'utf8'), custom);
  const workspace = parseJsonc(fs.readFileSync(path.join(project, '.gigacode/settings.json'), 'utf8'));
  assert.equal(workspace.mcpServers['dais-ui'].cwd, project);
  assert.equal(workspace.tools.sandbox, 'workspace');
  assert.ok(!workspace.permissions.allow.some(rule => rule.startsWith('mcp__')));

  fs.writeFileSync(profileFile, '{}');
  await writeAgentConfigs(project, { client: 'gigacode', gigacodeDir });
  assert.equal(fs.readFileSync(sharedFile, 'utf8'), custom);
});

test('создание варианта не перезаписывает существующий и не выходит из своей папки', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-new-test-'));
  try {
    fs.mkdirSync(path.join(folder, 'scripts'));
    fs.mkdirSync(path.join(folder, 'src/prototypes'), { recursive: true });
    for (const name of ['lib.mjs', 'prototypes.mjs', 'new-prototype.mjs']) fs.copyFileSync(path.join(root, 'scripts', name), path.join(folder, 'scripts', name));
    const run = (...args) => spawnSync(process.execPath, [path.join(folder, 'scripts/new-prototype.mjs'), ...args], { encoding: 'utf8' });
    assert.equal(run('../outside').status, 1);
    const help = run('--help');
    assert.equal(help.status, 0);
    assert.match(help.stdout, /--reference/);
    const unsupported = run('my-screen', 'Название', '--category', 'Отчётность');
    assert.equal(unsupported.status, 1);
    assert.match(unsupported.stderr, /--category/);
    assert.match(unsupported.stderr, /meta\.category/);
    assert.equal(run('my-screen', '--reference').status, 1);
    assert.deepEqual(fs.readdirSync(path.join(folder, 'src/prototypes')), []);
    assert.equal(run('my-screen', 'Название "с кавычками"').status, 0);
    const file = path.join(folder, 'src/prototypes/my-screen/index.tsx');
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /Registry|TableCanvas/);
    fs.writeFileSync(file, 'user changed');
    assert.equal(run('my-screen').status, 1);
    assert.equal(fs.readFileSync(file, 'utf8'), 'user changed');
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});


test('PNG сохраняется отдельно; повреждённый вход и существующий исходник не оставляют новый экран', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-reference-test-'));
  try {
    fs.mkdirSync(path.join(folder, 'scripts'));
    for (const name of ['lib.mjs', 'prototypes.mjs', 'new-prototype.mjs']) fs.copyFileSync(path.join(root, 'scripts', name), path.join(folder, 'scripts', name));
    const run = (...args) => spawnSync(process.execPath, [path.join(folder, 'scripts/new-prototype.mjs'), ...args], { encoding: 'utf8' });
    const source = path.join(folder, 'макет формы.png');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
    fs.writeFileSync(source, png);
    assert.equal(run('form', 'Форма', '--reference', source).status, 0);
    assert.deepEqual(fs.readFileSync(path.join(folder, '.references/form/source.png')), png);
    assert.deepEqual(fs.readdirSync(path.join(folder, 'src/prototypes/form')), ['index.tsx']);
    fs.writeFileSync(source, 'not a png');
    assert.equal(run('invalid', '--reference', source).status, 1);
    assert.equal(fs.existsSync(path.join(folder, 'src/prototypes/invalid')), false);
    fs.writeFileSync(source, png);
    fs.mkdirSync(path.join(folder, '.references/existing'), { recursive: true });
    fs.writeFileSync(path.join(folder, '.references/existing/source.png'), 'original');
    assert.equal(run('existing', '--reference', source).status, 1);
    assert.equal(fs.existsSync(path.join(folder, 'src/prototypes/existing')), false);
    assert.equal(fs.readFileSync(path.join(folder, '.references/existing/source.png'), 'utf8'), 'original');
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test('экспорт требует выбор при нескольких вариантах и отклоняет неизвестный ID', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-select-test-'));
  try {
    fs.mkdirSync(path.join(folder, 'src/prototypes/first'), { recursive: true });
    fs.writeFileSync(path.join(folder, 'src/prototypes/first/index.tsx'), '');
    assert.equal(selectPrototype(folder), 'first');
    fs.mkdirSync(path.join(folder, 'src/prototypes/second'));
    fs.writeFileSync(path.join(folder, 'src/prototypes/second/index.tsx'), '');
    assert.throws(() => selectPrototype(folder), /first, second/);
    assert.throws(() => selectPrototype(folder, '../outside'), /Укажите/);
    assert.throws(() => selectPrototype(folder, 'missing'), /Укажите/);
    assert.equal(selectPrototype(folder, 'second'), 'second');
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test('экспорт JSX переносит только граф выбранного экрана и сохраняет JSX и импорты DAIS', async t => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-jsx-'));
  t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  const put = (file, source) => {
    const target = path.join(project, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, source);
  };
  put('package.json', JSON.stringify({ dependencies: { '@daisforge/ui': '1.32.0' } }));
  put('src/recipes/Item.tsx', `
    import { Button } from '@daisforge/ui';
    import icon from './logo.svg?inline';
    export function Item({ title }: { title: string }) {
      return <Button text={title} contentLeft={<img src={icon} />} />;
    }`);
  put('src/recipes/logo.svg', '<svg/>');
  put('src/prototypes/other/index.tsx', "export default 'OTHER_SCREEN';");
  put('src/prototypes/selected/data.ts', "export const title: string = 'Инициативы';");
  const entry = 'src/prototypes/selected/index.tsx';
  put(entry, `
    import { Item } from '../../recipes/Item';
    import { title } from './data';
    export const meta = { title };
    export default function Prototype() { return <Item title={title} />; }`);
  const source = await exportJsx('selected', project);
  assert.match(source, /<Button/);
  assert.match(source, /from '@daisforge\/ui'/);
  assert.match(source, /data:image\/svg\+xml;base64,/);
  assert.match(source, /Инициативы/);
  assert.match(source, /export \{ Prototype as default \}/);
  assert.doesNotMatch(source, /AppProviders|PageLayout|\bmeta\b|GlobalStyle|PopupProvider/);
  assert.doesNotMatch(source, /: string|OTHER_SCREEN|from ['"]\.|jsx-runtime/);
  put('src/prototypes/selected/data.ts', "export const title = 'Изменено';");
  assert.match(await exportJsx('selected', project), /Изменено/);
  put('.references/source.png', 'PRIVATE');
  for (const id of ['../../../.references/source.png', '../other']) {
    put(entry, `import value from '${id}'; export const meta = {}; export default value;`);
    await assert.rejects(exportJsx('selected', project), /за пределами выбранного прототипа/);
  }
});

test('экспорт JSX оставляет экран, состояние, вид компонентов и обработчики без инструментов галереи', async () => {
  for (const slug of ['collection', 'dashboard', 'initiative']) {
    const source = await exportJsx(slug);
    assert.doesNotMatch(source, /\b(AppProviders|PrototypePage|PageLayout|GlobalStyle|PopupProvider|NotificationsProvider|Variant|useDemoState|meta)\b/);
    assert.doesNotMatch(source, /data-dais-variant|prototypeState|frameElement|location\.hash|usePhoneValue/);
    assert.match(source, /\buseState\(/);
    assert.match(source, /\baddNotification\(/);
    if (slug === 'collection') {
      assert.match(source, /<SegmentProvider/);
      assert.match(source, /<Button\s+size="s" view="accent"/);
      assert.match(source, /<TableCanvas/);
    } else if (slug === 'initiative') {
      assert.match(source, /view=\{statusViews\[row.status\]\}/);
      assert.match(source, /onBackClick=\{draft \? cancel : onBack\}/);
    } else {
      assert.match(source, /<GridDND/);
    }
  }
});

test('Vite экспортирует только выбранный модуль и отклоняет исходные PNG в обеих сборках', async () => {
  // На Windows Vite и Rollup ожидают, что точка входа и каталог сборки на одном диске.
  const local = path.join(root, '.local');
  fs.mkdirSync(local, { recursive: true });
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(local, 'dais-export-test-')));
  const previous = process.env.DAIS_PROTOTYPE;
  try {
    const put = (name, content) => {
      fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
      fs.writeFileSync(path.join(folder, name), content);
    };
    put('package.json', '{"type":"module"}');
    fs.symlinkSync(path.join(root, 'node_modules'), path.join(folder, 'node_modules'), 'junction');
    for (const name of ['vite.config.ts', 'index.html', 'src/mark.svg', 'template-version.json',
      ...['prototypes', 'dev-export', 'preview-server', 'template-version', 'workspace', 'export-html', 'export-jsx', 'content-jsx', 'check-html', 'lib'].map(name => `scripts/${name}.mjs`),
    ]) put(name, fs.readFileSync(path.join(root, name)));
    put('src/main.tsx', "import a from './prototypes/first'; import b from './prototypes/second'; console.log('GALLERY_MARKER', a, b);");
    put('src/standalone.tsx', "import screen from 'virtual:dais-prototype'; console.log(screen);");
    put('src/prototypes/first/index.tsx', "export default 'SELECTED_SCREEN_MARKER'; export const meta = {};");
    put('src/prototypes/second/index.tsx', "export default 'OTHER_SCREEN_MARKER';");
    put('.references/first/source.png', 'SOURCE_PNG_MARKER');
    put('public/unrelated.txt', 'PUBLIC_MARKER');
    put('dist-html/previous/index.html', 'PREVIOUS_EXPORT');
    process.env.DAIS_PROTOTYPE = 'first';
    const compile = mode => build({ root: folder, configFile: path.join(folder, 'vite.config.ts'), mode, logLevel: 'silent' });
    await compile('offline');
    const html = fs.readFileSync(path.join(folder, 'dist-html/first/index.html'), 'utf8');
    assert.match(html, /SELECTED_SCREEN_MARKER/);
    assert.doesNotMatch(html, /OTHER_SCREEN_MARKER|GALLERY_MARKER|SOURCE_PNG_MARKER|PUBLIC_MARKER/);
    assert.deepEqual(fs.readdirSync(path.join(folder, 'dist-html/first')), ['index.html']);
    assert.equal(fs.readFileSync(path.join(folder, 'dist-html/previous/index.html'), 'utf8'), 'PREVIOUS_EXPORT');
    await compile('production');
    const js = fs.readdirSync(path.join(folder, 'dist/assets')).find(name => name.endsWith('.js'));
    assert.match(fs.readFileSync(path.join(folder, 'dist/assets', js), 'utf8'), /OTHER_SCREEN_MARKER/);
    for (const source of [
      "import png from '../../../.references/first/source.png'; export default png; export const meta = {};",
      "import './reference.css'; export default 'screen'; export const meta = {};",
    ]) {
      put('src/prototypes/first/index.tsx', source);
      put('src/prototypes/first/reference.css', "body { background-image: url('../../../.references/first/source.png'); }");
      for (const mode of ['offline', 'production']) await assert.rejects(compile(mode), /Исходные PNG/);
    }
  } finally {
    if (previous === undefined) delete process.env.DAIS_PROTOTYPE; else process.env.DAIS_PROTOTYPE = previous;
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('Storybook получает тот же установочный скилл, что и профиль агента до добавления пути', t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-download-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const result = spawnSync(process.execPath, [path.join(root, 'scripts/distribute-skill.mjs'), 'SKILL.md'], { cwd: folder });
  assert.equal(result.status, 0, result.stderr?.toString());
  assert.deepEqual(fs.readFileSync(path.join(folder, 'SKILL.md')), fs.readFileSync(path.join(root, 'skills/dais-prototypes/SKILL.md')));
});

test('GigaCode останавливает setup и update до изменений, если системные программы не готовы', t => {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dais-usersoft-')));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.cpSync(path.join(root, 'scripts'), path.join(folder, 'scripts'), { recursive: true });
  const profile = path.join(folder, 'profile');
  const emptyPath = path.join(folder, 'empty');
  fs.mkdirSync(emptyPath);
  const npmProbe = path.join(folder, 'npm.cjs');
  fs.writeFileSync(npmProbe, "if (process.argv[2] !== '--version') process.exit(1); console.log('9.9.4');");
  const oldNode = path.join(folder, 'node20.cjs');
  fs.writeFileSync(oldNode, "Object.defineProperty(process.versions, 'node', { value: '20.19.0' });");
  // В Windows переменная Path и переменная PATH эквивалентны.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'path'));
  Object.assign(env, { PATH: emptyPath, HOME: profile, USERPROFILE: profile, GIGACODE_HOME: profile, npm_execpath: npmProbe });
  for (const script of ['setup', 'update']) {
    const result = spawnSync(process.execPath, ['--require', oldNode, path.join(folder, 'scripts', script + '.mjs'), '--client=gigacode'], {
      cwd: folder, env, encoding: 'utf8',
    });
    assert.equal(result.status, 1, result.stderr);
    for (const word of ['UserSoft', '20.19.0', '9.9.4', 'Git', 'Продолжи']) assert.ok(result.stderr.includes(word), result.stderr);
    assert.equal(fs.existsSync(path.join(folder, '.local')), false);
    assert.equal(fs.existsSync(profile), false);
  }
  fs.writeFileSync(npmProbe, "console.log('10.0.0');");
  const onlyGit = spawnSync(process.execPath, [path.join(folder, 'scripts/setup.mjs'), '--client', 'gigacode'], { cwd: folder, env, encoding: 'utf8' });
  assert.equal(onlyGit.status, 1);
  assert.match(onlyGit.stderr, /UserSoft[\s\S]*Git/);
  assert.doesNotMatch(onlyGit.stderr, /Node\.js|npm/);
});

test('фоновый браузер в Linux не наследует пользовательский дисплей', () => {
  const env = { PATH: '/bin', DISPLAY: ':1', XAUTHORITY: '/tmp/auth', WAYLAND_DISPLAY: 'wayland-0', WAYLAND_SOCKET: '3' };
  assert.deepEqual(backgroundEnv(env, 'linux'), { PATH: '/bin' });
  assert.equal(env.DISPLAY, ':1');
  assert.equal(backgroundEnv(env, 'darwin'), env);
});

test('клики требуют Xvfb, сохраняют порядок и принимают только координаты', () => {
  assert.deepEqual(previewArgs(['collection', '--screenshot']), {
    slug: 'collection', screenshot: true, xvfb: false, clicks: [],
  });
  assert.deepEqual(previewArgs(['--gallery', '--click', '100,220', '--click', '0,5']), {
    slug: null, screenshot: false, xvfb: true, clicks: ['100,220', '0,5'],
  });
  assert.equal(previewArgs(['collection', '--xvfb']).xvfb, true);
  assert.throws(() => previewArgs(['--gallery', 'collection']));
  for (const point of ['a,b', '1,-2', '1,2,3', '2,5 click 1']) {
    assert.throws(() => previewArgs(['collection', '--click', point]), /координаты/);
  }
});

test('проверочный заголовок появляется только по специальному запросу на dev-сервере', () => {
  const { transformIndexHtml } = previewServer();
  const marker = 'dais-' + 'a'.repeat(32);
  const originalUrl = '/?__dais_check=' + marker;
  assert.equal(transformIndexHtml('', { originalUrl }), undefined);
  assert.equal(transformIndexHtml('', { server: {}, originalUrl: '/' }), undefined);
  assert.equal(transformIndexHtml('', { server: {}, originalUrl: originalUrl + '%22' }), undefined);
  const [script] = transformIndexHtml('', { server: {}, originalUrl });
  assert.ok(script.children.includes(marker));
});

test('отказ в удалённой отладке распознаётся до тайм-аута, даже если сообщение разбито', async t => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-devtools-'));
  t.after(() => fs.rmSync(profile, { recursive: true, force: true }));
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null, stderr: new PassThrough() });
  const page = waitForPage(profile, child);
  child.stderr.write('DevTools remote debugg');
  child.stderr.end('ing is disallowed by the system admin.');
  await assert.rejects(page, DevToolsUnavailable);
});

test('при отказе CDP в Linux повторяется только обычная проверка, без доступа к рабочему столу', {
  skip: process.platform !== 'linux',
}, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-isolation-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.join(root, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.local'));
  fs.writeFileSync(path.join(dir, '.local/preview-server.json'), '{"url":"http://127.0.0.1:5173","id":"test"}');
  // Подменяем только внешние процессы и ответ Vite. В CI графический сервер не нужен.
  const browser = path.join(dir, 'browser');
  fs.writeFileSync(browser, '#!/bin/sh\necho "remote debugging is disallowed" >&2\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'xvfb-run'), `#!/bin/sh
    test -z "$DISPLAY$WAYLAND_DISPLAY$XAUTHORITY" || exit 1
    test "$1" = "-a" || exit 2
    echo isolated
  `, { mode: 0o755 });
  const check = scenario => promisify(execFile)(process.execPath, ['--input-type=module', '-e', `
    import { check } from './scripts/check-preview.mjs';
    globalThis.fetch = async () => new Response('test');
    await check(null, false, ${scenario ? '() => true' : 'undefined'});
  `], { cwd: dir, env: { ...process.env, PATH: dir, TMPDIR: dir, DISPLAY: ':1', WAYLAND_DISPLAY: 'wayland-0',
    XAUTHORITY: 'user', CHROMIUM_EXECUTABLE_PATH: browser } });
  assert.match((await check(false)).stdout, /isolated/);
  await assert.rejects(check(true), /DevToolsUnavailable/);
  assert.deepEqual(fs.readdirSync(dir).filter(name => name.startsWith('dais-')), []);
});

test('проверка экрана дожидается вкладки после обрыва соединения с DevTools', async t => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-devtools-'));
  t.after(() => fs.rmSync(profile, { recursive: true, force: true }));
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null });
  const portFile = path.join(profile, 'DevToolsActivePort');
  const url = 'ws://127.0.0.1:9222/devtools/page/1';
  const calls = [];
  t.mock.method(globalThis, 'fetch', async address => {
    calls.push(address);
    if (calls.length === 1) throw new TypeError('fetch failed');
    if (calls.length === 2) return Response.json([]);
    return Response.json([{ type: 'page', webSocketDebuggerUrl: url }]);
  });
  fs.writeFileSync(portFile, '');
  const page = waitForPage(profile, child);
  fs.writeFileSync(portFile, '9222\r\n/devtools/browser/1');
  assert.equal(await page, url);
  assert.deepEqual(calls, Array(3).fill('http://127.0.0.1:9222/json/list'));
  child.exitCode = 1;
  await assert.rejects(waitForPage(profile, child), /Браузер завершился/);
  assert.equal(calls.length, 3);
});

test('агент, вкладки и перезапуски Vite используют один ответ GitHub в течение 48 часов', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-updates-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cacheFile = path.join(dir, '.local', 'template-update.json');
  const interval = 172_800_000;
  let time = 0;
  let calls = 0;
  const request = async () => {
    calls++;
    return Response.json({ revision: 2, summary: 'Новые свойства', url: 'https://example.org' });
  };
  const start = revision => createUpdateCheck({ revision }, { cacheFile, request, now: () => time });
  const check = start(1);
  assert.equal(calls, 0);
  const a = check();
  assert.equal(check(), a);
  const update = { revision: 2, summary: 'Новые свойства' };
  assert.deepEqual(await a, { update, checkInMs: interval });
  assert.deepEqual(JSON.parse(fs.readFileSync(cacheFile, 'utf8')), { checkedAt: 0, latest: update });
  time += 47 * 3_600_000;
  assert.deepEqual(await check(), { update, checkInMs: 3_600_000 });
  const restarted = start(1);
  assert.deepEqual(await restarted(), { update, checkInMs: 3_600_000 });
  assert.equal((await start(2)()).update, null);
  time = interval - 1;
  assert.deepEqual((await restarted()).update, update);
  assert.equal(calls, 1);
  time = interval;
  assert.deepEqual(await restarted(), { update, checkInMs: interval });
  await check();
  assert.equal(calls, 2);
});

test('агент и сервер в разных процессах делят запрос и результат до установки зависимостей', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-shared-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.join(root, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src/prototypes/example'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src/prototypes/example/index.tsx'), '');
  fs.writeFileSync(path.join(dir, 'template-version.json'), '{"revision":1}');
  fs.writeFileSync(path.join(dir, 'network.cjs'), `
    globalThis.fetch = async () => {
      require('node:fs').appendFileSync('requests', 'X');
      await new Promise(resolve => setTimeout(resolve, 200));
      return Response.json({ revision: 2, summary: 'Новое' });
    };
  `);
  fs.writeFileSync(path.join(dir, 'server.mjs'), `
    import { projectUpdateCheck } from './scripts/template-version.mjs';
    const check = projectUpdateCheck(process.cwd());
    console.log(JSON.stringify(await check()));
  `);
  async function run(args, enabled = '1') {
    const { stdout } = await promisify(execFile)(process.execPath, ['--require', './network.cjs', ...args], {
      cwd: dir, env: { ...process.env, DAIS_CHECK_UPDATES: enabled },
    });
    return JSON.parse(stdout);
  }
  const status = ['scripts/workspace.mjs', 'status', 'example'];
  assert.equal((await run(status, '0')).templateUpdate, null);
  await run(['scripts/workspace.mjs', 'use', 'example']);
  assert.ok(!fs.existsSync(path.join(dir, 'requests')));
  const [agent, server] = await Promise.all([run(status), run(['server.mjs'])]);
  assert.equal(agent.route, '/#/example');
  assert.deepEqual(agent.templateUpdate, { revision: 2, summary: 'Новое' });
  assert.deepEqual(server.update, agent.templateUpdate);
  assert.deepEqual((await run(status)).templateUpdate, agent.templateUpdate);
  assert.equal(fs.readFileSync(path.join(dir, 'requests'), 'utf8'), 'X');
});

test('ошибка сети тоже кешируется на двое суток, а повреждённый кеш восстанавливается', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-offline-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cacheFile = path.join(dir, 'template-update.json');
  fs.writeFileSync(cacheFile, '{');
  fs.writeFileSync(cacheFile + '.lock', '');
  fs.utimesSync(cacheFile + '.lock', 1, 1);
  let calls = 0;
  const request = async () => {
    if (++calls === 1) throw new Error('offline');
    return Response.json({ revision: 3 });
  };
  const checkAt = time => createUpdateCheck({ revision: 1 }, { cacheFile, request, now: () => time })();
  assert.equal((await checkAt(0)).update, null);
  assert.ok(!fs.existsSync(cacheFile + '.lock'));
  assert.equal((await checkAt(172_799_999)).update, null);
  assert.equal(calls, 1);
  assert.deepEqual((await checkAt(172_800_000)).update, { revision: 3, summary: '' });
  assert.equal(calls, 2);
});

test('галерея пропускает старую, текущую и некорректную версии', async () => {
  for (const response of [
    () => Response.json({ revision: 1 }),
    () => Response.json({ revision: 0 }),
    () => Response.json({ revision: '3' }),
    () => new Response('', { status: 404 }),
    () => { throw new Error('offline'); },
  ]) assert.equal((await createUpdateCheck({ revision: 1 }, { request: response })()).update, null);
});

test('описание версии совпадает с закреплёнными пакетами и навыком', () => {
  const json = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  const info = json('template-version.json');
  const pkg = json('package.json');
  assert.equal(info.history, 'https://github.com/daisforge/prototype-template/commits/main/');
  assert.equal(info.ui, pkg.dependencies['@daisforge/ui']);
  assert.equal(info.mcp, pkg.devDependencies['@daisforge/ui-mcp']);
  const skill = fs.readFileSync(path.join(root, 'skills/dais-prototypes/SKILL.md'), 'utf8');
  assert.ok(skill.includes(`version: '${info.skill}'`));
  assert.ok(Number.isSafeInteger(info.revision) && info.revision > 0);
});

test('только локальный GET запрашивает публичный файл без данных проекта, проверку можно отключить', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-version-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (...args) => {
    calls.push(args);
    return Response.json({ revision: 9999, summary: 'Изменения', history: 'https://example.org/' });
  });
  const previous = process.env.DAIS_CHECK_UPDATES;
  t.after(() => {
    if (previous === undefined) delete process.env.DAIS_CHECK_UPDATES;
    else process.env.DAIS_CHECK_UPDATES = previous;
  });
  function mount(enabled) {
    process.env.DAIS_CHECK_UPDATES = enabled;
    let handler;
    templateVersion().configureServer({ config: { root: dir }, middlewares: { use(url, callback) {
      assert.equal(url, '/__dais/version');
      handler = callback;
    } } });
    return async (host, method = 'GET') => {
      const result = {};
      await handler({ headers: { host }, method }, {
        writeHead(status, headers) { Object.assign(result, { status, headers }); return this; },
        end(body) { if (body) result.data = JSON.parse(body); },
      });
      return result;
    };
  }
  assert.equal((await mount('0')('localhost')).data, null);
  const request = mount('1');
  assert.equal((await request('localhost.example.org')).status, 403);
  assert.equal((await request('127.0.0.1', 'POST')).status, 403);
  assert.equal(calls.length, 0);
  for (const host of ['localhost:5173', '127.0.0.1:5187', '[::1]']) {
    const response = await request(host);
    assert.equal(response.status, 200);
    assert.equal(response.headers['Cache-Control'], 'no-store');
    assert.deepEqual(response.data.update, { revision: 9999, summary: 'Изменения' });
    assert.ok(response.data.checkInMs > 0 && response.data.checkInMs <= 172_800_000);
  }
  assert.equal(calls.length, 1);
  const [[url, options]] = calls;
  assert.equal(url, 'https://raw.githubusercontent.com/daisforge/prototype-template/main/template-version.json');
  assert.deepEqual(Object.keys(options).sort(), ['redirect', 'signal']);
  assert.equal(options.redirect, 'error');
});

test('повторная запись профиля и синхронизация навыков не трогают неизменённые файлы', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-repeat-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'profile', 'settings.json');
  fs.cpSync(path.join(root, '.agents/skills'), path.join(dir, '.agents/skills'), { recursive: true });
  const skill = path.join(dir, '.gigacode/skills/dais-setup/SKILL.md');
  syncSkills(dir);
  writeLocalFile(file, '{}');
  for (const target of [file, skill]) fs.utimesSync(target, 1000000, 1000000);
  syncSkills(dir);
  writeLocalFile(file, '{}');
  for (const target of [file, skill]) assert.equal(fs.statSync(target).mtimeMs, 1000000000);
  writeLocalFile(file, '{"changed":true}');
  assert.equal(fs.readFileSync(file, 'utf8'), '{"changed":true}');
});

test('повторная настройка оставляет настройки и комментарии Codex без изменений', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dais-codex-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  await writeAgentConfigs(dir);
  const file = path.join(dir, '.codex/config.toml');
  const generated = fs.readFileSync(file, 'utf8');
  for (const original of [generated + '\n# Локальная настройка\nenabled = false\n',
    '[mcp_servers.dais-ui]\ncommand = "custom-command"\n']) {
    fs.writeFileSync(file, original);
    await writeAgentConfigs(dir);
    assert.equal(fs.readFileSync(file, 'utf8'), original);
  }
});

test('npm ci сообщает время раз в минуту и останавливает таймер при выходе', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 0 });
  const messages = [];
  t.mock.method(console, 'log', line => { messages.push(line); });
  for (const code of [0, 1]) {
    const child = new EventEmitter();
    const pending = installDependencies((_cmd, args) => {
      assert.deepEqual(args.slice(-3), ['ci', '--no-audit', '--no-fund']);
      return child;
    });
    assert.match(messages.at(-1), /10 минут/);
    t.mock.timers.tick(60_000);
    assert.match(messages.at(-1), /1 мин/);
    child.emit('close', code);
    if (code) await assert.rejects(pending, /npm ci прервана/);
    else await pending;
    const finalCount = messages.length;
    t.mock.timers.tick(60_000);
    assert.equal(messages.length, finalCount);
  }
});
