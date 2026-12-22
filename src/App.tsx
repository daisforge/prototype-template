import { useEffect, useState, type ComponentType } from 'react';
import { PrototypeShell } from './PrototypeShell';
import { Gallery } from './Gallery';
import { TemplateUpdate, useTemplateUpdate } from './TemplateUpdate';
import { PrototypeMenu } from './PrototypeMenu';

type PrototypeModule = {
  meta: { title: string; description: string; category: string; order?: number };
  default: ComponentType<{ onBack?: () => void }>;
};
const modules = import.meta.glob<PrototypeModule>('./prototypes/*/index.tsx', { eager: true });
const previews = import.meta.glob<string>('./prototypes/*/preview.webp', { eager: true, import: 'default' });
const prototypes = Object.entries(modules).map(([file, module]) => ({
  id: file.split('/')[2], preview: previews[file.replace('index.tsx', 'preview.webp')], ...module,
})).sort((a, b) => (a.meta.order ?? Number.MAX_SAFE_INTEGER) - (b.meta.order ?? Number.MAX_SAFE_INTEGER));

// Копия примера с новым ID автоматически попадает в «Ваши прототипы».
const exampleIds = new Set(['collection', 'initiative', 'dashboard']);
const examples = prototypes.filter(p => exampleIds.has(p.id));
const personal = prototypes.filter(p => !exampleIds.has(p.id));

export function App() {
  const localDev = import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const [route, setRoute] = useState(() => location.hash.slice(2));
  const standalone = new URLSearchParams(location.search).get('standalone') === '1';
  useEffect(() => { const change = () => { setRoute(location.hash.slice(2)); }; addEventListener('hashchange', change); return () => removeEventListener('hashchange', change); }, []);
  // Закладки ранней версии «Инициатив». Собственный registry пользователя имеет приоритет.
  const current = prototypes.find(p => p.id === route)
    ?? (route === 'registry' ? prototypes.find(p => p.id === 'collection') : undefined);
  const [selectedExamples, setSelectedExamples] = useState<boolean>();
  const showExamples = selectedExamples ?? (personal.length === 0 && examples.length > 0);
  // Встроенный предпросмотр редактора получает только сам макет.
  const update = useTemplateUpdate(localDev && !(standalone && window.self !== window.top));
  const notice = localDev && update && <TemplateUpdate compact={Boolean(route)} {...update} />;
  const Screen = current?.default;
  const inGallery = !standalone && location.protocol !== 'file:';
  const backToGallery = () => { location.hash = '#/'; };
  return <PrototypeShell key={route} slug={current?.id} tools={<>
    {route && notice}
    {current && inGallery &&
      <PrototypeMenu slug={current.id} title={current.meta.title} canDownload={localDev} />}
  </>}>
    {Screen ? <Screen onBack={inGallery ? backToGallery : undefined} /> : route
      ? <main className="empty-state"><h1>Такого варианта пока нет</h1><a href="#/">Открыть галерею</a></main>
      : <Gallery prototypes={personal} examples={examples} showExamples={showExamples} onShowExamples={setSelectedExamples}>
          {notice}
        </Gallery>}
  </PrototypeShell>;
}
