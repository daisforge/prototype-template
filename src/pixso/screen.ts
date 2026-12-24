/* Открытый экран: где на странице какой компонент DAIS, с какими пропсами и подписями */

import type { Library } from './library';
import { anyText, isContents, visibleEl } from './page';
import { serialize } from './props';
import { readTree, type Component, type Props, type ReactTree } from './react-tree';
import type { Block, BlockProps, PixsoReport } from './types';

export type Screen = {
  root: HTMLElement;
  lib: Library;
  tree: ReactTree;
  report: PixsoReport;
  /** Уже перенесённые компоненты */
  done: Set<Element>;
  /** Имя компонента DAIS, который нарисовал этот узел, или пустая строка */
  name(el: Element): string;
  component(el: Element): Component | undefined;
  /** Пропсы для JSON */
  props(el: Element): BlockProps;
  /** Пропсы как в коде прототипа */
  rawProps(el: Element): Props;
  /** Внутри узла есть компонент DAIS */
  hasComponents(el: Element): boolean;
  /** Ближайшие компоненты внутри узла, без вложенных в них */
  nearest(el: Element): Element[];
  /** Текст узла без текстов вложенных компонентов */
  ownText(el: Element, withLinks?: boolean): string;
  /** Блоки компонента: сам компонент и то, чему в нём не нашлось места */
  convert(el: Element): Block[];
};

export function readScreen(root: HTMLElement, lib: Library, convert: (screen: Screen, el: Element) => Block[]): Screen {
  const tree = readTree(root, lib.names);
  const { components } = tree;
  /* Узлы, внутри которых есть компонент DAIS */
  const holders = new Set<Element>();
  components.forEach((_, el) => { for (let p = el.parentElement; p && !holders.has(p); p = p.parentElement) { holders.add(p); } });

  const cache = new Map<Element, BlockProps>();
  const name = (el: Element) => components.get(el)?.name ?? '';
  const rawProps = (el: Element) => components.get(el)?.props ?? {};

  const screen: Screen = {
    root, lib, tree, name, rawProps,
    report: { components: 0, tables: 0, placeholders: 0, windows: 0, unlabeled: [], lost: [], errors: [] },
    done: new Set(),
    component: (el) => components.get(el),
    props(el) {
      const known = cache.get(el);
      if (known) { return known; }
      const props = serialize(lib, rawProps(el));
      cache.set(el, props);
      return props;
    },
    hasComponents: (el) => holders.has(el),
    nearest(el) {
      const out: Element[] = [];
      const walk = (n: Element) => {
        for (const c of n.children) {
          if (!visibleEl(c) && !isContents(c)) { continue; }
          if (name(c)) { out.push(c); } else if (holders.has(c)) { walk(c); }
        }
      };
      walk(el);
      return out;
    },
    ownText(el, withLinks = false) {
      const parts: string[] = [];
      const walk = (n: Element) => n.childNodes.forEach((c) => {
        if (c instanceof Text) { const t = c.data.replace(/\s+/g, ' ').trim(); if (t) { parts.push(t); } return; }
        if (!(c instanceof Element) || (name(c) && !(withLinks && name(c) === 'Link')) || !visibleEl(c) || c.getAttribute('aria-hidden') === 'true') { return; }
        walk(c);
      });
      walk(el);
      return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 200);
    },
    convert: (el) => convert(screen, el),
  };
  return screen;
}

/** Число из подписи: у счётчика «12 шт.» это 12 */
export const numberIn = (text: string) => Number(text.replace(/\D/g, '')) || 0;
export const numberOn = (el: Element) => numberIn(anyText(el));
