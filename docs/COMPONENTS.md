# API компонентов установленной версии

Это короткие примеры композиции, а не замена API установленных пакетов. Перед применением сверяйте экспорты и свойства с локальными типами; используемые версии смотрите в package.json, package-lock.json и установленном пакете. После обновления зависимостей перепроверьте примеры.

## Где искать

Начинайте с публичных экспортов `node_modules/@daisforge/ui/index.d.ts`, `icons/index.d.ts` и `tokens/index.d.ts`. Реэкспорт может вести в `node_modules/@salutejs/sdds-finai/types/components/<Component>/`; базовые типы — в `@salutejs/plasma-new-hope/types/components/`. Читать эти файлы можно, импортировать в приложение следует через публичные модули Dais.

## TableCanvas и MCP

Для таблицы используй `get_component_props(TableCanvas)`, пример `src/recipes/Collection.tsx` и локальные типы: `@daisforge/ui/components/TableCanvas/TableCanvas.d.ts`, `TableCanvas/types/column-config.type.d.ts`. Для Canvas.* смотри `TableGlide/lib/canvas/components/index.d.ts` внутри пакета. `npm run mcp:check` проверяет, что ответ содержит `columnConfig` и `rows`. В версии MCP 0.2.10 карточка возвращала свойства фильтров журнала. Если справка расходится с установленными типами, используй типы проекта.

### Дата, суммы и сортировка

Для свойств поиска и сортировки запрашивай фичи `Searching` и `Sorting` через `get_feature`. В строке храни дату в формате `YYYY-MM-DD` и сортируй по этому полю. Для отображения верни форматированную строку из `renderCell`. Для суммы храни число и форматируй его через `contentFormat`. Если поиск должен находить `18 240` и `18240`, добавь оба представления через `searching.valueInRow`. При формировании `valueInRow` замени неразрывные пробелы, которые может вернуть `Intl`.

```tsx
import type { ColumnConfig } from '@daisforge/ui/components/TableCanvas';

type Report = { uploadedOn: string; revenue: number };

const formatDate = (isoDate: string) => {
  const [year, month, day] = isoDate.split('-');
  return `${day}.${month}.${year}`;
};
const formatRevenue = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

const columns: ColumnConfig<Report>[] = [
  {
    key: 'uploadedOn',
    name: 'Дата загрузки',
    sortingType: 'stringSort',
    renderCell: ({ row }) => formatDate(row.uploadedOn),
    searching: { valueInRow: row => formatDate(row.uploadedOn) },
  },
  {
    key: 'revenue',
    name: 'Выручка',
    sortingType: 'numberSort',
    contentFormat: { type: 'number', thousandSeparator: ' ', decimalSeparator: ',', maximumFractionDigits: 2 },
    searching: { valueInRow: row => `${row.revenue} ${formatRevenue.format(row.revenue).replace(/[\u00a0\u202f]/g, ' ')}` },
  },
];
```

Для проверки сортировки кликни по маркеру в заголовке столбца. Сравни порядок нескольких значений после каждого клика для поддерживаемых состояний. Для проверки поиска введи строку в том виде, в котором она видна в таблице, и проверь результат очистки.

## Окружение, цвета и размеры

- `src/AppProviders.tsx` подключает светлую тему и PopupProvider для обычного приложения и HTML. Повторная обёртка PopupProvider в прототипах не нужна; ToastProvider добавляется отдельно при использовании toast.
- Импорт токена проверяет его имя, но не назначение. Для светлого фона выбирай подходящий backgroundPrimary/surfaceSolidCard/surfaceSolidSecondary; surfaceSolidDefault не означает белый фон.
- Если рамка выглядит почти чёрной, выбери элемент, который её рисует. В DevTools сравни значение переменной на нём (`getComputedStyle($0).getPropertyValue('--outline-solid-primary')` для этого токена), итоговый `borderTopColor` и `color`. В панели Styles проверь, какое объявление победило и задан ли fallback у `var(...)`. Одинаковый вид двух рамок сам по себе не доказывает, что переменные отсутствуют. Светлый контур подбирай по исходнику и активной теме.
- Если в дереве подсвечена вся ветка, отдельно осмотри фон выбранного узла, его родителя и соседнего листа. Проверь публичные props и стили на элементе, где задана компонентная переменная. Значение, заданное на самом компоненте, имеет приоритет над унаследованным от обёртки.
- В canvas передавай вычисленный цвет через `getTokenValue` из `@daisforge/ui/utils`, а не строку `var(...)`. Вычисляй после применения темы в браузере; при смене темы обновляй значение.
- Для явной пиксельной высоты TextArea передавай строку с единицей, например height="72px". Не предполагай, что числовой размер любого компонента означает пиксели; сверяй его контракт и результат.

