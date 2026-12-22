import { useState } from 'react';
import { IconDownload } from '@daisforge/ui/icons';
import { Button } from '@daisforge/ui';

const formats = ['HTML', 'JSX'] as const;
type Format = typeof formats[number];

export function PrototypeDownloads({ slug }: { slug: string }) {
  const [building, setBuilding] = useState<Format>();
  const [message, setMessage] = useState('');

  async function download(format: Format) {
    setBuilding(format);
    setMessage('');
    try {
      const suffix = format === 'JSX' ? '.jsx' : '';
      const response = await fetch(`/__dais/export/${encodeURIComponent(slug)}${suffix}`, { method: 'POST' });
      if (response.status === 409) {
        setMessage('Уже готовится другой файл. Повторите чуть позже.');
        return;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `${slug}.${format.toLowerCase()}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch {
      setMessage(`Не удалось собрать ${format}. Подробности в терминале проекта.`);
    } finally {
      setBuilding(undefined);
    }
  }

  return <>
    {formats.map(format => (
      <Button key={format} stretching="filled" className="tools-download" contentLeft={<IconDownload size="xs" />}
        size="s" view={format === 'HTML' ? 'accent' : 'secondary'} disabled={!!building} onClick={() => download(format)}>
        {building === format ? `Готовим ${format}…` : `Скачать ${format}`}
      </Button>
    ))}
    <div className="tools-feedback" role="status">{message}</div>
  </>;
}
