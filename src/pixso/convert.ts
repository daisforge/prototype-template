/* Компонент DAIS с экрана блоками для Pixso: какой компонент каким блоком становится */

import { buttonBlock, componentBlock, itemsBlock } from './component';
import { CHARTS, GROUPS, INPUTS, ITEM_GROUPS, ITEM_PART, LAYOUT, TYPOGRAPHY, WIDGET_PART, WINDOW_PART, WINDOWS, WRAPPERS } from './dais';
import { containerBlocks, flatBlocks, partContent } from './layout';
import { anyText, box, round, visibleEl, widthOf } from './page';
import { short } from './props';
import { isObject } from './react-tree';
import type { Screen } from './screen';
import { ownTextWithout, slotsOf } from './slots';
import { tableBlock } from './table';
import type { Block, BlockItem, BlockProps, ComponentBlock, PageTitleBlock, PlaceholderBlock } from './types';
import { windowBlock } from './windows';

function pageTitleBlock(screen: Screen, el: Element, p: BlockProps): PageTitleBlock {
  const { breadcrumbs } = screen.rawProps(el);
  const crumbs = isObject(breadcrumbs) && !Array.isArray(breadcrumbs) ? breadcrumbs.items : breadcrumbs;
  const path = (Array.isArray(crumbs) ? crumbs : []).map((x) => short((isObject(x) ? x.title || x.label || x.text : x) || '')).filter(Boolean);
  const heading = el.querySelector('h1, h2, h3, [role="heading"]');
  const rightParts = (x: Element): Block[] => {
    const n = screen.name(x);
    if (LAYOUT.has(n)) { return screen.nearest(x).flatMap(rightParts); }
    return n === 'Breadcrumbs' ? [] : screen.convert(x);
  };
  const right = screen.nearest(el).flatMap(rightParts);
  return {
    type: 'pageTitle', breadcrumbs: path.length ? path : undefined, title: p.title || (heading ? anyText(heading) : ''),
    subtitle: p.subtitle || p.subTitle || undefined, back: p.showBackButton === true || undefined, right: right.length ? right : undefined,
  };
}

/* Графики: заглушка своего размера, в подписи название и данные */
function chartBlock(screen: Screen, el: Element, n: string): PlaceholderBlock {
  const raw = screen.rawProps(el);
  const data = isObject(raw.data) ? raw.data : {};
  const items = (Array.isArray(data.items) ? data.items.slice(0, 12) : [])
    .map((x) => short(isObject(x) ? `${x.name || x.label || x.id || ''} ${x.value !== undefined ? x.value : ''}` : x));
  if (!items.length && raw.value !== undefined) { items.push(short(raw.value)); }
  const title = short(data.title || raw.title || '');
  const unit = data.unit || raw.unit;
  const label = (title ? title + ' ' : '') + '(' + n + (unit ? ', ' + short(unit) : '') + (items.length ? ': ' + items.join(', ') : '') + ')';
  const b = box(el);
  screen.report.placeholders++;
  screen.report.unlabeled.push(n);
  return {
    type: 'placeholder', label: label.trim(), reason: 'График ' + n + ' из DAIS ' + screen.lib.version + ', пары в таблице соответствий плагина пока нет',
    width: widthOf(el), height: b ? round(b.height) : 240,
  };
}

/* Виджет: подписи шапки в texts, тело и футер в слоте content, места под футер в шаблоне Pixso нет */
function widgetBlock(screen: Screen, el: Element, p: BlockProps): ComponentBlock {
  const found: Partial<Record<string, Element>> = {};
  const walk = (n: Element) => screen.nearest(n).forEach((c) => {
    const part = screen.name(c).match(WIDGET_PART)?.[1];
    if (part) { found[part] ??= c; } else if (screen.name(c) !== 'Widget') { walk(c); }
  });
  walk(el);
  const b: ComponentBlock = { type: 'component', name: 'Widget', props: {} };
  Object.keys(p).forEach((k) => { if (p[k] !== true && !Array.isArray(p[k])) { b.props[k] = p[k]; } });
  if (found.Header) {
    const { texts, badge } = componentBlock(screen, found.Header, 'Widget.Header', screen.props(found.Header));
    if (texts) { b.texts = texts; }
    const drawn = screen.nearest(found.Header).find((x) => screen.name(x) === 'Badge');
    if (badge) { b.badge = badge; } else if (drawn) { b.badge = { text: screen.props(drawn).text || screen.ownText(drawn) }; }
  }
  const content = [found.Content, found.Footer].flatMap((x) => (x ? partContent(screen, x) : []));
  if (content.length) { b.slots = { content }; }
  b.width = widthOf(el);
  return b;
}

/* Карточка это белая поверхность. Когда внутри виджет, поверхность даёт он, а соседи встают в его тело */
function cardBlocks(screen: Screen, el: Element): Block[] {
  const blocks = containerBlocks(screen, el);
  const list = flatBlocks(blocks);
  const widgets = list.flatMap((b) => (b.type === 'component' && b.name === 'Widget' ? [b] : []));
  if (widgets.length !== 1 || list.length === 1) { return blocks; }
  const [widget] = widgets;
  const at = list.indexOf(widget);
  widget.slots = { content: [...list.slice(0, at), ...(widget.slots?.content ?? []), ...list.slice(at + 1)] };
  return [widget];
}

