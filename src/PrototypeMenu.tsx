import { useEffect, useRef, useState } from 'react';
import { Button } from '@daisforge/ui';
import { IconSettings } from '@daisforge/ui/icons';
import { DownloadHtml } from './DownloadHtml';

const shortcut = /Mac/i.test(navigator.platform) ? '⌥ ⇧ P' : 'Alt + Shift + P';
const hiddenKey = 'dais-prototype-tools-hidden';

function initiallyHidden() {
  try { return sessionStorage.getItem(hiddenKey) === '1'; } catch { return false; }
}

export function PrototypeMenu({ slug, canDownload }: { slug: string; canDownload: boolean }) {
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(false);
  const [hidden, setHidden] = useState(initiallyHidden);
  useEffect(() => {
    try { sessionStorage.setItem(hiddenKey, hidden ? '1' : '0'); } catch { /* Работает и с отключённым хранилищем. */ }
  }, [hidden]);
  useEffect(() => {
    function toggle(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || !event.altKey || !event.shiftKey ||
        event.ctrlKey || event.metaKey || event.code !== 'KeyP') return;
      if (event.composedPath().some(node => node instanceof HTMLElement &&
        (node.isContentEditable || node.matches('input,textarea,select,[role="textbox"]')))) return;
      event.preventDefault();
      setOpen(false);
      setSeen(true);
      setHidden(previous => !previous);
    }
    window.addEventListener('keydown', toggle);
    return () => window.removeEventListener('keydown', toggle);
  }, []);
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !group.current?.contains(event.target)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href);
      setFeedback('Ссылка скопирована');
    } catch { setFeedback('Скопируйте ссылку из адресной строки'); }
  }
  if (hidden) return null;
  return <div ref={group} className="prototype-tools">
    <button type="button" ref={trigger} className={seen ? 'tools-trigger' : 'tools-trigger pulse'}
      aria-label="Действия прототипа" aria-keyshortcuts="Alt+Shift+P" aria-expanded={open} aria-controls="prototype-actions"
      onClick={() => { setOpen(!open); setSeen(true); setFeedback(''); }}>
      <IconSettings size="xs" />
    </button>
    <div hidden={!open} className="tools-panel" id="prototype-actions">
      <a href="#/">К списку прототипов</a>
      <Button size="s" view="clear" onClick={copy}>Скопировать ссылку</Button>
      {canDownload && <DownloadHtml slug={slug} />}
      <span role="status">{feedback}</span>
      <Button size="s" view="clear" onClick={() => { setOpen(false); setHidden(true); }}>Скрыть шестерёнку</Button>
      <small>Скрыть или вернуть кнопку — <kbd>{shortcut}</kbd></small>
    </div>
  </div>;
}
