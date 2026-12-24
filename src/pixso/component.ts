/* Один компонент DAIS: свойства, подписи, иконки, значение поля и выбранный пункт */

import { INPUTS, ITEM_PART, TEXT_FROM_DOM, TEXT_KEYS, TOGGLES, TYPOGRAPHY } from './dais';
import { anyText, widthOf } from './page';
import { isPasswordField } from './passwords';
import { iconName, serialize, short } from './props';
import { isObject, propsInside, type Props } from './react-tree';
import { numberIn, numberOn, type Screen } from './screen';
import type { BlockItem, BlockProps, ComponentBlock } from './types';

type Option = { value?: unknown; label?: unknown; items?: Option[] };

/* Подписи выбранных пунктов у поля с несколькими значениями. null: поле с одним значением */
function chosenLabels(screen: Screen, el: Element, p: BlockProps): string[] | null {
  if (p.multiselect !== true && p.multiple !== true) { return null; }
  const { name, fiber, props: raw } = screen.component(el)!;
  const items = new Map<unknown, Option>();
  const walk = (list: unknown) => { if (Array.isArray(list)) { list.filter(isObject).forEach((x: Option) => { items.set(x.value, x); walk(x.items); }); } };
  walk(raw.items);
  const chosen = () => {
    if (Array.isArray(raw.value)) { return raw.value; }
    /* Без value выбор хранит само поле: его знают части внутри (Select) или контекст списка (Combobox) */
    const inner = propsInside(fiber, (x) => Array.isArray(x.value));
    if (inner) { return inner.value as unknown[]; }
    const list = propsInside(fiber, (x) => isObject(x.value) && x.value.checked instanceof Map);
    if (!list) { return null; }
    const { checked } = list.value as { checked: Map<unknown, unknown> };
    return [...items].filter(([v, item]) => checked.get(v) === true && !item.items?.length).map(([v]) => v);
  };
  const value = chosen();
  if (!value) { screen.report.errors.push('Поле ' + name + ': не удалось прочитать выбранные значения'); return []; }
  const { renderValue } = raw;
  return value.map((v) => {
    const item = items.get(v);
    return short(item && typeof renderValue === 'function' ? renderValue(item) : item?.label || v);
  });
}

export function componentBlock(screen: Screen, el: Element, n: string, p: BlockProps): ComponentBlock {
  const b: ComponentBlock = { type: 'component', name: n, props: {} };
  const texts: Record<string, string> = {}, icons: Record<string, string> = {};
  Object.keys(p).forEach((k) => {
    const v = p[k], icon = iconName(v);
    if (k === 'text') { b.text = String(v); return; }
    if (TEXT_KEYS.has(k)) { if (typeof v === 'string') { texts[k === 'subTitle' ? 'subtitle' : k] = v; } else if (v === true) { b.props[k] = true; } return; }
    if (k === 'badge' && typeof v === 'object' && !Array.isArray(v)) { b.badge = v; return; }
    if (k === 'children') { if (icon) { icons.icon = icon; } return; }
    if (k === 'contentLeft' || k === 'contentRight') {
      if (icon) { icons[k === 'contentLeft' ? 'left' : 'right'] = icon; } else { b.props[k] = v; }
      return;
    }
    if (icon) { icons[k] = icon; return; }
    if (Array.isArray(v)) { b[k === 'breadcrumbs' ? 'breadcrumbs' : 'items'] = v; return; }
    b.props[k] = v;
  });
  if (INPUTS.test(n)) {
    const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
    if (input) {
      const placeholder = input.getAttribute('placeholder');
      if (!texts.placeholder && placeholder) { texts.placeholder = placeholder; }
      /* Пароль в файл не попадает, длина тоже */
      if (input.value) { b.props.value = isPasswordField(input) ? '••••••••' : input.value.slice(0, 200); }
    } else {
      /* Поле кнопкой (target="button-like"): выбранное написано на самой кнопке */
      const t = screen.ownText(el);
      if (t && t !== texts.label && t !== texts.placeholder) { b.props.value = t; }
    }
    /* items это весь список, поэтому выбранное отдельно. В value то, что написано в поле:
       подписи через запятую или «Выбрано 2» */
    const chosen = chosenLabels(screen, el, p);
    if (chosen) {
      b.selected = chosen;
      const inField = propsInside(screen.component(el)!.fiber, (x) => Array.isArray(x._chips));
      const shown = inField ? (inField._chips as { label: unknown }[]).map((x) => x.label).join(', ') : '';
      if (shown) { b.props.value = shown.slice(0, 200); }
    }
    b.width = widthOf(el);
  } else if (!b.text && !texts.label && !texts.title && (TEXT_FROM_DOM.test(n) || !el.querySelector('button, input, textarea, select, a, [role="button"]'))) {
    const t = screen.ownText(el, TYPOGRAPHY.test(n));
    if (t) { if (n === 'Counter' && b.props.count === undefined) { b.props.count = numberIn(t); } else { b.text = t; } }
  }
  if (TOGGLES.test(n)) {
    const input = el.querySelector('input');
    if (input) { delete b.props.defaultChecked; delete b.props.checked; if (input.checked) { b.props.checked = true; } }
  }
  if (p.stretch === true || p.stretching === 'filled') { b.width = 'fill'; }
  if (Object.keys(texts).length) { b.texts = texts; }
  if (Object.keys(icons).length) { b.icons = icons; }
  if (b.width === undefined) { delete b.width; }
  return b;
}

