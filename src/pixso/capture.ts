/*
 * Открытый экран прототипа в JSON для плагина Pixso «Экран из JSON» (формат описан в types.ts).
 * Ничего не отправляет в сеть. Библиотеку DAIS не подменяем и в разметку ничего не пишем.
 *
 *   react-tree.ts   какие компоненты DAIS на экране и с какими пропсами, из дерева React
 *   library.ts      имена компонентов по функциям из @daisforge/ui
 *   dais.ts         списки имён: что раскладка, что группа, что поле, что окно
 *   screen.ts       компоненты, пропсы и подписи по узлам страницы
 *   page.ts         размеры и видимость узлов
 *   layout.ts       ряды и колонки, зазоры, поля, растяжение
 *   convert.ts      каким блоком становится компонент
 *   component.ts    свойства, подписи и значения одного компонента
 *   props.ts        пропсы, которые влияют на вид
 *   slots.ts        разметка, переданная в свойствах
 *   table.ts        настройки, столбцы и строки TableCanvas
 *   table-cells.ts  тексты и компоненты в ячейках
 *   windows.ts      окна поверх экрана
 *   wide.ts         съёмка на ширине 1920 из узкого окна
 */

import { convert } from './convert';
import { ITEM_GROUPS } from './dais';
import { containerBlocks } from './layout';
import { loadLibrary } from './library';
import { readScreen } from './screen';
import type { Block, PixsoCapture, PixsoScreen, PropValue } from './types';
import { overlays } from './windows';

/* Пагинация сразу под таблицей встаёт в её футер */
function tidy(list: Block[]): Block[] {
  const out: Block[] = [];
  list.forEach((b) => {
    const prev = out.at(-1);
    if (prev?.type === 'table' && !prev.footer && b.type === 'component' && b.name === 'Pagination') { prev.footer = b; return; }
    if ('children' in b && b.children) { b.children = tidy(b.children); }
    out.push(b);
  });
  return out;
}

/* Имя экрана: заголовок страницы и выбранный сегмент или вкладка */
function screenName(body: Block[], fallback: string) {
  let title: PropValue = '';
  let part = '';
  const find = (list: Block[]) => list.forEach((b) => {
    if (!title && b.type === 'pageTitle' && b.title) { title = b.title; }
    if (!part && b.type === 'component' && b.name !== 'List' && ITEM_GROUPS.test(b.name) && b.items && b.items.length > 1) {
      const active = b.items.find((x) => typeof x === 'object' && x.active);
      if (typeof active === 'object') { part = active.text; }
    }
    if ('children' in b && b.children) { find(b.children); }
  });
  find(body);
  return `${title || fallback}${part ? ' · ' + part : ''}`;
}

async function captureForPixso(root: HTMLElement, prototype: string): Promise<PixsoCapture> {
  const lib = await loadLibrary();
  const screen = readScreen(root, lib, convert);
  const { report } = screen;
  let body = tidy(containerBlocks(screen, root));
  const windows = overlays(screen);
  report.windows = windows.length;
  /* Корневая колонка: поле страницы и зазор 24 ставит сам плагин, обёртку снимаем */
  if (body.length === 1 && body[0].type === 'stack' && body[0].direction === 'column') { body = body[0].children; }

  const name = screenName(body, document.title || 'Экран прототипа');
  const json: PixsoScreen = {
    format: 'screen-builder/1',
    screen: { name, width: 1920, layout: 'finai-page', theme: 'light' },
    source: {
      from: 'prototype', prototype, ds: 'DAIS @daisforge/ui ' + lib.version, captured: new Date().toISOString(),
      viewport: [window.innerWidth, window.innerHeight], tool: 'Шаблон прототипов DAIS',
    },
    body,
  };
  if (windows.length) { json.overlays = windows; }
  const fileName = name.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) + '.json';
  return { json, text: JSON.stringify(json, null, 1), fileName, report };
}

/** Экран, который сейчас открыт в шаблоне. Общая точка входа для меню и npm run export:pixso */
export function capturePrototype(slug: string): Promise<PixsoCapture> {
  const screen = document.querySelector<HTMLElement>('[data-prototype]');
  if (!screen || screen.dataset.prototype !== slug) { return Promise.reject(new Error('Экран не найден')); }
  return captureForPixso(screen, `src/prototypes/${slug}/index.tsx`);
}
