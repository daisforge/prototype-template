/* Компоненты DAIS: как узнать каждый по имени и что с ним делать при переносе в Pixso */

/* Графики DAIS: пары в таблице соответствий плагина пока нет, без пары плагин ставит
   заглушку высотой 40. Поэтому сразу заглушка своего размера с данными в подписи.
   Когда у плагина появится пара, имя убрать отсюда */
export const CHARTS = /^(AreaPlanCard|DonutCard|KpiCard|PeriodPlanCard|ShareBarsCard|TreemapCard|TrendCard)$/;
/* Провайдеры и служебные компоненты: своего вида у них нет */
export const SERVICE = /(Provider|Context|Consumer|GlobalStyle|Portal)$/;

/* Контейнеры раскладки: становятся рядом или колонкой по своему CSS */
export const LAYOUT = new Set(['PageLayout', 'Layout', 'Container', 'Box', 'ViewContainer', 'Flow', 'Grid', 'Row', 'Col', 'Card', 'SplitView', 'GridDND']);
/* Группы: дети с метками становятся children */
export const GROUPS = new Set(['ChipGroup', 'ButtonGroup', 'AvatarGroup', 'TextFieldGroup', 'RadioGroup', 'FormRadioGroup']);
/* Группы, у которых плагин ждёт пункты списком items с active (подписи сегментов и вкладок) */
export const ITEM_GROUPS = /^(SegmentGroup|FormSegmentGroup|Tabs|TableTabs|FiltersActionsTabs|TabsController|List)$/;
export const ITEM_PART = /^(SegmentItem|FiltersActions\.SegmentItem|FiltersActions\.TabItem|TabItem|IconTabItem|FiltersActionsTabItem|ListItem)$/;
export const WINDOWS = /^(DrawerDF|ModalDF|ModalDFConfirmation|Drawer|Modal)$/;
export const WINDOW_PART = /^(DrawerDF|ModalDF|ModalDFConfirmation|Drawer|Modal)\.?(Header|Content|Main|Footer)$/;
/* Обёртки без своего вида на закрытом экране: переносим то, что внутри */
export const WRAPPERS = /^(Collapse|Dropdown|Tooltip|TooltipBeta|Popover|PopoverBeta|PopoverDF|Popup|PopupDF|BlockGradientScroll|InformationWrapper|TypographyWithCollapse)$/;
export const TYPOGRAPHY = /^(Body|Text|Dspl)(XXS|XS|S|M|L)$|^H[1-5]$|^Typography/;
export const TOGGLES = /^(Form)?(Checkbox|Radiobox|Switch)$/;
export const WIDGET_PART = /^Widget\.?(Header|Content|Footer)$/;
export const INPUTS = /^(TextField|TextFieldSearch|TextArea|NumberInput|NumberFormat|NumberFormatAmount|Mask|Select|Combobox|Autocomplete|AutocompleteSearch|DatePicker|DatePickerRange|DateTimePicker|TimePicker|Form(TextField|TextArea|Mask|NumberFormat|Select|Combobox|Autocomplete|DatePicker|DatePickerRange))$/;
/* Текст из разметки берём только там, где он и есть подпись компонента */
export const TEXT_FROM_DOM = /^(Button|LinkButton|Link|Chip|Badge|TabItem|IconTabItem|SegmentItem|ListItem|Counter|Price|Indicator|Note|Toast|Cell|CellTextbox|CellTextboxTitle|BodyL|BodyM|BodyS|BodyXS|BodyXXS|TextL|TextM|TextS|TextXS|DsplL|DsplM|DsplS|H1|H2|H3|H4|H5|Typography|TypographyWithAutoTooltip|MassActionsButton|FiltersActionsFiltersButton|FiltersActionsTabItem)$/;

export const TEXT_KEYS = new Set(['label', 'placeholder', 'description', 'title', 'subtitle', 'subTitle', 'helperText', 'hintText', 'leftHelper', 'rightHelper', 'caption', 'optionalText', 'textBefore', 'textAfter', 'titleCaption']);
export const ATOM_CONTENT_SLOTS = new Set(['contentLeft', 'contentRight', 'contentBefore', 'contentAfter']);
/* Слоты атомов (иконки, подсказки, выпадающие списки) содержимым экрана не считаем */
export const ATOM_SLOTS = new Set([...ATOM_CONTENT_SLOTS, 'additionalContent', 'loader', 'icon', 'chevronIcon', 'iconTooltip',
  'hintContentLeft', 'hintTargetIcon', 'actionContent', 'emptyContent', 'emptySearchContent', 'renderTarget', 'separator', 'dropdown']);
/* Пропсы, которые на вид не влияют */
export const SKIP_PROP = /^(children|key|ref|className|style|css|as|forwardedAs|id|role|tabIndex|theme|type|form|name|href|target|rel|htmlFor|autoFocus|autoComplete|inputMode|value|defaultValue|data|testId|dataTestId)$|^(on[A-Z]|aria-|data-)/;
