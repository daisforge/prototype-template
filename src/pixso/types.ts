/*
 * JSON экрана для плагина Pixso «Экран из JSON», формат screen-builder/1.
 * Имена компонентов, свойств и настроек таблицы те же, что в коде DAIS.
 */

/** Число в пикселях или вся ширина родителя */
export type Width = number | 'fill';

/** Пункт списка: только подпись или подпись с состоянием */
export type BlockItem = string | {
  text: string;
  active?: string | number | boolean;
  status?: string | number | boolean;
  content?: string | number | boolean;
  description?: string | number | boolean;
  view?: string | number | boolean;
  disabled?: string | number | boolean;
  selected?: string | number | boolean;
  current?: string | number | boolean;
  counter?: { view: PropValue; count: PropValue };
  /** Текст справа от подписи: contentRight="12" */
  textRight?: string;
  icon?: string;
  /** Глубина в Tree */
  level?: number;
};

export type BadgeValue = { text: PropValue; view?: string; size?: string; pilled?: true; transparent?: true };

/** У слота вместо разметки имя иконки или true: содержимое лежит в slots */
export type PropValue = string | number | boolean | BadgeValue | BlockItem[];
export type BlockProps = Record<string, PropValue | undefined>;

export type StackBlock = {
  type: 'stack';
  direction: 'row' | 'column';
  gap: number;
  /** Одно число или верх, право, низ, лево */
  padding?: number | number[];
  align?: 'start' | 'center' | 'end';
  justify?: 'between';
  width?: Width;
  children: Block[];
};

/** Свободное место в ряду */
export type SpacerBlock = { type: 'spacer' };

/** Вместо графика или своего блока прототипа, которого нет в DAIS */
export type PlaceholderBlock = { type: 'placeholder'; label: string; reason: string; width?: Width; height: number };

export type PageTitleBlock = {
  type: 'pageTitle';
  title?: PropValue;
  subtitle?: PropValue;
  breadcrumbs?: string[];
  back?: true;
  right?: Block[];
};

export type ComponentBlock = {
  type: 'component';
  name: string;
  /** Настоящее имя, если в Pixso компонент собирается другим */
  from?: string;
  view?: PropValue;
  props: BlockProps;
  text?: string;
  texts?: Record<string, string>;
  /** Имена иконок без Icon, по местам: left, right, icon или имя свойства */
  icons?: Record<string, string>;
  badge?: BadgeValue;
  breadcrumbs?: BlockItem[];
  items?: BlockItem[];
  /** Выбранное в поле с несколькими значениями, в items лежит весь список */
  selected?: string[];
  buttons?: ComponentBlock[];
  children?: Block[];
  slots?: Record<string, Block[]>;
  back?: true;
  /** Только у окон: где окно стоит и какого оно размера */
  window?: { placement: 'left' | 'center' | 'right'; width: number; height: number; viewport: [number, number] };
  width?: Width;
};

export type Json = string | number | boolean | null | Json[] | JsonObject;
export type JsonObject = { [key: string]: Json };

/** Настройки TableCanvas без функций и стилей, в текущем состоянии таблицы.
    Что видно на экране прямо сейчас, лежит рядом с настройкой:
    selecting.selectedRows номера выбранных строк с нуля, filtering.applied применённые фильтры
    { key столбца, label, values }, sorting.sorted { key, direction }, columnsControl.pinned ключи столбцов */
export type TableConfig = {
  summaryRows?: JsonObject;
  rowSize?: JsonObject;
  selecting?: JsonObject;
  filtering?: JsonObject;
  sorting?: JsonObject;
  columnsControl?: JsonObject;
  rowHeight?: Json;
  [setting: string]: Json | undefined;
};

export type TableColumn = {
  key: string;
  name?: string;
  align?: Json;
  children?: TableColumn[];
  /** Компонент в ячейках: в props общее для всех строк, в byText отличия по тексту ячейки (цвет статуса),
      пустой, если вид у всех один.
      mixed: рядом с компонентом в ячейке есть другой текст */
  renderCell?: { type: 'component'; name: string; props: Record<string, unknown>; byText?: Record<string, Record<string, unknown>>; mixed?: true };
  [setting: string]: unknown;
};

/** Тексты ячеек по ключам столбцов. level: глубина строки в дереве или группе */
export type TableRow = { level?: number; [column: string]: string | number | undefined };

export type TableBlock = {
  type: 'table';
  name: 'TableCanvas';
  tableConfig: TableConfig;
  columnConfig: TableColumn[];
  rows: TableRow[];
  /** Сколько строк всего, если в rows вошли не все */
  rowCount?: number;
  width?: Width;
  /** Pagination под таблицей */
  footer?: ComponentBlock;
};

export type Block = StackBlock | SpacerBlock | PlaceholderBlock | PageTitleBlock | ComponentBlock | TableBlock;

export type PixsoScreen = {
  format: 'screen-builder/1';
  screen: { name: string; width: number; layout: 'finai-page'; theme: 'light' };
  source: { from: 'prototype'; prototype?: string; ds: string; captured: string; viewport: [number, number]; tool: string };
  body: Block[];
  /** Открытые окна поверх экрана */
  overlays?: ComponentBlock[];
};

export type PixsoReport = {
  components: number;
  tables: number;
  placeholders: number;
  windows: number;
  /** Подписи заглушек */
  unlabeled: string[];
  /** Компоненты внутри полей, которым в файле нет места */
  lost: string[];
  /** Что не удалось прочитать */
  errors: string[];
};

export type PixsoCapture = { json: PixsoScreen; text: string; fileName: string; report: PixsoReport };
