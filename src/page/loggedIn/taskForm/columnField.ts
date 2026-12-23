import { Array } from 'effect'
import { Html, HtmlBuilder } from 'foldkit/html'

import { type Column } from '../../../api/generated'
import { optionView, selectFieldView } from '../../../ui/form'
import { type BoardWithColumns } from './boardsWithColumns'

// VIEW

type ColumnFieldConfig<Message> = Readonly<{
  id: string
  value: string
  onChange: (columnId: string) => Message
}>

/** The options for some Columns. */
export const columnOptionViews = <Message>(
  columns: ReadonlyArray<Column>,
  value: string,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> =>
  Array.map(columns, ({ id, name }) =>
    optionView({ value: id, text: name }, value, h),
  )

/** The options for every Board's Columns, grouped by Board. */
export const groupedColumnOptionViews = <Message>(
  boardsWithColumns: ReadonlyArray<BoardWithColumns>,
  value: string,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> =>
  Array.map(boardsWithColumns, ({ board, columns }) =>
    h.keyed('optgroup')(
      board.id,
      [h.Attribute('label', board.name)],
      columnOptionViews(columns, value, h),
    ),
  )

/** Picks one of a Board's Columns. */
export const columnFieldView = <Message>(
  config: ColumnFieldConfig<Message> & {
    columns: ReadonlyArray<Column>
  },
  h: HtmlBuilder<Message>,
): Html =>
  selectFieldView(
    { ...config, label: 'Column' },
    columnOptionViews(config.columns, config.value, h),
    h,
  )

/** The value of the option for a Task that is in no Column. */
export const NO_COLUMN = ''

/**
 * Picks a Column on any Board, with the Columns grouped by Board. A Task in no
 * Column starts on a "No Column" option.
 */
export const groupedColumnFieldView = <Message>(
  config: ColumnFieldConfig<Message> & {
    boardsWithColumns: ReadonlyArray<BoardWithColumns>
  },
  h: HtmlBuilder<Message>,
): Html =>
  selectFieldView(
    { ...config, label: 'Column' },
    [
      config.value === NO_COLUMN
        ? optionView({ value: NO_COLUMN, text: 'No Column' }, NO_COLUMN, h)
        : h.empty,
      ...groupedColumnOptionViews(config.boardsWithColumns, config.value, h),
    ],
    h,
  )
