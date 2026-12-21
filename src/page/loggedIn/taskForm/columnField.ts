import { Array } from 'effect'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Select } from '@foldkit/ui'

import { type Column } from '../../../api/generated'
import { formStyles } from '../../../ui/form'
import { type BoardWithColumns } from './boardsWithColumns'

// VIEW

type ColumnFieldConfig<Message> = Readonly<{
  id: string
  value: string
  onChange: (columnId: string) => Message
}>

const optionView = <Message>(
  column: Column,
  value: string,
  h: HtmlBuilder<Message>,
): Html =>
  h.keyed('option')(
    column.id,
    [h.Value(column.id), h.Selected(column.id === value)],
    [column.name],
  )

const selectView = <Message>(
  config: ColumnFieldConfig<Message>,
  options: ReadonlyArray<Html>,
  h: HtmlBuilder<Message>,
): Html =>
  Select.view(
    {
      id: config.id,
      value: config.value,
      onChange: config.onChange,
      toView: attributes =>
        h.div(
          [h.Class(formStyles.field)],
          [
            h.label(
              [...attributes.label, h.Class(formStyles.label)],
              ['Column'],
            ),
            h.select(
              [...attributes.select, h.Class(formStyles.input)],
              options,
            ),
          ],
        ),
    },
    h,
  )

/** Picks one of a Board's Columns. */
export const columnFieldView = <Message>(
  config: ColumnFieldConfig<Message> & {
    columns: ReadonlyArray<Column>
  },
  h: HtmlBuilder<Message>,
): Html =>
  selectView(
    config,
    Array.map(config.columns, column => optionView(column, config.value, h)),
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
  selectView(
    config,
    [
      config.value === NO_COLUMN
        ? h.keyed('option')(
            NO_COLUMN,
            [h.Value(NO_COLUMN), h.Selected(true)],
            ['No Column'],
          )
        : h.empty,
      ...Array.map(config.boardsWithColumns, ({ board, columns }) =>
        h.keyed('optgroup')(
          board.id,
          [h.Attribute('label', board.name)],
          Array.map(columns, column => optionView(column, config.value, h)),
        ),
      ),
    ],
    h,
  )
