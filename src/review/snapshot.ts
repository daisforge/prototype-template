// Копируем текущее представление в документ без скриптов. React продолжает владеть оригиналом.
export function copyScreen(doc: Document, sourceDoc = document) {
  const origin = sourceDoc.defaultView as Window & typeof globalThis;
  const base = doc.createElement('base');
  base.href = sourceDoc.baseURI;
  doc.head.append(base);
  const resolved = new WeakMap<Element, Map<string, string>>();
  function preservePendingValues(rule: CSSRule) {
    if (rule instanceof origin.CSSGroupingRule) {
      Array.from(rule.cssRules).forEach(preservePendingValues);
    } else if (rule instanceof origin.CSSStyleRule) {
      // CSSOM сериализует отдельные стороны shorthand с var() пустыми,
      // если компонент переопределил одну сторону после общего объявления.
      const pending = Array.from(rule.style).filter(name => rule.style.getPropertyValue(name) === '');
      if (!pending.length) return;
      for (const element of sourceDoc.querySelectorAll(rule.selectorText)) {
        const values = resolved.get(element) ?? new Map<string, string>();
        const computed = origin.getComputedStyle(element);
        for (const name of pending) values.set(name, computed.getPropertyValue(name));
        resolved.set(element, values);
      }
    }
  }
  for (const sheet of sourceDoc.styleSheets) {
    const node = sheet.ownerNode;
    if (node instanceof origin.HTMLLinkElement) {
      doc.head.append(doc.importNode(node, true));
    } else if (node instanceof origin.HTMLStyleElement) {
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
  for (const original of [sourceDoc.documentElement, sourceDoc.body]) {
    const copy = original === sourceDoc.body ? doc.body : doc.documentElement;
    for (const attr of original.attributes) copy.setAttribute(attr.name, attr.value);
  }
  const scroll: Array<() => void> = [];
  function clone(source: Node, parent: Node) {
    if (source instanceof origin.Element && source.matches('script,style,noscript,template,iframe,object,embed,.prototype-tools,.review-dialog')) return;
    const target = doc.importNode(source, false);
    if (source instanceof origin.Element) {
      const values = resolved.get(source);
      values?.forEach((value, name) => (target as HTMLElement).style.setProperty(name, value));
    }
    parent.appendChild(target);
    if (source instanceof origin.HTMLCanvasElement && source.width && source.height) {
      const canvas = target as HTMLCanvasElement;
      try {
        canvas.style.backgroundImage = 'url(' + source.toDataURL() + ')';
        canvas.style.backgroundSize = '100% 100%';
        // Во фрейме без скриптов браузер рисует дочернюю HTML-таблицу поверх снимка.
        // Когда пиксели перенесены, оставляем только изображение.
        return;
      } catch {
        canvas.title = 'Браузер ограничил копирование изображения canvas';
      }
    }
    for (const child of source.childNodes) clone(child, target);
    if (source instanceof origin.HTMLInputElement) {
      const field = target as HTMLInputElement;
      if (source.type !== 'file') field.value = source.value;
      field.checked = source.checked;
      field.readOnly = true;
    } else if (source instanceof origin.HTMLTextAreaElement) {
      (target as HTMLTextAreaElement).value = source.value;
      (target as HTMLTextAreaElement).readOnly = true;
    } else if (source instanceof origin.HTMLOptionElement) {
      (target as HTMLOptionElement).selected = source.selected;
    }
    if (source instanceof origin.Element && (source.scrollTop || source.scrollLeft)) {
      scroll.push(() => (target as Element).scrollTo(source.scrollLeft, source.scrollTop));
    }
  }
  for (const node of sourceDoc.body.children) clone(node, doc.body);
  doc.defaultView?.scrollTo(origin.scrollX, origin.scrollY);
  scroll.forEach(restore => restore());
  // В копии можно выбирать ссылки и поля, сохраняя открытый снимок при клике.
  doc.addEventListener('click', event => {
    if ((event.target as Element).closest?.('a[href]')) event.preventDefault();
  }, true);
  doc.addEventListener('submit', event => event.preventDefault());
}
