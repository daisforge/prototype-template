import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { addNotification, Button, EmptyState, FiltersActions, Layout, NotificationsProvider, PageTitle, Select } from '@daisforge/ui';
import { GridDND, GridDNDClassNames } from '@daisforge/ui/components/GridDND';
import { s } from '@daisforge/ui/constants';
import { Variant } from '../../review/Variant';
import { useDemoState } from '../../review/phoneState';
import { Charts } from './Charts';
import { WidgetMenu, WidgetSettings } from './Controls';
import { chartsIn, initial, isDefault, layoutKey, reorder, visibleItems, type ChartId, type Size } from './widgets';
import { getReport, periods } from './data';

const title = 'Дашборд обращений';
export const meta = {
  title,
  description: 'Восемь показателей поддержки. Выберите месяц, настройте состав и расположение виджетов.',
  category: 'Аналитика',
};

const minColumn = 250;
const gap = 10;
const cols = { lg: 6, md: 5, sm: 4, xs: 3, xxs: 2, phone: 1 };
// GridDND переходит на следующий размер, когда ширина строго больше порога.
const breakpoints = Object.fromEntries(Object.entries(cols).map(([key, count]) => [
  key, count === 1 ? 0 : count * (minColumn + gap) - gap - 1,
]));
const rowHeights = Object.fromEntries(Object.keys(cols).map(key => [key, 280]));

const Page = styled.main`
  width: 100%;
  max-width: 1850px;
  margin-inline: auto;
`;

const Area = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${s.x8};

  .${GridDNDClassNames.gridItem} {
    background: transparent;
    border-radius: 0;
    box-shadow: none;
    overflow: visible;
    transition: none;
  }
`;

const Cell = styled.div`
  position: relative;
  height: 100%;
  &[data-draggable="true"] {
    cursor: grab;
    &:active { cursor: grabbing; }
  }
`;

function useColumns() {
  const page = useRef<HTMLElement>(null);
  const [columns, setColumns] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const count = Math.floor((entry.contentRect.width + gap) / (minColumn + gap));
      setColumns(Math.min(cols.lg, Math.max(1, count)));
    });
    observer.observe(page.current!);
    return () => observer.disconnect();
  }, []);
  return { page, columns };
}

export default function Prototype() {
  const [period, setPeriod] = useDemoState('dashboard.period', () => periods[0].value);
  const report = useMemo(() => getReport(period), [period]);
  const [settings, setSettings] = useDemoState('dashboard.settings', () => initial);
  const [editing, setEditing] = useState(false);
  const { page, columns } = useColumns();
  const items = useMemo(() => visibleItems(settings, columns), [settings, columns]);
  const configured = !isDefault(settings);
  const configure = () => setEditing(true);

  function save(hidden: ChartId[]) {
    setSettings({ ...settings, hidden });
    setEditing(false);
    addNotification({ title: 'Виджеты обновлены', view: 'positive' });
  }
  function resize(id: string, type: Size) {
    setSettings({ ...settings, items: settings.items.map(item => item.id === id ? { ...item, type } : item) });
  }
  function changeOrder(order: string[]) {
    if (items.every((item, index) => item.id === order[index])) return;
    setSettings({ ...settings, items: reorder(settings.items, order) });
  }
  function move(index: number, offset: number) {
    const order = items.map(item => item.id);
    const next = index + offset;
    [order[index], order[next]] = [order[next], order[index]];
    changeOrder(order);
  }
  function reset() {
    setSettings(initial);
    addNotification({ title: 'Исходная сетка восстановлена', view: 'positive' });
  }
  const resetButton = configured && <Button size="s" view="secondary" onClick={reset}>Сбросить сетку</Button>;
  const settingsButton = <Variant id="dashboard.configure" component="Button" initial={{ view: 'secondary' }}>
    {props => <Button size="s" {...props} onClick={configure}>Настроить</Button>}
  </Variant>;
  const phone = columns === 1;
  // При смене раскладки GridDND должен заново рассчитать высоты. Смена месяца меняет только карточки.
  const gridKey = columns + '-' + layoutKey(items);
  const draggable = columns > 1 && items.length > 1;
  return <NotificationsProvider placement="bottom-right"><Page ref={page}>
    <Layout variant="V1_1" headerSlot={<PageTitle title={title} />}
      mainSlot={<Area>
        <FiltersActions mainBlockElementsWidth={phone ? '1fr auto' : '176px'}
          mainBlock={<>
            <Select aria-label="Отчётный месяц" size="s" items={periods} value={period} onChange={setPeriod}
              portal={{ current: document.body }} />
            {phone && settingsButton}
          </>}
          activeButtonsBlock={!phone && <>{resetButton}{settingsButton}</>} />
        {phone && resetButton}
        {!items.length ? <EmptyState size="l" variant="no-content" title="Все виджеты скрыты"
          buttons={[{ type: 'button', props: { view: 'accent', text: 'Выбрать виджеты', onClick: configure } }]} />
          : columns > 0 && <GridDND key={gridKey} items={items}
            breakpoints={breakpoints} cols={cols} rowHeights={rowHeights}
            margin={[gap, gap]} containerPadding={[0, 0]} isDraggable={draggable} isResizable={false}
            smartCompact={false} compactType={null} dragActivationDelay={200}
            onItemsChange={next => changeOrder(next.map(item => item.id))}>
            {({ id }) => {
              const index = items.findIndex(item => item.id === id);
              const item = items[index];
              const charts = chartsIn(item.id).filter(chart => !settings.hidden.includes(chart));
              return <Cell data-widget={id} data-draggable={draggable}>
                <Charts key={period} {...item} report={report} hidden={settings.hidden} />
                <WidgetMenu item={item} charts={charts} index={index} count={items.length} phone={phone}
                  onResize={type => resize(id, type)} onMove={offset => move(index, offset)}
                  onHide={() => save([...settings.hidden, ...charts])} />
              </Cell>;
            }}
          </GridDND>}
      </Area>} />
    {editing && <WidgetSettings hidden={settings.hidden} onSave={save} onClose={() => setEditing(false)} />}
  </Page></NotificationsProvider>;
}
