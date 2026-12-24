/* Пропсы компонента DAIS в JSON: только то, что влияет на вид */

import { SKIP_PROP } from './dais';
import type { Library } from './library';
import { isElement, isObject, type Props } from './react-tree';
import type { BadgeValue, BlockItem, BlockProps } from './types';

const MAX_TEXT = 120;
const ITEM_STATE = ['status', 'content', 'description', 'view', 'disabled', 'active', 'selected', 'current'] as const;

export function short(v: unknown, max = MAX_TEXT) { return String(v).replace(/\s+/g, ' ').trim().slice(0, max); }
export function isIconName(n: unknown): n is string { return typeof n === 'string' && /^Icon[A-Z0-9]/.test(n) && !/^Icon(Button|TabItem|Tab)/.test(n); }
/** Имя иконки без Icon */
export function iconName(v: unknown) { return isIconName(v) ? v.replace(/^Icon/, '') : null; }

function listValue(list: unknown[]): BlockItem[] {
  return list.slice(0, 30).map((x) => {
    if (x === null || x === undefined) { return ''; }
    if (!isObject(x)) { return short(x); }
    const t = [x.title, x.label, x.text, x.name, x.value].find((v) => v !== undefined);
    const text = typeof t === 'string' || typeof t === 'number' ? short(t) : '';
    const item: Exclude<BlockItem, string> = { text };
    let hasState = false;
    ITEM_STATE.forEach((k) => {
      const s = x[k];
      if (typeof s === 'string' || typeof s === 'number' || typeof s === 'boolean') { hasState = true; item[k] = typeof s === 'string' ? short(s) : s; }
    });
    return hasState ? item : text;
  });
}

function badgeValue(v: Props): BadgeValue | undefined {
  const t = v.text !== undefined ? v.text : v.label;
  if (typeof t !== 'string' && typeof t !== 'number') { return undefined; }
  const out: BadgeValue = { text: short(t) };
  (['view', 'size'] as const).forEach((k) => { const s = v[k]; if (typeof s === 'string') { out[k] = s; } });
  (['pilled', 'transparent'] as const).forEach((k) => { if (v[k] === true) { out[k] = true; } });
  return out;
}

/** Включённые булевы, строки, числа, заполненные слоты (у иконки её имя), списки подписей */
export function serialize(lib: Library, props: Props): BlockProps {
  const nameOfType = (t: unknown) => lib.iconNames.get(t) || lib.names.get(t);
  const out: BlockProps = {};
  Object.keys(props).forEach((k) => {
    if (SKIP_PROP.test(k)) { return; }
    const v = props[k];
    if (v === undefined || v === null || typeof v === 'function') { return; }
    if (typeof v === 'boolean') { if (v) { out[k] = true; } return; }
    if (typeof v === 'number') { out[k] = v; return; }
    if (typeof v === 'string') { const s = short(v); if (s) { out[k] = s; } return; }
    if (isElement(v)) { const n = nameOfType(v.type); out[k] = isIconName(n) ? n : true; return; }
    if (Array.isArray(v)) {
      if (!v.length) { return; }
      if (v.some(isElement)) { out[k] = true; return; }
      if (!v.some(Array.isArray)) { out[k] = listValue(v); }
      return;
    }
    if (isObject(v) && Object.getPrototypeOf(v) === Object.prototype) {
      const b = badgeValue(v);
      if (b) { out[k] = b; }
    }
  });
  /* Иконка ребёнком: IconButton с IconSettingsOutline */
  if (isElement(props.children)) {
    const n = nameOfType(props.children.type);
    if (isIconName(n)) { out.children = n; }
  }
  return out;
}
