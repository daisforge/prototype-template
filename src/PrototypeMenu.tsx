import { useEffect, useRef, useState } from 'react';
import { Button, IconButton } from '@daisforge/ui';
import { IconSettings } from '@daisforge/ui/icons';
import { DownloadHtml } from './DownloadHtml';

export function PrototypeMenu({ slug, canDownload }: { slug: string; canDownload: boolean }) {
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(false);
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
  return <div ref={group} className="prototype-tools">
    <IconButton ref={trigger} className={seen ? 'tools-trigger' : 'tools-trigger pulse'}
      view="secondary" size="s" aria-label="Действия прототипа" aria-expanded={open} aria-controls="prototype-actions"
      onClick={() => { setOpen(!open); setSeen(true); setFeedback(''); }}>
      <IconSettings size="xs" />
    </IconButton>
    <div hidden={!open} className="tools-panel" id="prototype-actions">
      <a href="#/">К списку прототипов</a>
      <Button size="s" view="clear" onClick={copy}>Скопировать ссылку</Button>
      {canDownload && <DownloadHtml slug={slug} />}
      <span role="status">{feedback}</span>
    </div>
  </div>;
}