function accordionBlocks(screen: Screen, el: Element, n: string, p: BlockProps): Block[] {
  const b = componentBlock(screen, el, n, p);
  delete b.text;
  const parts = screen.nearest(el).filter((x) => screen.name(x) === 'AccordionItem');
  b.items = parts.map((x) => {
    screen.done.add(x);
    const { title, opened } = screen.props(x);
    const item: BlockItem = { text: String(title || screen.ownText(x)).slice(0, 120) };
    if (opened === true) { item.active = true; }
    return item;
  });
  return [b, ...parts.flatMap((x) => nested(screen, x, 'AccordionItem'))];
}

function treeBlock(screen: Screen, el: Element, n: string, p: BlockProps): ComponentBlock {
  const b = componentBlock(screen, el, n, p);
  const nodes = [...el.querySelectorAll('[role="treeitem"]')].filter(visibleEl);
  if (nodes.length) { b.items = nodes.slice(0, 60).map((x) => ({ text: short(anyText(x)), level: x.querySelectorAll('.rc-tree-indent-unit').length })); }
  return b;
}

function emptyStateBlock(screen: Screen, el: Element, n: string, p: BlockProps): ComponentBlock {
  const raw = screen.rawProps(el);
  const b = componentBlock(screen, el, n, p);
  delete b.items;
  const buttons = [raw.buttons, raw.extraButton].flat().flatMap((x) => (isObject(x) && isObject(x.props)
    ? [buttonBlock(screen, x.props, undefined, /link/i.test(String(x.type)) ? 'LinkButton' : 'Button')] : []));
  if (buttons.length) { b.buttons = buttons; }
  return b;
}

/* Обычный компонент и содержимое его слотов */
function atomBlock(screen: Screen, el: Element, n: string, p: BlockProps): ComponentBlock {
  const b = componentBlock(screen, el, n, p);
  const read = (atom: boolean) => { try { return slotsOf(screen, el, p, atom); } catch { return null; } };
  const slots = read(false);
  if (slots) {
    b.slots = slots;
    Object.keys(slots).forEach((k) => { delete b.props[k]; });
    delete b.text;
  }
  const sides = read(true);
  if (sides) {
    b.slots = { ...b.slots, ...sides };
    if (b.text) { b.text = ownTextWithout(screen, el, sides) || undefined; }
  }
  return b;
}

/* Компоненты внутри, которым в самом блоке места не нашлось: встают следом, поля ввода их только называют */
function nested(screen: Screen, el: Element, n: string): Block[] {
  const rest = screen.nearest(el).filter((x) => {
    const inner = screen.name(x);
    return !screen.done.has(x) && !ITEM_PART.test(inner) && !(inner === 'Link' && TYPOGRAPHY.test(n));
  });
  if (INPUTS.test(n)) { rest.forEach((x) => screen.report.lost.push(n + ' → ' + screen.name(x))); return []; }
  return rest.flatMap((x) => screen.convert(x));
}

function blocksOf(screen: Screen, el: Element, n: string, p: BlockProps): Block[] {
  const { report } = screen;
  if (WRAPPERS.test(n) && screen.hasComponents(el)) { return containerBlocks(screen, el); }
  if (n === 'Card') { return cardBlocks(screen, el); }
  if (LAYOUT.has(n)) { return containerBlocks(screen, el); }
  if (WINDOWS.test(n)) { return [windowBlock(screen, el, n, p)]; }
  if (WINDOW_PART.test(n) && !n.endsWith('Header')) {
    const b = componentBlock(screen, el, n, p);
    delete b.text;
    b.children = partContent(screen, el);
    return [b];
  }
  if (n === 'TableCanvas') {
    report.tables++;
    const { fiber, props } = screen.component(el)!;
    const b = tableBlock(screen.lib, props, fiber, (text) => report.errors.push('Таблица, ' + text));
    b.width = widthOf(el);
    return [b];
  }
  if (CHARTS.test(n)) { return [chartBlock(screen, el, n)]; }

  report.components++;
  if (n === 'Widget') { return [widgetBlock(screen, el, p)]; }
  if (n === 'PageTitle') { return [pageTitleBlock(screen, el, p)]; }
  if (ITEM_GROUPS.test(n)) { return [itemsBlock(screen, el, n, p)]; }
  if (n === 'Accordion') { return accordionBlocks(screen, el, n, p); }
  if (GROUPS.has(n)) {
    const b = componentBlock(screen, el, n, p);
    delete b.text;
    b.children = screen.nearest(el).flatMap((x) => screen.convert(x));
    return [b];
  }
  if (n === 'Tree') { return [treeBlock(screen, el, n, p)]; }
  if (n === 'EmptyState') { return [emptyStateBlock(screen, el, n, p)]; }
  return [atomBlock(screen, el, n, p)];
}

/** Компонент и то, чему в его блоке места не нашлось */
export function convert(screen: Screen, el: Element): Block[] {
  screen.done.add(el);
  const n = screen.name(el);
  const blocks = blocksOf(screen, el, n, screen.props(el));
  /* Эти забирают всё своё содержимое сами */
  const whole = LAYOUT.has(n) || GROUPS.has(n) || [WRAPPERS, CHARTS, WINDOW_PART, WINDOWS, /^(Widget|PageTitle|TableCanvas)/].some((x) => x.test(n));
  return whole ? blocks : [...blocks, ...nested(screen, el, n)];
}
