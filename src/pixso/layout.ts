/* Раскладка со страницы: ряды и колонки, зазоры, поля и растяжение. Свои блоки прототипа становятся заглушками */

import { anyText, box, css, isContents, kids, px, round, widthOf, type Box } from './page';
import type { Screen } from './screen';
import type { Block, Width } from './types';

type Placed = { el: Element; b: Box };
type Cell = { w: number; blocks: Block[] };

const isFlex = (s: CSSStyleDeclaration) => s.display.includes('flex') || s.display.includes('grid');
const isRow = (s: CSSStyleDeclaration) => {
  if (s.display.includes('flex')) { return s.flexDirection.startsWith('row'); }
  return s.display.includes('grid') && (s.gridTemplateColumns || '').split(' ').filter(Boolean).length > 1;
};
const middle = (list: number[]) => {
  const d = list.filter((x) => x >= 0).sort((x, y) => x - y);
  return d.length ? round(d[Math.floor(d.length / 2)]) : 0;
};
const isClear = (color: string) => color === 'rgba(0, 0, 0, 0)' || color === 'transparent';

function gapOf(s: CSSStyleDeclaration, row: boolean, children: Element[]) {
  const g = parseFloat(row ? s.columnGap : s.rowGap);
  if (g > 0) { return round(g); }
  const between = children.slice(1).flatMap((child, i) => {
    const a = box(children[i]), b = box(child);
    return a && b ? [row ? b.left - a.right : b.top - a.bottom] : [];
  });
  return middle(between);
}

function paddingOf(s: CSSStyleDeclaration) {
  const p = [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map((x) => round(px(x)));
  if (p.some((x) => x !== p[0])) { return p; }
  return p[0] || undefined;
}

/* Браузеры называют край по-разному: flex-end, flow-end или end */
const edge = (v: string) => (v || '').replace(/^(flex|flow)-/, '');
const alignOf = (v: string) => (['start', 'center', 'end'] as const).find((x) => x === edge(v));

function isSpacer(screen: Screen, el: Element) {
  const s = css(el);
  return parseFloat(s.flexGrow) > 0 && !screen.hasComponents(el) && !anyText(el) && isClear(s.backgroundColor);
}

function hasLook(el: Element, s: CSSStyleDeclaration) {
  return !!anyText(el) || !!el.querySelector('img, svg, canvas, video') || (!!s.backgroundColor && !isClear(s.backgroundColor))
    || parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderLeftWidth) > 0 || !!el.getAttribute('aria-label');
}

/* Свои детали раскладок DAIS: разделитель SplitView, ручки GridDND */
function isInternal(screen: Screen, el: Element) {
  return !screen.name(el) && !screen.hasComponents(el) && screen.tree.isPartOf(el, /^(SplitView|GridDND)$/);
}

function leafBlocks(screen: Screen, el: Element): Block[] {
  const s = css(el), b = box(el);
  if (!b || b.width < 8 || b.height < 8 || !hasLook(el, s)) { return []; }
  /* Служебные узлы самого DAIS без текста */
  if (!anyText(el) && screen.tree.isLibraryNode(el)) { return []; }
  const label = el.getAttribute('aria-label') || el.getAttribute('title') || anyText(el).slice(0, 60) || 'Блок';
  screen.report.placeholders++;
  screen.report.unlabeled.push(label);
  return [{ type: 'placeholder', label, reason: 'В прототипе свой блок, не из DAIS', width: widthOf(el), height: round(b.height) }];
}

/* Ширины в ряду. «Во всю ширину» блок сообщает про свою обёртку, а в ряду так тянется
   только самый широкий, остальные получают ширину числом. Ряд с пустым местом не растягиваем */
function rowChildren(cells: Cell[], free: boolean): Block[] {
  const max = Math.max(...cells.map((c) => c.w));
  return cells.flatMap((c) => {
    const width: Width = !free && c.w >= max - 4 ? 'fill' : round(c.w);
    if (c.blocks.length > 1) { return [{ type: 'stack', direction: 'column', gap: 0, width, children: c.blocks }]; }
    const [only] = c.blocks;
    if (only && 'width' in only && only.width === 'fill') { only.width = width; }
    return c.blocks;
  });
}

