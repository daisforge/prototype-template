/*
 * Содержимое ячеек TableCanvas. На холсте разметки нет, поэтому ячейка получается вызовом renderCell:
 * он возвращает элементы, из которых берутся тексты и компоненты холста.
 */

import { SKIP_PROP } from './dais';
import type { Library } from './library';
import { short } from './props';
import { FRAGMENT, isElement, isObject, type Props } from './react-tree';

/* Подписи таблиц и тексты ячеек длиннее обычных: обрезка видна в макете */
export const MAX_CELL = 400;

/** Компонент холста в ячейке: Badge, Link, Icon … со свойствами */
export type CanvasPart = { c: string; icon?: string; [prop: string]: unknown };
export type Cell = { text: string[]; parts: CanvasPart[]; align: 'left' | 'center' | 'right' | null; error: unknown };

const isText = (v: unknown): v is string | number => typeof v === 'string' || typeof v === 'number';
const ALIGN: Record<string, Cell['align']> = { 'flex-end': 'right', end: 'right', right: 'right', center: 'center', 'flex-start': 'left', start: 'left' };

function canvasPart(lib: Library, c: string, p: Props): CanvasPart {
  const part: CanvasPart = { c };
  Object.keys(p).forEach((k) => {
    const v = p[k];
    if (k === 'children' || k === 'style' || k === 'id') { return; }
    if (isText(v) || v === true) { part[k] = typeof v === 'string' ? short(v) : v; return; }
    const icon = k === 'icon' && isElement(v) ? lib.iconNames.get(v.type) : undefined;
    if (icon) { part.icon = icon; } else if (k === 'padding' && isObject(v)) { part.padding = v; }
  });
  return part;
}

/* Свой компонент прототипа, который можно вызвать как функцию. У memo функция внутри */
function ownFunction(type: unknown) {
  const own = isObject(type) ? type.type : type;
  return typeof own === 'function' && !own.prototype?.isReactComponent ? own : null;
}
const textProps = (p: Props) => (p.children !== undefined ? p.children : [p.text, p.value, p.label].find(isText));

function read(lib: Library, node: unknown, cell: Cell, depth: number) {
  if (depth > 8) { return; }
  if (isText(node)) { const s = short(node, MAX_CELL); if (s) { cell.text.push(s); } return; }
  if (Array.isArray(node)) { node.forEach((x) => read(lib, x, cell, depth + 1)); return; }
  if (!isElement(node)) { return; }
  const p = node.props;
  const name = lib.names.get(node.type);
  const c = name?.startsWith('Canvas.') ? name.slice(7) : null;
  if (c === 'Container' || node.type === FRAGMENT) {
    if (c && !cell.align) { cell.align = ALIGN[String(p.justifyContent)] ?? null; }
    read(lib, p.children, cell, depth + 1);
    return;
  }
  if (c === 'Text') { read(lib, p.text !== undefined ? p.text : p.children, cell, depth + 1); return; }
  if (c) {
    const part = canvasPart(lib, c, p);
    /* Стрелка раскрытия дерева это не содержимое ячейки */
    if (!(c === 'Icon' && /Disclosure|Chevron|Arrow/.test(part.icon || ''))) { cell.parts.push(part); }
    if (isText(p.text)) { cell.text.push(short(p.text)); }
    return;
  }
  /* Свой компонент прототипа внутри ячейки: спрашиваем у него самого. С хуками так нельзя,
     тогда берём тексты из пропсов */
  const own = ownFunction(node.type);
  let failed: unknown = null;
  if (own) {
    const found = () => cell.text.length + cell.parts.length;
    const before = found();
    try { read(lib, own(p), cell, depth + 1); } catch (error) { failed = error; /* внутри хуки */ }
    if (found() > before) { return; }
    read(lib, textProps(p), cell, depth + 1);
    if (failed && found() === before) { cell.error = failed; }
    return;
  }
  read(lib, textProps(p), cell, depth + 1);
}

/** Что нарисует функция ячейки или шапки */
export function drawCell(lib: Library, draw: unknown, ...args: unknown[]): Cell {
  const cell: Cell = { text: [], parts: [], align: null, error: null };
  if (typeof draw === 'function') { try { read(lib, draw(...args), cell, 0); } catch (error) { cell.error = error; } }
  return cell;
}

/** Текст элемента без отрисовки: строки в пропсах и детях (подпись таблицы <TableTitle title description />) */
export function elementText(element: unknown) {
  const out = new Set<string>();
  const walk = (v: unknown, depth: number) => {
    if (depth > 6) { return; }
    if (isText(v)) { const s = short(v, MAX_CELL); if (s) { out.add(s); } return; }
    if (Array.isArray(v)) { v.forEach((x) => walk(x, depth + 1)); return; }
    if (!isElement(v)) { return; }
    const p = v.props;
    Object.keys(p).forEach((k) => { if (!SKIP_PROP.test(k) && (typeof p[k] === 'string' || isElement(p[k]))) { walk(p[k], depth + 1); } });
    walk(p.children, depth + 1);
  };
  walk(element, 0);
  return [...out].join(' · ');
}

/** Число так, как его показывает таблица: contentFormat с разделителями */
export function formatted(v: unknown, format: unknown) {
  if (typeof v !== 'number' || !isObject(format) || format.type !== 'number') { return String(v); }
  const digits = format.maximumFractionDigits as number | undefined;
  const [whole, rest] = String(digits === undefined ? v : Number(v.toFixed(digits))).split('.');
  return whole.replace(/\B(?=(\d{3})+$)/g, String(format.thousandSeparator || '')) + (rest ? (format.decimalSeparator || '.') + rest : '');
}
