/* Слоты компонентов: разметка, которую прототип передал в свойстве, блоками с экрана */

import { ATOM_CONTENT_SLOTS, ATOM_SLOTS } from './dais';
import { nodeBlocks } from './layout';
import { isContents, visibleEl } from './page';
import { FRAGMENT, isElement, nodesOfElement, type JsxElement } from './react-tree';
import type { Screen } from './screen';
import type { Block, BlockProps } from './types';

function elementsIn(v: unknown): JsxElement[] {
  if (Array.isArray(v)) { return v.flatMap(elementsIn); }
  if (!isElement(v)) { return []; }
  return v.type === FRAGMENT ? elementsIn(v.props.children) : [v];
}

/** Содержимое слотов. atom: места слева и справа у кнопок, полей и чипов, иначе слоты шаблонных компонентов */
export function slotsOf(screen: Screen, el: Element, p: BlockProps, atom: boolean): Record<string, Block[]> | null {
  const component = screen.component(el);
  if (!component) { return null; }
  const slots: Record<string, Block[]> = {};
  Object.keys(p).filter((k) => p[k] === true && (atom ? ATOM_CONTENT_SLOTS.has(k) : !ATOM_SLOTS.has(k))).forEach((k) => {
    const nodes = new Set(elementsIn(component.props[k]).flatMap((x) => nodesOfElement(component.fiber, x)));
    const blocks = [...nodes].filter((x) => visibleEl(x) || isContents(x)).flatMap((x) => nodeBlocks(screen, x));
    if (blocks.length) { slots[k] = blocks; }
  });
  return Object.keys(slots).length ? slots : null;
}

/** Собственный текст компонента без подписей из его слотов */
export function ownTextWithout(screen: Screen, el: Element, slots: Record<string, Block[]>) {
  let t = screen.ownText(el);
  Object.values(slots).flat().forEach((b) => {
    if (b.type !== 'component') { return; }
    const s = b.text || b.texts?.label || b.texts?.title;
    if (s && t.includes(s)) { t = t.replace(s, '').replace(/\s+/g, ' ').trim(); }
  });
  return t;
}
