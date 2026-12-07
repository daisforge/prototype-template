import { useEffect, useState, type ComponentType } from 'react';
import { PrototypeShell } from './PrototypeShell';
import { PrototypeMenu } from './PrototypeMenu';

type PrototypeModule = { meta: { title: string; description: string; category: string }; default: ComponentType };
const modules = import.meta.glob<PrototypeModule>('./prototypes/*/index.tsx', { eager: true });
const previews = import.meta.glob<string>('./prototypes/*/preview.webp', { eager: true, import: 'default' });
const prototypes = Object.entries(modules).map(([file, module]) => ({
  id: file.split('/')[2], preview: previews[file.replace('index.tsx', 'preview.webp')], ...module,
}));

export function App() {
  const canDownload = import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const [route, setRoute] = useState(() => location.hash.slice(2));
  const standalone = new URLSearchParams(location.search).get('standalone') === '1';
  useEffect(() => { const change = () => { setRoute(location.hash.slice(2)); }; addEventListener('hashchange', change); return () => removeEventListener('hashchange', change); }, []);
  const current = prototypes.find(p => p.id === route);
  const Screen = current?.default;
  if (Screen && current) return <PrototypeShell key={route} slug={route} tools={
    !standalone && location.protocol !== 'file:' && <PrototypeMenu slug={route} title={current.meta.title} canDownload={canDownload} />
  }><Screen /></PrototypeShell>;
  return <PrototypeShell>{route ? <main className="empty-state"><h1>Такого варианта пока нет</h1><a href="#/">Открыть галерею</a></main>
      : <main className="gallery">
        <div className="gallery-intro"><span className="eyebrow">РАБОЧЕЕ ПРОСТРАНСТВО ДИЗАЙНЕРА</span><h1>От макета —<br />к живому сценарию.</h1><p>Собирайте варианты на компонентах Dais.<br />Проверяйте взаимодействия и делитесь результатом.</p></div>
        <div className="gallery-heading"><h2>Ваши прототипы <span>{prototypes.length}</span></h2><span>Каждый вариант — отдельная ссылка</span></div>
        <div className="prototype-grid">{prototypes.map(p => <a className="prototype-card" href={`#/${p.id}`} key={p.id}>
          <div className="card-preview" aria-hidden="true">
            {p.preview ? <img className="prototype-preview-image" src={p.preview} alt="" /> : <>
              <div className="mini-toolbar"><b /> <i /> <i /></div>
              <div className="mini-table">{Array.from({ length: 6 }, (_, row) => <div key={row}><span /><span /><span /><span /></div>)}</div>
            </>}
            <span className="preview-tag">ИНТЕРАКТИВНЫЙ</span>
          </div>
          <div className="card-body"><span className="card-category">{p.meta.category}</span><h3>{p.meta.title}<span>↗</span></h3><p>{p.meta.description}</p></div>
        </a>)}</div>
        <aside className="next-step"><span className="step-number">01</span><div><h3>Добавьте следующий вариант</h3><p>Прикрепите скриншот в чате агента и напишите: «Собери новый прототип по этому макету». Он появится здесь после сохранения.</p></div></aside>
        <footer className="gallery-footer">Dais UI · Демонстрационные данные<span>Каждый вариант открывается с исходными демоданными</span></footer>
      </main>}
  </PrototypeShell>;
}
