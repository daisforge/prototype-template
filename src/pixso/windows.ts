/* Окна поверх страницы: ModalDF, ModalDFConfirmation и DrawerDF рисуются порталом вне экрана */

import { buttonBlock, componentBlock } from './component';
import { WINDOW_PART, WINDOWS } from './dais';
import { partContent } from './layout';
import { anyText, around, box, round, visibleEl, type Box } from './page';
import { short } from './props';
import { isObject } from './react-tree';
import type { Screen } from './screen';
import type { Block, BlockProps, ComponentBlock } from './types';

type Parts = { header?: Element; main?: Element; footer?: Element };

function windowParts(screen: Screen, el: Element): Parts {
  const found: Parts = {};
  const isPart = (x: Element) => WINDOW_PART.test(screen.name(x));
  const walk = (n: Element) => screen.nearest(n).forEach((c) => {
    const part = screen.name(c).match(WINDOW_PART)?.[2];
    if (part === 'Header') { found.header ??= c; }
    if (part === 'Footer') { found.footer ??= c; }
    if (part === 'Content') { found.main ??= c; }
    /* Main обычно обёртка над остальными частями, но бывает и самим содержимым */
    if (part === 'Main') { if (!found.main && !screen.nearest(c).some(isPart)) { found.main = c; } else { walk(c); } }
  });
  walk(el);
  return found;
}

/* Место окна на странице */
function placeOf(r: Box, placement?: 'center'): ComponentBlock['window'] {
  const side = Math.abs(window.innerWidth - r.right) < 40 ? 'right' : r.left < 40 ? 'left' : 'center';
  return { placement: placement ?? side, width: round(r.width), height: round(r.height), viewport: [window.innerWidth, window.innerHeight] };
}

/* Футер без раскладки: в Pixso у кнопок свои места */
function footerBlocks(list: Block[]): Block[] {
  return list.flatMap((x) => (x.type === 'spacer' ? [] : x.type === 'stack' ? footerBlocks(x.children) : [x]));
}

export function windowBlock(screen: Screen, el: Element, n: string, p: BlockProps): ComponentBlock {
  screen.report.components++;
  const props: BlockProps = {};
  Object.keys(p).forEach((k) => {
    if (p[k] === true && /^(header|main|footer|overlay)$/.test(k)) { return; }
    if (/^(opened|isOpen|checked|indeterminate|disabled|closeOnEsc|closeOnOverlayClick)$/.test(k)) { return; }
    props[k] = p[k];
  });
  const { header, main, footer } = windowParts(screen, el);
  const slots: Record<string, Block[]> = {};
  if (header) {
    const block = componentBlock(screen, header, n + '.Header', screen.props(header));
    delete block.text;
    slots.header = [block];
  }
  if (main) { slots.main = partContent(screen, main); }
  if (footer) { slots.footer = footerBlocks(partContent(screen, footer)); }
  const back = p.showBackButton === true || (!!header && screen.props(header).showBackButton === true);
  const place = around([header, main, footer].flatMap((x) => (x && box(x)) ?? []));
  return {
    type: 'component', name: n, props, back: back || undefined,
    slots: Object.keys(slots).length ? slots : undefined, window: place ? placeOf(place) : undefined,
  };
}

/* Подтверждение получает заголовок, текст и кнопки одним объектом content, а части ModalDF внутри рисует
   сам DAIS. Места под них в плагине есть у ModalDF, поэтому окно уходит им, а настоящее имя и вид остаются рядом */
function confirmationBlock(screen: Screen, el: Element, card: Element): ComponentBlock {
  const { fiber } = screen.component(el)!;
  const part = (kind: string) => screen.tree.partInside(fiber, new RegExp('^ModalDF(Confirmation)?\\.?' + kind + '$'));
  const { content: raw } = screen.rawProps(el);
  const content = isObject(raw) ? raw : {};
  const title = part('Header')?.querySelector('h1, h2, h3, [role="heading"]'), body = part('Content'), footer = part('Footer');
  const { view } = screen.props(el);
  screen.report.components++;

  const slots: Record<string, Block[]> = {
    header: [{ type: 'component', name: 'ModalDF.Header', props: {}, texts: { title: short(title ? anyText(title) : content.header || '') } }],
  };
  if (body) {
    const text = anyText(body);
    slots.main = screen.hasComponents(body) ? partContent(screen, body) : text ? [{ type: 'component', name: 'BodyM', props: {}, text: short(text) }] : [];
  }
  const buttons = ([['secondaryButton', 'secondary'], ['mainButton', 'accent']] as const).flatMap(([k, look]) => {
    const props = content[k];
    return isObject(props) ? [buttonBlock(screen, props, look)] : [];
  });
  if (content.footer && footer) { slots.footer = partContent(screen, footer); } else if (buttons.length) { slots.footer = buttons; }
  return { type: 'component', name: 'ModalDF', from: 'ModalDFConfirmation', view: view || undefined, props: {}, slots, window: placeOf(box(card)!, 'center') };
}

/** Открытые окна. Окно узнаётся по компоненту или по его частям, когда само окно прототип не рисовал */
export function overlays(screen: Screen): ComponentBlock[] {
  const { components } = screen.tree;
  const out: ComponentBlock[] = [], seen: Element[] = [];
  const hasOtherPart = (host: Element, el: Element) => [...components].some(([x, c]) => x !== el && host.contains(x) && WINDOW_PART.test(c.name));
  components.forEach(({ name, fiber, props }, el) => {
    if (screen.root.contains(el) || !document.body.contains(el)) { return; }
    const owner = name.match(WINDOW_PART)?.[1];
    if (!owner && !WINDOWS.test(name)) { return; }
    if (seen.some((s) => s.contains(el))) { return; }
    if (name === 'ModalDFConfirmation') {
      /* Белая карточка окна: то, что ModalDF кладёт в Modal */
      const card = screen.tree.contentInside(fiber, 'Modal');
      if (!card && props.opened) { screen.report.errors.push('Окно ModalDFConfirmation открыто, но его разметка не узнана'); }
      if (visibleEl(card)) { seen.push(el); out.push(confirmationBlock(screen, el, card)); }
      return;
    }
    if (!owner) {
      if (!visibleEl(el) && !screen.hasComponents(el)) { return; }
      seen.push(el);
      out.push(windowBlock(screen, el, name, screen.props(el)));
      return;
    }
    /* Часть без своего окна: окно это общий предок частей */
    let host = el.parentElement;
    while (host?.parentElement && host.parentElement !== document.body && !hasOtherPart(host, el)) { host = host.parentElement; }
    if (!host || seen.some((s) => s.contains(host)) || !visibleEl(el)) { return; }
    seen.push(host);
    out.push(windowBlock(screen, host, owner, {}));
  });
  return out;
}
