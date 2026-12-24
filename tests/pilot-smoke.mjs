/** Установка в чистый профиль, повторный вход, вызов MCP и скачивание HTML. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { execFile, spawnSync } from 'node:child_process';
import { root } from '../scripts/lib.mjs';
import { setup } from '../scripts/setup.mjs';
import { check as checkPreview } from '../scripts/check-preview.mjs';
import version from '../template-version.json' with { type: 'json' };

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dais smoke '));
const foreign = path.join(home, 'another workspace');
const slug = 'pilot-smoke';
const cache = path.join(root, '.local', 'template-update.json');
const projectSettings = [path.join(root, '.gigacode', 'settings.json'), path.join(root, '.mcp.json')];
const snapshots = [cache, path.join(root, '.local', 'dais-prototype.json'),
  path.join(root, '.local', 'gigacode-defaults-applied'), ...projectSettings]
  .map(file => [file, fs.existsSync(file) ? fs.readFileSync(file) : undefined]);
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
  const profileServer = () => JSON.parse(fs.readFileSync(config, 'utf8')).mcpServers['dais-ui'];
  const assertProfileOnly = () => {
    assert.equal(profileServer().cwd, root);
    for (const file of projectSettings) {
      if (fs.existsSync(file)) assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).mcpServers?.['dais-ui'], undefined);
    }
  };
  const profileSkill = path.join(home, '.gigacode', 'skills', 'dais-prototypes', 'SKILL.md');
  fs.mkdirSync(path.dirname(profileSkill), { recursive: true });
  fs.copyFileSync(downloaded, profileSkill);
  // Недоступный указатель не должен мешать установке скилла с запасным путём.
  const registryFile = path.join(home, '.dais-prototypes', 'project.json');
  fs.mkdirSync(registryFile, { recursive: true });
  await setup(options);
  const workspace = JSON.parse(fs.readFileSync(projectSettings[0], 'utf8'));
  assert.equal(workspace.tools.sandbox, 'workspace');
  assert.equal(workspace.tools.approvalMode, 'auto-edit');
  assert.ok(workspace.permissions.allow.includes('Bash(node scripts/workspace.mjs use *)'));
  assert.ok(workspace.permissions.allow.includes('Bash(npm run prototype:check -- *)'));
  assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).permissions, undefined);
  assert.ok(fs.readFileSync(profileSkill, 'utf8').includes(JSON.stringify(root)));
  fs.rmdirSync(registryFile);
  assertProfileOnly();
  for (const file of projectSettings) {
    fs.writeFileSync(file, JSON.stringify({ custom: true, mcpServers: { 'dais-ui': profileServer(), other: { command: 'other' } } }));
  }
  const unchanged = [profileSkill, config, path.join(root, '.codex/config.toml')];
  const beforeRetry = unchanged.map(file => fs.statSync(file, { bigint: true }).mtimeNs);
  const retry = await setup(options);
  assert.deepEqual(unchanged.map(file => fs.statSync(file, { bigint: true }).mtimeNs), beforeRetry);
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
  // Общий ответ следующего выпуска для агента и Vite, без обращения к GitHub.
  const latest = { revision: version.revision + 1, summary: 'Тестовый выпуск' };
  fs.writeFileSync(cache, JSON.stringify({ checkedAt: Date.now(), latest }));
  process.env.DAIS_CHECK_UPDATES = '1';
  const status = JSON.parse(node('workspace.mjs', ['status'], foreign));
  assert.deepEqual(status.templateUpdate, latest);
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
  const server = await createServer({
    server: { host: '127.0.0.1', port: 0 }, logLevel: 'error',
  });
  try {
    await server.listen();
    await checkPreview(slug, false, async () => {
      for (let i = 0; i < 50 && !document.querySelector('.template-update-strip'); i++) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      const notice = document.querySelector('.template-update-strip');
      if (!notice) throw new Error('В прямой ссылке на личный прототип нет уведомления');
      const screen = document.querySelector('[data-prototype]');
      const top = screen.getBoundingClientRect().top;
      notice.querySelector('summary').click();
      if (!notice.innerText.includes('Тестовый выпуск')) throw new Error('Нет описания выпуска');
      notice.querySelector('button').click();
      await new Promise(resolve => requestAnimationFrame(resolve));
      if (notice.isConnected || screen.getBoundingClientRect().top !== top) throw new Error('Плашка изменила макет');
    });
    await checkPreview(null, false, async () => {
      const waitFor = async condition => {
        for (let i = 0; i < 50; i++) {
          if (condition()) return;
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        throw new Error('Галерея не перешла в ожидаемое состояние ' + condition);
      };
      const notice = () => document.querySelector('aside[aria-label="Обновление шаблона"]');
      await waitFor(() => notice()?.innerText.includes('Тестовый выпуск'));
      notice().querySelector('summary').click();
      await waitFor(() => notice().innerText.includes('Обнови DAIS'));
      notice().querySelector('button').click();
      await waitFor(() => !notice());
      if (!document.querySelector('a[href="#/pilot-smoke"]')) throw new Error('Не виден личный прототип');
      document.querySelector('[aria-pressed="false"]').click();
      await waitFor(() => document.querySelector('a[href="#/collection"]'));
    });
    assert.equal(JSON.parse(node('workspace.mjs', ['status'], foreign)).selectedPrototype, slug);
    console.log('✓ В галерее видны свои прототипы, примеры и уведомление с инструкцией.');
    const check = (env = process.env) => promisify(execFile)(process.execPath, [path.join(root, 'scripts/check-preview.mjs'), slug], { cwd: foreign, env });
    const previewEnv = { ...process.env };
    if (process.platform === 'win32') {
      // Некоторые клиенты передают неполное окружение установленному Node.
      for (const key of Object.keys(previewEnv)) {
        if (['programfiles(x86)', 'programfiles', 'programw6432', 'localappdata', 'chromium_executable_path'].includes(key.toLowerCase())) delete previewEnv[key];
      }
    }
    const gallery = await promisify(execFile)(process.execPath, [path.join(root, 'scripts/check-preview.mjs'), '--gallery'], { cwd: foreign, env: previewEnv });
    assert.ok(gallery.stdout.includes(server.resolvedUrls.local[0]));
    assert.equal(JSON.parse(node('workspace.mjs', ['status'], foreign)).selectedPrototype, slug);
    await check(previewEnv);
    const screenFile = path.join(variant, 'index.tsx');
    const original = fs.readFileSync(screenFile, 'utf8');
    try {
      const { checkReview } = await import('./review-smoke.mjs');
      fs.writeFileSync(screenFile, `import { Variant } from '../../review/Variant';
import { Button } from '@daisforge/ui';
` + original.replace('<main aria-label={meta.title} />', `<Variant id="test.save" component="Button" initial={{ view: 'accent' }}>
        {props => <Button {...props} size="s">Сохранить</Button>}
      </Variant>`));
      await checkPreview(slug, false, checkReview);
      console.log('✓ Вариант кнопки меняется на снимке, попадает в историю и список, исходный экран восстановлен.');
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
    assert.equal((await download(slug + '.jsx', 'https://other.invalid')).status, 403);
    assert.equal((await download(slug + '.jsx', url.origin, 'GET')).status, 405);
    assert.equal((await download('no-such-screen.jsx', url.origin)).status, 404);
    const code = await download(slug + '.jsx', url.origin);
    assert.equal(code.status, 200);
    assert.equal(code.headers.get('Content-Disposition'), `attachment; filename="${slug}.jsx"`);
    const jsx = await code.text();
    assert.match(jsx, /Проверка пилота/);
    assert.match(jsx, /<PageTitle/);
    assert.doesNotMatch(jsx, /Скачать JSX|jsx-runtime|from ['"]\.|AppProviders|GlobalStyle|PageLayout|PopupProvider/);
    const response = await download(slug, url.origin);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Disposition'), `attachment; filename="${slug}.html"`);
    const html = await response.text();
    assert.match(html, /Проверка пилота/);
    assert.doesNotMatch(html, /Скачать HTML|Скачать JSX|Скачать для Pixso|screen-builder|<script[^>]+src=|__dais\/version/);
    console.log('✓ localhost вернул автономный HTML выбранного экрана.');
    const { exportPixso } = await import('../scripts/export-pixso.mjs');
    const read = async id => JSON.parse(fs.readFileSync((await exportPixso(id, home)).file, 'utf8'));
    const names = blocks => blocks.flatMap(block => [block.name ?? block.type,
      ...names(block.children ?? []), ...Object.values(block.slots ?? {}).flatMap(names)]);
    const collection = await read('collection');
    assert.equal(collection.format, 'screen-builder/1');
    const blocks = names(collection.body);
    for (const name of ['pageTitle', 'FiltersActions', 'SegmentGroup', 'Select', 'Button', 'TableCanvas']) assert.ok(blocks.includes(name), name);
    assert.match(JSON.stringify(collection), /IN-1044.*Итого \(12\)/);
    // Карточка, виджет и сетка не должны скрывать своё содержимое.
    const card = names((await read('initiative')).body);
    assert.ok(['Widget', 'TextField', 'Select', 'NumberFormat'].every(name => card.includes(name)));
    assert.equal(card.filter(name => name === 'Button').length, 2);
    assert.equal(names((await read('dashboard')).body).filter(name => name === 'placeholder').length, 8);
    console.log('✓ Три примера сняты для Pixso с таблицей, полями и виджетами.');
    // После одного нажатия React хранит рядом прошлое состояние: снимок обязан взять текущее.
    try {
      fs.writeFileSync(screenFile, `import { useState } from 'react';
import { Button, Flow, List, ListItem, ModalDFConfirmation, PageTitle } from '@daisforge/ui';
export const meta = { title: 'Проверка снимка', description: '', category: 'Прототип', status: 'Черновик' };
export default function PilotSmoke() {
  const [step, setStep] = useState(0);
  return <Flow orientation="vertical" mainAxisGap="16px">
    <PageTitle title={'Шаг ' + step} />
    <Button id="next-step" size="s" view={step ? 'accent' : 'secondary'} onClick={() => setStep(step + 1)}>Дальше</Button>
    <List size="s"><ListItem>Первый пункт</ListItem><ListItem>Второй пункт</ListItem></List>
    <ModalDFConfirmation opened={step > 0} onClose={() => setStep(0)}
      content={{ header: 'Продолжить?', body: 'Черновик сохранится', mainButton: { text: 'Да' } }} />
  </Flow>;
}
`);
      const clicked = await checkPreview(slug, false, async () => {
        document.querySelector('#next-step').click();
        await new Promise(resolve => setTimeout(resolve, 1000));
        const { capturePrototype } = await import('/src/pixso/capture.ts');
        return (await capturePrototype(location.hash.slice(2))).json;
      });
      assert.equal(clicked.body.find(block => block.type === 'pageTitle').title, 'Шаг 1');
      assert.equal(clicked.body.find(block => block.name === 'Button').props.view, 'accent');
      assert.deepEqual(clicked.body.find(block => block.name === 'List').items.map(item => item.text), ['Первый пункт', 'Второй пункт']);
      assert.match(JSON.stringify(clicked.overlays), /Продолжить\?.*Черновик сохранится.*"Да"/);
      console.log('✓ Снимок для Pixso берёт состояние после нажатия и открытое окно.');
      const { checkPixsoMarks, checkPixsoTableState, checkPixsoValues } = await import('./pixso-smoke.mjs');
      await checkPixsoValues(slug, screenFile);
      await checkPixsoMarks(slug, screenFile);
      await checkPixsoTableState();
      console.log('✓ В файле для Pixso нет пароля, есть выбранные значения, тексты из справочника, текущие итоги и состояние таблицы, из узкого окна экран снят на 1920.');
    } finally { fs.writeFileSync(screenFile, original); }
  } finally { await server.close(); }
} finally {
  fs.rmSync(variant, { recursive: true, force: true });
  for (const [file, original] of snapshots) {
    if (original === undefined) fs.rmSync(file, { force: true });
    else fs.writeFileSync(file, original);
  }
  fs.rmSync(home, { recursive: true, force: true });
}
