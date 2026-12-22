import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Button } from '@daisforge/ui';
import { textSecondary } from '@daisforge/ui/tokens';
import { IconAppsOutline, IconEditOutline, IconCopyOutline, IconEyeClosedOutline, IconSettingsOutline } from '@daisforge/ui/icons';
import { PrototypeDownloads } from './PrototypeDownloads';

const ReviewMode = lazy(() => import('./review/ReviewMode').then(module => ({ default: module.ReviewMode })));
const hiddenKey = 'dais-prototype-tools-hidden';

function initiallyHidden() {
  try { return sessionStorage.getItem(hiddenKey) === '1'; } catch { return false; }
}

export function PrototypeMenu({ slug, title, canDownload }: { slug: string; title: string; canDownload: boolean }) {
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [review, setReview] = useState(false);
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(initiallyHidden);
  useEffect(() => {
    try { sessionStorage.setItem(hiddenKey, hidden ? '1' : '0'); } catch { /* Работает и с отключённым хранилищем. */ }
  }, [hidden]);
  useEffect(() => {
    function toggle(event: KeyboardEvent) {
      if (review || event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey ||
        !event.ctrlKey || event.metaKey || event.code !== 'KeyP') return;
      if (event.composedPath().some(node => node instanceof HTMLElement &&
        (node.isContentEditable || node.matches('input,textarea,select,[role="textbox"]')))) return;
      event.preventDefault();
      if (event.repeat) return;
      setOpen(false);
      setHidden(previous => !previous);
    }
    window.addEventListener('keydown', toggle);
    return () => window.removeEventListener('keydown', toggle);
  }, [review]);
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
    <button type="button" ref={trigger} className="tools-trigger"
      aria-label="Действия прототипа" aria-keyshortcuts="Control+P" aria-expanded={open} aria-controls="prototype-actions"
      onClick={() => { setOpen(!open); setFeedback(''); }}>
      <IconSettingsOutline size="xs" />
    </button>
    <div hidden={!open} className="tools-panel" id="prototype-actions">
      <div className="tools-list">
        <Button as="a" href="#/" stretching="filled" contentPlacing="relaxed" className="tools-action" size="s" view="clear"
          contentLeft={<IconAppsOutline size="xs" color={textSecondary} />} text="К списку прототипов" />
        <Button stretching="filled" contentPlacing="relaxed" className="tools-action" size="s" view="clear" onClick={() => { setOpen(false); setReview(true); }}
          contentLeft={<IconEditOutline size="xs" color={textSecondary} />} text="Режим правок" />
        <Button stretching="filled" contentPlacing="relaxed" className="tools-action" size="s" view="clear" onClick={copy}
          contentLeft={<IconCopyOutline size="xs" color={textSecondary} />} text="Скопировать ссылку" />
        <Button stretching="filled" contentPlacing="relaxed" className="tools-action" size="s" view="clear" onClick={() => { setOpen(false); setHidden(true); }}
          contentLeft={<IconEyeClosedOutline size="xs" color={textSecondary} />} text="Скрыть шестерёнку" />
      </div>
      <span className="tools-feedback" role="status">{feedback}</span>
      {canDownload && <PrototypeDownloads slug={slug} />}
      <small>Скрыть или вернуть <kbd>Ctrl + P</kbd></small>
    </div>
    {review && <Suspense fallback={null}><ReviewMode slug={slug} title={title} onClose={() => {
      setReview(false);
      requestAnimationFrame(() => trigger.current?.focus());
    }} /></Suspense>}
  </div>;
}