## Состояние в предпросмотре «Телефон»

Редактор открывает отдельный экземпляр текущего прототипа при ширине 390 px. Для фильтра или вкладки, чей выбор должен сохраниться в этом просмотре, используйте `useDemoState` из `src/review/phoneState.ts` с уникальным для экрана ключом. Для порядка, которым управляет сам виджет, пример с `usePhoneValue` и `phoneInitial` есть в `src/prototypes/dashboard/index.tsx`. Размеры и брейкпоинты вычисляйте по новому окну. Состояние остаётся в памяти вкладки.

## Tabs

Управление выбранной вкладкой и клавиатурным индексом задаётся явно. `value` у TabItem предназначен для отображаемого значения рядом с текстом, не используйте его как скрытый ID.

```tsx
const [index, setIndex] = useState(0);
<Tabs index={index} size="s">
  {['Общее', 'Детали'].map((label, itemIndex) => (
    <TabItem key={label} size="s" itemIndex={itemIndex}
      onIndexChange={setIndex} selected={index === itemIndex}
      aria-selected={index === itemIndex} onClick={() => setIndex(itemIndex)}>
      {label}
    </TabItem>
  ))}
</Tabs>
```

Контент активной панели переключайте тем же состоянием; свяжите вкладки с панелями через доступные ARIA-атрибуты. Проверьте клики, фокус и клавиатуру в готовом экране.

## NumberFormat

Разделитель задавайте явно по формату экрана. Пример для десятичной запятой:

```tsx
const [amount, setAmount] = useState('');
<NumberFormat label="План" value={amount}
  decimalSeparator="," decimalScale={2}
  onChange={event => setAmount(event?.target.value ?? '')} />
```

Строка ввода с запятой не является числом JavaScript. Перед расчётами отдельно нормализуйте разрешённые разделители. Проверьте сценарий `12,5`, очистку и нужное количество знаков. Не переносите правила числового поля в другие поля автоматически.

## DatePicker

Для строкового состояния и формата даты:

```tsx
const [date, setDate] = useState<string | undefined>();
<DatePicker label="Дата" value={date} format="DD.MM.YYYY"
  onChangeValue={(_event, value) => setDate(value)} />
```

Для новых сценариев используйте onChangeValue; onChange отмечен в базовых типах как устаревший. Проверьте ручной ввод и выбор даты календарём, если они нужны макету.

## Toast

Состояние показа и таймаут задаёт ToastProvider/useToast. timeout относится к showToast, а не к произвольному свойству самого Toast:

```tsx
function SaveAction() {
  const { showToast } = useToast();
  return <Button view="accent" size="s"
    onClick={() => showToast({ text: 'Сохранено', timeout: 3000 })}>
    Сохранить
  </Button>;
}
<ToastProvider><SaveAction /></ToastProvider>
```

Используйте это сообщение после фактического изменения состояния, а не вместо реализации сохранения.

## Иконки, кнопки и оформление

Ищите экспорт по смыслу в установленном наборе, не угадывайте суффиксы Mini/Fill/Outline. Например, IconSearch доступен через `@daisforge/ui/icons`; отсутствие IconSearchMini не означает отсутствия поиска. В примере Button используется view="accent"; его доступность, допустимые размеры и остальные значения сверяйте с типами установленного компонента. Не переносите варианты другого компонента.

Правила styled-components, токенов, типографики и пример IconButton находятся в dais-prototype. Проверяйте применение примеров через TypeScript в текущем проекте; браузерную работоспособность конкретного экрана проверяйте отдельно.
