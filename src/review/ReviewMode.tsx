import { useEffect, useRef, useState } from 'react';
import { copyScreen } from './snapshot';
import { renderPhonePreview } from './phonePreview';
import { canvasNotes } from './canvasNotes';
import { mountPravki } from './vendor/pravki';
import './review.css';

const storage = new Map<string, string>();

type Props = { slug: string; title: string; onClose: () => void };

export function ReviewMode({ slug, title, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cleanup = useRef<() => void>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
    return () => cleanup.current?.();
  }, []);

  function open(frame: HTMLIFrameElement) {
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc || !win) { setFailed(true); return; }
    try {
      copyScreen(doc);
      doc.title = title;
      const canvas = canvasNotes(doc);
      const closeEditor = mountPravki(win, { slug, title, storage, canvas, onClose,
        renderPhone: (target, signal) => renderPhonePreview(target, slug, signal) });
      cleanup.current = () => { canvas.dispose(); closeEditor(); };
    } catch (error) {
      console.error('Ошибка открытия режима правок', error);
      setFailed(true);
    }
  }

  return <dialog ref={dialog} className="review-dialog" aria-label="Режим правок" onCancel={onClose}>
    {failed ? <div role="alert">Не удалось открыть режим правок. <button onClick={onClose}>Вернуться к макету</button></div>
      : <iframe title="Макет для правок" sandbox="allow-same-origin allow-downloads"
          srcDoc="<!doctype html><html lang='ru'><head></head><body></body></html>"
          onLoad={event => open(event.currentTarget)} />}
  </dialog>;
}
