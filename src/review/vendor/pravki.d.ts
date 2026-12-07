import type { canvasNotes } from '../canvasNotes';

export function mountPravki(frame: Window, options: {
  slug: string;
  title: string;
  storage: Map<string, string>;
  canvas: ReturnType<typeof canvasNotes>;
  onClose: () => void;
}): () => void;
