// Копируем текущее представление в документ без скриптов. React продолжает владеть оригиналом.
export function copyScreen(doc: Document) {
  const base = doc.createElement('base');
  base.href = document.baseURI;
  doc.head.append(base);
  const resolved = new WeakMap<Element, Map<string, string>>();
  function preservePendingValues(rule: CSSRule) {
    if (rule instanceof CSSGroupingRule) {
      Array.from(rule.cssRules).forEach(preservePendingValues);
    } else if (rule instanceof CSSStyleRule) {
      // CSSOM сериализует отдельные стороны shorthand с var() пустыми,
      // если компонент переопределил одну сторону после общего объявления.
      const pending = Array.from(rule.style).filter(name => rule.style.getPropertyValue(name) === '');
      if (!pending.length) return;
      for (const element of document.querySelectorAll(rule.selectorText)) {
        const values = resolved.get(element) ?? new Map<string, string>();
        const computed = getComputedStyle(element);
        for (const name of pending) values.set(name, computed.getPropertyValue(name));
        resolved.set(element, values);
      }
    }
  }
  for (const sheet of document.styleSheets) {
    const node = sheet.ownerNode;
    if (node instanceof HTMLLinkElement) {
      doc.head.append(doc.importNode(node, true));
    } else if (node instanceof HTMLStyleElement) {
      const style = doc.createElement('style');
      style.media = node.media;
      if (node.textContent?.trim()) {
        style.textContent = node.textContent;
      } else {
        // styled-components в production добавляет правила через insertRule.
        const rules = Array.from(sheet.cssRules);
        rules.forEach(preservePendingValues);
        style.textContent = rules.map(rule => rule.cssText).join('\n');
      }
      doc.head.append(style);
    }
  }
  for (const original of [document.documentElement, document.body]) {
    const copy = original === document.body ? doc.body : doc.documentElement;
    for (const attr of original.attributes) copy.setAttribute(attr.name, attr.value);
  }
  const scroll: Array<() => void> = [];
  function clone(source: Node, parent: Node) {
    if (source instanceof Element && source.matches('script,style,noscript,template,iframe,object,embed,.prototype-tools,.review-dialog')) return;
    const target = doc.importNode(source, false);
    if (source instanceof Element) {
      const values = resolved.get(source);
      values?.forEach((value, name) => (target as HTMLElement).style.setProperty(name, value));
    }
    parent.appendChild(target);
    for (const child of source.childNodes) clone(child, target);
    if (source instanceof HTMLCanvasElement) {
      // При отключённых скриптах браузер показывает fallback-содержимое canvas.
      // Его снимок включает заголовки и ячейки, которые Glide рисует вне DOM.
      if (source.width && source.height) {
        const canvas = target as HTMLCanvasElement;
        try {
          canvas.style.backgroundImage = 'url(' + source.toDataURL() + ')';
          canvas.style.backgroundSize = '100% 100%';
        } catch {
          canvas.title = 'Браузер ограничил копирование изображения canvas';
        }
      }
    } else if (source instanceof HTMLInputElement) {
      const field = target as HTMLInputElement;
      if (source.type !== 'file') field.value = source.value;
      field.checked = source.checked;
      field.readOnly = true;
    } else if (source instanceof HTMLTextAreaElement) {
      (target as HTMLTextAreaElement).value = source.value;
      (target as HTMLTextAreaElement).readOnly = true;
    } else if (source instanceof HTMLOptionElement) {
      (target as HTMLOptionElement).selected = source.selected;
    }
    if (source instanceof Element && (source.scrollTop || source.scrollLeft)) {
      scroll.push(() => (target as Element).scrollTo(source.scrollLeft, source.scrollTop));
    }
  }
  for (const node of document.body.children) clone(node, doc.body);
  doc.defaultView?.scrollTo(window.scrollX, window.scrollY);
  scroll.forEach(restore => restore());
  // В копии можно выбирать ссылки и поля, сохраняя открытый снимок при клике.
  doc.addEventListener('click', event => {
    if ((event.target as Element).closest?.('a[href]')) event.preventDefault();
  }, true);
  doc.addEventListener('submit', event => event.preventDefault());
}
