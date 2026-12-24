/*
 * Плагин собирает экран шириной 1920. В узком окне (панель предпросмотра рядом с чатом) прототип перестроен
 * под телефон: кнопки на другой строке, подписи короче, часть таблицы скрыта. Тогда снимаем скрытую копию
 * экрана на 1920 с тем же состоянием из useDemoState.
 */

import { withHiddenScreen } from '../review/phonePreview';
import { capturePrototype } from './capture';
import type { PixsoCapture } from './types';

const NARROW = 1280;
const SCREEN = { width: 1920, height: 1080 };

/* Код съёмки должен работать внутри копии: там свои document, window и дерево React */
async function captureInside(frame: HTMLIFrameElement, slug: string): Promise<PixsoCapture> {
  const inside = frame.contentWindow as (Window & typeof globalThis) | null;
  if (!inside) { throw new Error('Скрытая копия экрана не открылась'); }
  const load = inside.Function('path', 'return import(path)') as (path: string) => Promise<typeof import('./capture')>;
  const module = await load(new URL('./capture.ts', import.meta.url).href);
  return module.capturePrototype(slug);
}

export type ScreenCapture = PixsoCapture & {
  /** Ширина, на которой снят экран */
  width: number;
  /** Окно узкое, а копия потеряла открытое окно прототипа: снято как есть */
  narrow: boolean;
};

export async function captureScreen(slug: string): Promise<ScreenCapture> {
  const here = await capturePrototype(slug);
  if (window.innerWidth >= NARROW) { return { ...here, width: window.innerWidth, narrow: false }; }
  try {
    const wide = await withHiddenScreen(slug, SCREEN, new AbortController().signal, (frame) => captureInside(frame, slug));
    /* Состояние не из useDemoState в копию не попадает. По открытым окнам это видно сразу */
    if (wide.report.windows === here.report.windows) { return { ...wide, width: SCREEN.width, narrow: false }; }
  } catch (error) { console.warn('Экран для Pixso на ширине 1920 не снялся, снят в текущем окне', error); }
  return { ...here, width: window.innerWidth, narrow: true };
}
