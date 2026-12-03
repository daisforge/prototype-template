import { useState } from 'react';
import { IconDownload } from '@daisforge/ui/icons';
import { Button } from '@daisforge/ui';

export function DownloadHtml({ slug }: { slug: string }) {
  const [building, setBuilding] = useState(false);
  const [message, setMessage] = useState('');

  async function download() {
    setBuilding(true);
    setMessage('');
    try {
      const response = await fetch(`/__dais/export/${encodeURIComponent(slug)}`, { method: 'POST' });
      if (response.status === 409) {
        setMessage('Уже готовится другой HTML. Повторите чуть позже.');
        return;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `${slug}.html`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch {
      setMessage('Не удалось собрать HTML. Подробности в терминале проекта.');
    } finally {
      setBuilding(false);
    }
  }

  return <>
    <Button stretching="filled" className="tools-download" contentLeft={<IconDownload size="xs" />} size="s" view="accent" disabled={building} onClick={download}>
      {building ? 'Готовим HTML…' : 'Скачать HTML'}
    </Button>
    <div className="tools-feedback" role="status">{message}</div>
  </>;
}