/** Кнопка из пропсов: её рисует сам DAIS, поэтому среди компонентов прототипа её нет */
export function buttonBlock(screen: Screen, props: Props, view?: string, name = 'Button'): ComponentBlock {
  const text = short(props.text || (typeof props.children === 'string' ? props.children : ''));
  return { type: 'component', name, props: { size: 's', ...(view ? { view } : {}), ...serialize(screen.lib, props), text: undefined }, text };
}

/* Выбранный пункт: у самого пункта (isActive, checked …), у провайдера выше (SegmentProvider selected) или в разметке */
function itemActive(screen: Screen, groupEl: Element, itemEl: Element) {
  const item = screen.rawProps(itemEl);
  if (['isActive', 'active', 'selected', 'checked', 'isSelected'].some((k) => item[k] === true)) { return true; }
  const group = screen.component(groupEl);
  if (item.value !== undefined && group) {
    for (const above of screen.tree.propsAbove(group.fiber)) {
      const chosen = above.selected !== undefined ? above.selected : above.selectedValue;
      if (chosen === undefined) { continue; }
      if (Array.isArray(chosen)) { return chosen.includes(item.value); }
      if (chosen instanceof Set) { return chosen.has(item.value); }
      return chosen === item.value;
    }
  }
  return ['aria-selected', 'aria-pressed', 'aria-checked'].some((x) => itemEl.getAttribute(x) === 'true') || itemEl.getAttribute('data-state') === 'active';
}

/** Сегменты, вкладки, список: пункты в items */
export function itemsBlock(screen: Screen, el: Element, n: string, p: BlockProps): ComponentBlock {
  const b = componentBlock(screen, el, n, p);
  delete b.text;
  delete b.items;
  b.items = screen.nearest(el).filter((x) => ITEM_PART.test(screen.name(x))).map((part) => {
    const own = screen.props(part);
    const text = [own.label, own.text].find((x) => typeof x === 'string') ?? (screen.ownText(part) || short(anyText(part)));
    const item: Exclude<BlockItem, string> = { text };
    if (itemActive(screen, el, part)) { item.active = true; }
    if (typeof own.view === 'string') { item.view = own.view; }
    const counter = screen.nearest(part).find((x) => screen.name(x) === 'Counter');
    if (counter) {
      const { view, count } = screen.props(counter);
      item.counter = { view: view || 'default', count: count !== undefined ? count : numberOn(counter) };
    } else if (['string', 'number'].includes(typeof own.contentRight) && !iconName(own.contentRight)) { item.textRight = String(own.contentRight); }
    const icon = iconName(own.contentLeft);
    if (icon) { item.icon = icon; }
    return item;
  });
  return b;
}