/* Сетка в несколько строк и блоки, поставленные координатами: режем по просветам на строки и колонки */
function cut(screen: Screen, items: Placed[]): Block[] {
  if (items.length === 1) { return nodeBlocks(screen, items[0].el); }
  const split = (from: 'top' | 'left', to: 'bottom' | 'right') => {
    const groups: { items: Placed[]; start: number; end: number }[] = [];
    [...items].sort((x, y) => x.b[from] - y.b[from]).forEach((it) => {
      const last = groups.at(-1);
      if (last && it.b[from] < last.end - 1) { last.items.push(it); last.end = Math.max(last.end, it.b[to]); } else { groups.push({ items: [it], start: it.b[from], end: it.b[to] }); }
    });
    return groups;
  };
  const rows = split('top', 'bottom');
  const groups = rows.length > 1 ? rows : split('left', 'right');
  if (groups.length === 1) { return items.flatMap((it) => nodeBlocks(screen, it.el)); }
  const gap = middle(groups.slice(1).map((g, i) => g.start - groups[i].end));
  if (rows.length > 1) { return [{ type: 'stack', direction: 'column', gap, width: 'fill', children: rows.flatMap((g) => cut(screen, g.items)) }]; }
  const children = rowChildren(groups.map((g) => ({ w: g.end - g.start, blocks: cut(screen, g.items) })), false);
  return [{ type: 'stack', direction: 'row', gap, width: 'fill', children }];
}

function needsCut(s: CSSStyleDeclaration, list: Element[]) {
  if (list.length < 2) { return false; }
  if (list.some((c) => css(c).position === 'absolute')) { return true; }
  if (!isFlex(s) || !isRow(s)) { return false; }
  const boxes = list.map(box).filter((b) => b !== null);
  return boxes.some((x) => boxes.some((y) => y.top >= x.bottom - 1 && y.height > 0));
}

/* Меню поверх карточки: лежит внутри соседа, своего места в раскладке нет */
function withoutCovered(items: Placed[]) {
  const inside = (x: Placed, y: Placed) => x !== y && css(x.el).position === 'absolute'
    && x.b.left >= y.b.left - 1 && x.b.right <= y.b.right + 1 && x.b.top >= y.b.top - 1 && x.b.bottom <= y.b.bottom + 1;
  return items.filter((x) => !items.some((y) => inside(x, y) && !inside(y, x)));
}

function rowBlocks(screen: Screen, el: Element, s: CSSStyleDeclaration, list: Element[], gap: number): Block[] {
  const cells = list.map((c): Cell | null => (isSpacer(screen, c) ? null : { w: box(c)!.width, blocks: nodeBlocks(screen, c) }));
  const real = cells.filter((c) => c !== null);
  const used = real.reduce((sum, c) => sum + c.w, 0) + gap * (list.length - 1);
  const free = real.length !== cells.length || used < box(el)!.width - px(s.paddingLeft) - px(s.paddingRight) - 8;
  const ready = real.length ? rowChildren(real, free) : [];
  const children: Block[] = real.length === cells.length ? ready : cells.flatMap((c) => (c ? c.blocks : [{ type: 'spacer' as const }]));
  return free && children.length && edge(s.justifyContent) === 'end' ? [{ type: 'spacer' }, ...children] : children;
}

/** Содержимое узла рядом или колонкой */
export function containerBlocks(screen: Screen, el: Element): Block[] {
  const parts = (x: Element) => kids(x).filter((c) => !isInternal(screen, c));
  let list = parts(el);
  while (list.length === 1 && !screen.name(list[0]) && !list[0].getAttribute('aria-label')) { el = list[0]; list = parts(el); }
  if (list.length === 1 && screen.name(list[0])) { return screen.convert(list[0]); }
  if (!list.length) { return leafBlocks(screen, el); }
  const s = css(isContents(el) && el.children[0] ? el.children[0] : el);
  if (needsCut(s, list)) {
    return cut(screen, withoutCovered(list.flatMap((c) => { const b = box(c); return b ? [{ el: c, b }] : []; })));
  }
  const row = isFlex(s) && isRow(s);
  const gap = gapOf(s, row, list);
  const children = row ? rowBlocks(screen, el, s, list, gap) : list.flatMap((c) => nodeBlocks(screen, c));
  if (!children.length || (children.length === 1 && !row)) { return children; }
  return [{
    type: 'stack', direction: row ? 'row' : 'column', gap, padding: paddingOf(s), align: alignOf(s.alignItems),
    justify: s.justifyContent === 'space-between' ? 'between' : undefined, width: widthOf(el), children,
  }];
}

export function nodeBlocks(screen: Screen, el: Element): Block[] {
  if (screen.name(el)) { return screen.convert(el); }
  return screen.hasComponents(el) ? containerBlocks(screen, el) : leafBlocks(screen, el);
}

/** Блоки без обёрток-колонок верхнего уровня */
export function flatBlocks(list: Block[]): Block[] {
  return list.flatMap((b) => (b.type === 'stack' && b.direction === 'column' ? b.children : [b]));
}

/** Содержимое части окна или виджета */
export function partContent(screen: Screen, el: Element): Block[] {
  return kids(el).length ? flatBlocks(containerBlocks(screen, el)) : [];
}
