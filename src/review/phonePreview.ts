import { capturePhoneState, type PhoneFrame } from './phoneState';
import { canvasNotes } from './canvasNotes';
import { copyScreen } from './snapshot';

// Render the trusted prototype with its current demo state in a hidden frame of the given size.
export async function withHiddenScreen<T>(slug: string, size: { width: number; height: number }, signal: AbortSignal, use: (frame: PhoneFrame) => T | Promise<T>) {
  const renderer: PhoneFrame = document.createElement('iframe');
  renderer.prototypeState = capturePhoneState();
  renderer.setAttribute('aria-hidden', 'true');
  renderer.inert = true;
  renderer.tabIndex = -1;
  renderer.style.cssText = 'position:fixed;inset:0 auto auto 0;border:0;opacity:0;pointer-events:none';
  renderer.style.width = size.width + 'px';
  renderer.style.height = size.height + 'px';
  const url = new URL(location.href);
  url.searchParams.set('standalone', '1');
  url.hash = '/' + slug;
  renderer.src = url.href;
  document.body.append(renderer);
  try {
    await new Promise<void>((resolve, reject) => {
      let tick = 0;
      let layoutObserver: MutationObserver | undefined;
      let firstPaint = 0;
      let lastChange = 0;
      const timeout = window.setTimeout(() => finish(new Error('Макет не загрузился')), 30_000);
      const abort = () => finish(new DOMException('Предпросмотр закрыт', 'AbortError'));
      function finish(error?: Error) {
        layoutObserver?.disconnect();
        clearTimeout(timeout);
        cancelAnimationFrame(tick);
        signal.removeEventListener('abort', abort);
        if (error) reject(error); else resolve();
      }
      function check() {
        const doc = renderer.contentDocument;
        if (doc?.querySelector('[data-preview-error],vite-error-overlay')) return finish(new Error('Ошибка макета'));
        const screen = doc?.querySelector<HTMLElement>('[data-prototype]');
        const ready = doc?.readyState === 'complete' && doc.fonts.status === 'loaded' &&
          screen?.dataset.prototype === slug && screen.childElementCount > 0;
        const now = performance.now();
        if (ready && !layoutObserver) {
          firstPaint = lastChange = now;
          layoutObserver = new MutationObserver(() => { lastChange = performance.now(); });
          layoutObserver.observe(screen, { subtree: true, childList: true, attributes: true, characterData: true });
        }
        // Charts, canvas and GridDND can finish several observer/paint cycles after React commits.
        // Keep a continuously animated prototype from delaying the preview indefinitely.
        if (ready && (now - lastChange >= 160 || now - firstPaint >= 1600)) finish();
        else tick = requestAnimationFrame(check);
      }
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) abort(); else check();
    });
    return await use(renderer);
  } finally {
    renderer.remove();
  }
}

// Only a script-free copy of the hidden screen enters the editor.
export function renderPhonePreview(target: HTMLIFrameElement, slug: string, signal: AbortSignal) {
  return withHiddenScreen(slug, { width: target.clientWidth, height: target.clientHeight }, signal, renderer => {
    if (signal.aborted || !target.contentDocument || !renderer.contentDocument) return;
    target.contentDocument.body.replaceChildren();
    copyScreen(target.contentDocument, renderer.contentDocument);
    const notes = canvasNotes(target.contentDocument);
    signal.addEventListener('abort', notes.dispose, { once: true });
    return notes;
  });
}
