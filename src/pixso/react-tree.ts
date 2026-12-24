/*
 * Внутреннее дерево React 18: какие компоненты DAIS на экране, кто их создал и с какими свойствами.
 * Публичного доступа к этим данным у React нет, поэтому всё, что зависит от его устройства, собрано
 * здесь. Остальные модули получают имена, свойства и узлы страницы, а Fiber только передают обратно.
 *
 * Компонент узнаётся по самой функции из @daisforge/ui, а свой он или внутренний (Typography внутри
 * PageTitle), по тому, кто его создал: прототип или другой компонент DAIS.
 */

import { SERVICE } from './dais';

export type Props = Record<string, unknown>;
export type JsxElement = { type: unknown; props: Props };

/** Узел дерева React. Описаны только поля, которые здесь читаются */
export type Fiber = {
  tag: number;
  type: unknown;
  elementType: unknown;
  stateNode: unknown;
  /** У текста это строка */
  memoizedProps: unknown;
  return: Fiber | null;
  child: Fiber | null;
  sibling: Fiber | null;
  /** Есть только в режиме разработки */
  _debugOwner?: Fiber | null;
  _debugSource?: unknown;
};

const ELEMENT: unknown[] = [Symbol.for('react.element'), Symbol.for('react.transitional.element')];
export const FRAGMENT = Symbol.for('react.fragment');

export function isObject(v: unknown): v is Props { return !!v && typeof v === 'object'; }
export function isElement(v: unknown): v is JsxElement { return isObject(v) && ELEMENT.includes(v.$$typeof); }

/* Функциональный, классовый, forwardRef и memo */
function isComponentFiber(f: Fiber) { return [0, 1, 11, 14, 15].includes(f.tag); }
function hostOf(f: Fiber) { return f.tag === 5 && f.stateNode instanceof Element ? f.stateNode : null; }

