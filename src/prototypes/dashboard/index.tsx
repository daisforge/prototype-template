import { useLayoutEffect, useRef, useState } from 'react';
import { phoneInitial, usePhoneValue } from '../../review/phoneState';
import styled from 'styled-components';
import { PageTitle } from '@daisforge/ui';
import { DonutCard } from '@daisforge/ui/components/Charts/ChartCards/DonutCard';
import { TrendCard, type TrendPairData } from '@daisforge/ui/components/Charts/ChartCards/TrendCard';
import { GridDND, GridDNDClassNames, type GridDNDItems, type GridDNDRef } from '@daisforge/ui/components/GridDND';
import { IconDrag } from '@daisforge/ui/icons';
import { textSecondary } from '@daisforge/ui/tokens';

export const meta = {
  title: 'Дашборд обращений',
  description: 'Динамика по каналам и распределение по темам. Карточки можно менять местами.',
  category: 'Аналитика',
};

const trend: TrendPairData = {
  title: 'Обращения по каналам', shortTitle: 'По каналам', unit: 'шт.',
  series: [{ name: 'Чат' }, { name: 'Телефон' }],
  points: [
    { id: '2026-08', label: 'авг', values: [412, 305] },
    { id: '2026-09', label: 'сен', values: [455, 298] },
    { id: '2026-10', label: 'окт', values: [498, 287] },
    { id: '2026-11', label: 'ноя', values: [552, 263] },
  ],
};

const topics = {
  title: 'Обращения по темам', shortTitle: 'По темам', unit: 'шт.',
  items: [
    { id: 'payments', name: 'Платежи', value: 320 },
    { id: 'access', name: 'Доступ', value: 270 },
    { id: 'delivery', name: 'Доставка', value: 225 },
  ],
};

const items: GridDNDItems[] = [{ id: 'channels', type: 's' }, { id: 'topics', type: 's' }];
const breakpoints = { lg: 1029, md: 509, sm: 0 };
const cols = { lg: 2, md: 2, sm: 1 };
// Карточки Dais имеют высоту 250 px. Над графиком оставляем отдельную область захвата.
const rowHeights = { lg: 278, md: 278, sm: 278 };

const Dashboard = styled.main`
  width: 100%;
  max-width: 1030px;
  margin-inline: auto;

  .dashboard-grid { max-width: 100%; margin: 20px auto 0; }
  .${GridDNDClassNames.gridItem} {
    background: transparent;
    border-radius: 0;
    box-shadow: none;
    overflow: visible;
  }
`;

const Handle = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 28px;
  margin-inline: auto;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  cursor: grab;
  touch-action: none;
  &:active { cursor: grabbing; }
`;

export default function Prototype() {
  const grid = useRef<GridDNDRef>(null);
  const [initialItems] = useState(() => phoneInitial('dashboard.items', () => items));
  usePhoneValue('dashboard.items', () => grid.current?.api.getOrderDetailed() ?? initialItems);
  const area = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(250);
  useLayoutEffect(() => {
    const element = area.current!;
    const measure = () => {
      const available = element.clientWidth;
      setWidth(available >= 1030 ? 1030 : available >= 510 ? 510 : 250);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const size = width === 1030 ? 'm' : 's';
  return <Dashboard ref={area}>
    <PageTitle title={meta.title} />
    <div className="dashboard-grid" style={{ width }}>
      <GridDND ref={grid} items={initialItems} breakpoints={breakpoints} cols={cols} rowHeights={rowHeights}
        margin={[10, 10]} containerPadding={[0, 0]} isDraggable isResizable={false}
        compactType="horizontal" draggableHandle=".dashboard-handle" draggableCancel="article">
        {({ id }) => <div data-widget={id}>
          <Handle type="button" className="dashboard-handle" title="Поменять карточки местами перетаскиванием или клавишей Enter"
            aria-label={'Переместить график «' + (id === 'channels' ? trend.title : topics.title) + '»'}
            onClick={event => {
              if (event.detail === 0) {
                const api = grid.current?.api;
                if (api) api.setOrder([...api.getOrder()].reverse());
              }
            }}>
            <IconDrag size="xs" color={textSecondary} />
          </Handle>
          {id === 'channels'
            ? <TrendCard size={size} variant="pair" data={trend} />
            : <DonutCard size={size} layout={size === 's' ? 'caps' : 'list'} periodLabel="Ноябрь 2026" data={topics} />}
        </div>}
      </GridDND>
    </div>
  </Dashboard>;
}
