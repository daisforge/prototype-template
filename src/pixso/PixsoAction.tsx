import { useState } from 'react';
import { Button } from '@daisforge/ui';
import { textSecondary } from '@daisforge/ui/tokens';
import { IconCopyOutline, IconDownload } from '@daisforge/ui/icons';
import type { PixsoCapture } from './types';

function download({ text, fileName }: PixsoCapture) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** Открытый экран для плагина Pixso «Экран из JSON»: файлом или в буфер обмена. */
export default function PixsoAction({ kind, slug, onMessage }: {
  kind: 'copy' | 'file'; slug: string; onMessage: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const copy = kind === 'copy';

  async function run() {
    setBusy(true);
    onMessage('');
    try {
      const { captureScreen } = await import('./wide');
      const result = await captureScreen(slug);
      let done = 'Файл скачан';
      if (copy) {
        try {
          await navigator.clipboard.writeText(result.text);
          done = 'Скопировано в буфер';
        } catch { done = 'Буфер недоступен, вместо этого скачан файл'; }
      }
      if (done !== 'Скопировано в буфер') download(result);
      const { errors } = result.report;
      if (errors.length) console.warn('Экран для Pixso, не удалось прочитать:\n' + errors.join('\n'));
      if (errors.length) onMessage(`${done}, но не всё прочиталось. Подробности в консоли браузера`);
      else if (result.narrow) onMessage(`${done}. Окно узкое, экран снят в раскладке для узкого окна. Раскройте его шире 1280 и повторите`);
      else onMessage(result.width === window.innerWidth ? done : `${done}. Экран снят на ширине ${result.width}`);
    } catch (error) {
      console.error(error);
      onMessage('Не удалось собрать экран для Pixso. Подробности в консоли браузера');
    } finally {
      setBusy(false);
    }
  }

  const Icon = copy ? IconCopyOutline : IconDownload;
  return <Button stretching="filled" contentPlacing="relaxed" className="tools-action" size="s" view="clear" disabled={busy} onClick={run}
    contentLeft={<Icon size="xs" color={textSecondary} />} text={copy ? 'Скопировать для Pixso' : 'Скачать для Pixso'} />;
}
