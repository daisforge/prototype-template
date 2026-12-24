/* Размеры, видимость и тексты узлов страницы */

import type { Width } from './types';

export type Box = { left: number; top: number; right: number; bottom: number; width: number; height: number };

export const round = (n: number) => Math.round(n);
export const px = (v: string) => parseFloat(v) || 0;
export const css = (el: Element) => window.getComputedStyle(el);
export const isContents = (el: Element) => css(el).display === 'contents';

/** Общие границы нескольких блоков */
export function around(boxes: Box[]): Box | null {
  if (!boxes.length) { return null; }
  const left = Math.min(...boxes.map((b) => b.left)), top = Math.min(...boxes.map((b) => b.top));
  const right = Math.max(...boxes.map((b) => b.right)), bottom = Math.max(...boxes.map((b) => b.bottom));
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

/** Границы узла. У display: contents своих нет, берём границы детей */
export function box(el: Element): Box | null {
  if (!isContents(el)) { return el.getBoundingClientRect(); }
  return around([...el.children].map(box).filter((b) => b !== null).filter((b) => b.width || b.height));
}

export function visibleEl(el: Element | null): el is Element {
  if (!el) { return false; }
  if (/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|LINK|META)$/.test(el.tagName)) { return false; }
  const s = css(el);
  if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) { return false; }
  const b = box(el);
  return !!b && b.width > 0 && (b.height > 0 || parseFloat(s.flexGrow) > 0);
}

export const kids = (el: Element) => [...el.children].filter(visibleEl);
export const anyText = (el: Element) => ((el as HTMLElement).innerText || el.textContent || '').replace(/\s+/g, ' ').trim();

function parentContentWidth(el: Element) {
  let p = el.parentElement;
  while (p && isContents(p)) { p = p.parentElement; }
  if (!p) { return 0; }
  const s = css(p);
  return p.getBoundingClientRect().width - px(s.paddingLeft) - px(s.paddingRight);
}

export function widthOf(el: Element): Width | undefined {
  const b = box(el), pw = parentContentWidth(el);
  if (!b) { return undefined; }
  if (pw && b.width >= pw - 2) { return 'fill'; }
  return round(b.width);
}