function fiberOf(dom: Element): Fiber | null {
  for (const k in dom) {
    if (k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')) { return (dom as unknown as Record<string, Fiber>)[k]; }
  }
  return null;
}

/* Узлы внутри по порядку, как на экране: порталы проходим насквозь */
function* inside(fiber: Fiber): Generator<Fiber> {
  const stack = fiber.child ? [fiber.child] : [];
  for (let f = stack.pop(); f; f = stack.pop()) {
    yield f;
    if (f.sibling) { stack.push(f.sibling); }
    if (f.child) { stack.push(f.child); }
  }
}

/* У React два дерева, и ссылка с узла страницы может вести в прошлое состояние экрана.
   Поэтому узел ищем сверху, от текущего корня */
function currentFiberOf(dom: Element): Fiber | null {
  let top = fiberOf(dom);
  while (top?.return) { top = top.return; }
  const current = isObject(top?.stateNode) ? top.stateNode.current as Fiber | undefined : undefined;
  if (!current) { return null; }
  for (const f of inside(current)) { if (f.stateNode === dom) { return f; } }
  return null;
}

/** Первый узел страницы, который нарисовал компонент */
function firstHost(fiber: Fiber): Element | null {
  let guard = 0;
  for (const f of inside(fiber)) {
    if (guard++ >= 20000) { return null; }
    const host = hostOf(f);
    if (host) { return host; }
  }
  return null;
}

/** Свойства первого узла внутри компонента, который подходит под условие */
export function propsInside(fiber: Fiber, fits: (props: Props) => boolean): Props | null {
  for (const f of inside(fiber)) { if (isObject(f.memoizedProps) && fits(f.memoizedProps)) { return f.memoizedProps; } }
  return null;
}

/* Где внутри компонента нарисован элемент, который ему передали */
function findElement(owner: Fiber, element: JsxElement): Fiber | null {
  let byType: Fiber | null = null;
  const walk = (first: Fiber | null, depth: number): Fiber | null => {
    for (let f = first; f; f = f.sibling) {
      if (f.memoizedProps === element.props) { return f; }
      if (!byType && f.elementType === element.type) { byType = f; }
      const hit = depth < 400 ? walk(f.child, depth + 1) : null;
      if (hit) { return hit; }
    }
    return null;
  };
  return walk(owner.child, 0) ?? byType;
}

function hostNodes(f: Fiber): Element[] {
  if (f.tag === 5) { const host = hostOf(f); return host ? [host] : []; }
  const out: Element[] = [];
  for (let c = f.child; c; c = c.sibling) { out.push(...hostNodes(c)); }
  return out;
}

/** Узлы страницы, в которые превратился элемент из свойства компонента */
export function nodesOfElement(owner: Fiber, element: JsxElement): Element[] {
  const f = findElement(owner, element);
  return f ? hostNodes(f) : [];
}

/** Компонент DAIS на экране и его узел в дереве React */
export type Component = { name: string; fiber: Fiber; props: Props };

export type ReactTree = {
  /** Компоненты, которые нарисовал прототип, по узлам страницы */
  components: Map<Element, Component>;
  /** Свойства компонента и тех, кто выше него: провайдеры, группы */
  propsAbove(fiber: Fiber): Props[];
  /** Узел страницы первой части с подходящим именем, даже если её создал сам DAIS */
  partInside(fiber: Fiber, part: RegExp): Element | null;
  /** Узел страницы, в который компонент с таким именем внутри fiber поставил своё содержимое */
  contentInside(fiber: Fiber, name: string): Element | null;
  /** Узел создал сам DAIS, а не прототип */
  isLibraryNode(el: Element): boolean;
  /** Узел создал сам DAIS внутри компонента с таким именем */
  isPartOf(el: Element, owner: RegExp): boolean;
};

/* Кто создал элемент. В режиме разработки React хранит это в _debugOwner. В боевой
   сборке его нет: тогда создатель это ближайший компонент выше, в пропсах которого
   этого элемента нет (элемент не передан ему сверху, а нарисован им самим) */
function makeOwners(names: Map<unknown, string>) {
  const daisName = (f: Fiber) => names.get(f.elementType) || names.get(f.type) || null;
  const reach = new WeakMap<Fiber, Set<unknown>>();
  const reachable = (f: Fiber) => {
    const known = reach.get(f);
    if (known) { return known; }
    const set = new Set<unknown>();
    const seen = new Set<unknown>();
    const walk = (v: unknown, depth: number) => {
      if (!isObject(v) || depth > 8 || seen.has(v) || v.nodeType) { return; }
      seen.add(v);
      if (isElement(v)) { if (v.props) { set.add(v.props); walk(v.props, depth + 1); } return; }
      if (Array.isArray(v)) { v.slice(0, 300).forEach((x) => walk(x, depth + 1)); return; }
      if (Object.getPrototypeOf(v) !== Object.prototype) { return; }
      Object.keys(v).slice(0, 60).forEach((k) => walk(v[k], depth + 1));
    };
    walk(f.memoizedProps, 0);
    reach.set(f, set);
    return set;
  };
  const ownerOf = (f: Fiber) => {
    if ('_debugOwner' in f) { return f._debugOwner || null; }
    for (let x = f.return; x; x = x.return) {
      if (isComponentFiber(x) && !reachable(x).has(f.memoizedProps)) { return x; }
    }
    return null;
  };
  const made = new Map<Fiber, boolean>();
  /* Создан прототипом, а не внутри компонента DAIS */
  const byPrototype = (f: Fiber): boolean => {
    const known = made.get(f);
    if (known !== undefined) { return known; }
    /* Место в коде React запоминает только у JSX прототипа, DAIS приходит уже собранным.
       Так узнаётся и то, что прототип рисует в функции, которую вызывает сам DAIS (GridDND) */
    const o = f._debugSource ? null : ownerOf(f);
    const r = !o || (!daisName(o) && byPrototype(o));
    made.set(f, r);
    return r;
  };
  const ownerName = (f: Fiber) => { const o = ownerOf(f); return o ? daisName(o) : null; };
  return { daisName, byPrototype, ownerName };
}

export function readTree(root: Element, names: Map<unknown, string>): ReactTree {
  const rootFiber = currentFiberOf(root);
  if (!rootFiber) { throw new Error('Экран ещё не отрисован'); }
  const { daisName, byPrototype, ownerName } = makeOwners(names);

  /* На одном узле внутренний компонент важнее внешнего, он и нарисован */
  const components = new Map<Element, Component>();
  const parents = new Map<Fiber, Fiber | null>();
  const walk = (first: Fiber | null, depth: number, parent: Fiber | null) => {
    for (let f = first; f; f = f.sibling) {
      parents.set(f, parent);
      const name = daisName(f);
      if (name && !SERVICE.test(name) && isComponentFiber(f) && byPrototype(f)) {
        const host = firstHost(f);
        if (host) { components.set(host, { name, fiber: f, props: isObject(f.memoizedProps) ? f.memoizedProps : {} }); }
      }
      if (depth < 4000) { walk(f.child, depth + 1, f); }
    }
  };
  walk(rootFiber.child, 0, null);

  return {
    components,
    propsAbove(fiber) {
      const out: Props[] = [];
      for (let f: Fiber | null | undefined = fiber, i = 0; f && i < 30; f = parents.get(f), i++) {
        if (isObject(f.memoizedProps)) { out.push(f.memoizedProps); }
      }
      return out;
    },
    partInside(fiber, part) {
      for (const f of inside(fiber)) { if (part.test(daisName(f) ?? '')) { return firstHost(f); } }
      return null;
    },
    contentInside(fiber, name) {
      for (const f of inside(fiber)) {
        const content = daisName(f) === name && isObject(f.memoizedProps) ? f.memoizedProps.children : null;
        const drawn = isElement(content) ? findElement(f, content) : null;
        if (drawn) { return firstHost(drawn); }
      }
      return null;
    },
    isLibraryNode(el) { const f = fiberOf(el); return !!f && !byPrototype(f); },
    isPartOf(el, owner) { const f = fiberOf(el); return !!f && !f._debugSource && owner.test(ownerName(f) || ''); },
  };
}
