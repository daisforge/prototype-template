import type { canvasNotes } from '../canvasNotes';

export function mountPravki(frame: Window, options: {
  slug: string;
  title: string;
  storage: Map<string, string>;
  canvas: ReturnType<typeof canvasNotes>;
  renderPhone: (target: HTMLIFrameElement, signal: AbortSignal) => Promise<ReturnType<typeof canvasNotes> | undefined>;
  onClose: () => void;
}): () => void;
