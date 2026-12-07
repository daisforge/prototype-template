export type CanvasPoint = { index: number; x: number; y: number };

// Внутри canvas нет DOM-ячеек. Для списка pravki создаём адресуемый элемент в точке замечания.
export function canvasNotes(doc: Document) {
  const pins = new Map<string, { anchor: HTMLElement; canvas: HTMLCanvasElement; point: CanvasPoint }>();
  const position = () => {
    for (const { anchor, canvas, point } of pins.values()) {
      const rect = canvas.getBoundingClientRect();
      anchor.style.left = rect.left + point.x + 'px';
      anchor.style.top = rect.top + point.y + 'px';
    }
  };
  doc.addEventListener('scroll', position, true);
  doc.defaultView?.addEventListener('resize', position);

  function restore(point: CanvasPoint) {
    const key = [point.index, point.x, point.y].join('-');
    const existing = pins.get(key);
    if (existing) return existing.anchor;
    const canvas = doc.querySelectorAll('canvas')[point.index];
    if (!canvas) return;
    const anchor = doc.createElement('span');
    anchor.className = 'review-point';
    anchor.id = 'review-point-' + key;
    anchor.title = (canvas.closest('[aria-label]')?.getAttribute('aria-label') || 'Canvas') + ' · X ' + point.x + ', Y ' + point.y + ' px';
    anchor.dataset.canvasPoint = JSON.stringify(point);
    doc.body.append(anchor);
    pins.set(key, { anchor, canvas, point });
    position();
    return anchor;
  }

  return {
    restore,
    at(event: MouseEvent) {
      const hit = doc.elementsFromPoint(event.clientX, event.clientY).find(el => el.localName === 'canvas');
      if (!hit) return;
      const rect = hit.getBoundingClientRect();
      return restore({
        index: Array.from(doc.querySelectorAll('canvas')).indexOf(hit as HTMLCanvasElement),
        x: Math.round(event.clientX - rect.left), y: Math.round(event.clientY - rect.top),
      });
    },
    dispose() {
      doc.removeEventListener('scroll', position, true);
      doc.defaultView?.removeEventListener('resize', position);
    },
  };
}
