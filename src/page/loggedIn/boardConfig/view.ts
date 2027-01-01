import { Array, Option } from 'effect'
import { AsyncData, Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Select } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { type Board } from '../../../api/generated'
import {
  type BoardColumn,
  type ColumnDirection,
  byPosition,
  defaultColumn,
} from '../../../domain/board'
import { DEFAULT_BOARD_LAYOUT } from '../../../domain/boardLayout'
import { boardRouter } from '../../../route'
import {
  formErrorView,
  formStyles,
  submitButtonView,
  textFieldView,
} from '../../../ui/form'
import { loadFailedView, loadingView, statusView } from '../../../ui/notice'
import {
  type ErrorTextOverrides,
  Submission,
  isSubmitting,
  submissionErrorText,
} from '../../../ui/submission'
import { Message } from './message'
import {
  CANCEL_DELETE_COLUMN_ID,
  ColumnAction,
  type ColumnOrder,
  type DefaultColumnChange,
  FailedChange,
  Model,
  RENAME_INPUT_ID,
  TaskDestination,
  canSubmitRename,
} from './model'
import * as NewColumn from './newColumn'
import { actionColumnId } from './update'
import styles from './view.module.css'

// HELPERS

const OFF_BOARD_VALUE = 'off-board'
const DESTINATION_SELECT_ID = 'task-destination'

const taskCountText = (tasks: ReadonlyArray<unknown>): string =>
  tasks.length === 1 ? '1 Task' : `${tasks.length} Tasks`

const errorTexts: ErrorTextOverrides = {
  NotFound: () => 'This Column no longer exists.',
}

const destinationValue = (destination: TaskDestination): string =>
  TaskDestination.match(destination, {
    Column: ({ columnId }) => columnId,
    OffBoard: () => OFF_BOARD_VALUE,
  })

const destinationOfValue = (value: string): TaskDestination =>
  value === OFF_BOARD_VALUE
    ? TaskDestination.OffBoard()
    : TaskDestination.Column({ columnId: value })

// ROW ACTIONS

type RowContext = Readonly<{
  boardColumn: BoardColumn
  sortedBoardColumns: ReadonlyArray<BoardColumn>
  index: number
  isDefault: boolean
  columnOrder: ColumnOrder
  defaultColumnChange: DefaultColumnChange
  isAnotherColumnDeleting: boolean
}>

const smallButton = (
  config: Readonly<{
    label: string
    ariaLabel: string
    /** Shown on hover. Left out, it is the same as `ariaLabel`. */
    tooltip?: string
    onClick: Message
    isDisabled: boolean
    className: string
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  Button.view(
    {
      onClick: config.onClick,
      isDisabled: config.isDisabled,
      toView: attributes =>
        h.button(
          [
            ...attributes.button,
            h.Class(config.className),
            h.AriaLabel(config.ariaLabel),
            h.Title(config.tooltip ?? config.ariaLabel),
          ],
          [config.label],
        ),
    },
    h,
  )

const moveButtonView = (
  context: RowContext,
  direction: ColumnDirection,
  h: HtmlBuilder<Message>,
): Html => {
  const { boardColumn, sortedBoardColumns, index } = context
  const isAtEdge =
    direction === 'Left' ? index === 0 : index === sortedBoardColumns.length - 1

  return smallButton(
    {
      label: direction === 'Left' ? '←' : '→',
      ariaLabel: `Move ${boardColumn.column.name} ${direction === 'Left' ? 'left' : 'right'}`,
      onClick: Message.ClickedMoveColumn({
        columnId: boardColumn.column.id,
        direction,
      }),
      isDisabled:
        isAtEdge ||
        context.columnOrder._tag === 'Saving' ||
        context.isAnotherColumnDeleting,
      className: styles.iconButton,
    },
    h,
  )
}

const isSavingDefaultColumn = ({ defaultColumnChange }: RowContext): boolean =>
  defaultColumnChange._tag === 'Saving'

const makeDefaultButtonView = (
  context: RowContext,
  h: HtmlBuilder<Message>,
): Html => {
  const { column } = context.boardColumn
  const isSavingThisColumn =
    context.defaultColumnChange._tag === 'Saving' &&
    context.defaultColumnChange.columnId === column.id

  return smallButton(
    {
      label: isSavingThisColumn ? 'Saving…' : 'Make default',
      ariaLabel: `Make default: ${column.name}`,
      tooltip: `New Tasks on this Board will start in ${column.name}, unless you pick another Column.`,
      onClick: Message.ClickedMakeDefaultColumn({ columnId: column.id }),
      isDisabled:
        isSavingDefaultColumn(context) || context.isAnotherColumnDeleting,
      className: styles.textButton,
    },
    h,
  )
}

const rowActionsView = (context: RowContext, h: HtmlBuilder<Message>): Html => {
  const { column } = context.boardColumn

  return h.div(
    [h.Class(styles.rowActions)],
    [
      moveButtonView(context, 'Left', h),
      moveButtonView(context, 'Right', h),
      context.isDefault ? h.empty : makeDefaultButtonView(context, h),
      smallButton(
        {
          label: 'Rename',
          ariaLabel: `Rename ${column.name}`,
          onClick: Message.ClickedRenameColumn({ columnId: column.id }),
          isDisabled: context.isAnotherColumnDeleting,
          className: styles.textButton,
        },
        h,
      ),
      smallButton(
        {
          label: 'Delete',
          ariaLabel: `Delete ${column.name}`,
          onClick: Message.ClickedDeleteColumn({ columnId: column.id }),
          isDisabled:
            context.isAnotherColumnDeleting || isSavingDefaultColumn(context),
          className: styles.deleteButton,
        },
        h,
      ),
    ],
  )
}

// RENAME

const renameFormView = (
  renaming: typeof ColumnAction.Renaming.Type,
  boardColumn: BoardColumn,
  h: HtmlBuilder<Message>,
): Html =>
  h.form(
    [
      h.Class(styles.rowForm),
      h.AriaLabel(`Rename ${boardColumn.column.name}`),
      h.OnSubmit(Message.SubmittedRenameColumn()),
    ],
    [
      Submission.match(renaming.submission, {
        Failed: ({ error }) =>
          formErrorView(
            `The Column could not be renamed. ${submissionErrorText(error, errorTexts)}`,
            h,
          ),
        Idle: () => h.empty,
        Submitting: () => h.empty,
      }),
      textFieldView(
        {
          id: RENAME_INPUT_ID,
          label: 'New name',
          type: 'text',
          autocomplete: 'off',
          value: renaming.name,
          onInput: value => Message.UpdatedColumnName({ value }),
          onEscape: Message.CancelledRenameColumn(),
        },
        h,
      ),
      h.div(
        [h.Class(styles.formActions)],
        [
          Button.view(
            {
              onClick: Message.CancelledRenameColumn(),
              isDisabled: isSubmitting(renaming.submission),
              toView: attributes =>
                h.button(
                  [...attributes.button, h.Class(formStyles.secondaryButton)],
                  ['Cancel'],
                ),
            },
            h,
          ),
          submitButtonView(
            isSubmitting(renaming.submission) ? 'Saving…' : 'Save',
            !canSubmitRename(renaming),
            h,
          ),
        ],
      ),
    ],
  )

// DELETE

const destinationText = (
  destination: TaskDestination,
  sortedBoardColumns: ReadonlyArray<BoardColumn>,
): string =>
  TaskDestination.match(destination, {
    OffBoard: () =>
      'They will leave this Board. They are not deleted, but they will not be on any Board.',
    Column: ({ columnId }) =>
      Option.match(
        Array.findFirst(
          sortedBoardColumns,
          ({ column }) => column.id === columnId,
        ),
        {
          onNone: () => '',
          onSome: ({ column }) => `They will be moved to ${column.name} first.`,
        },
      ),
  })

const destinationSelectView = (
  boardColumn: BoardColumn,
  destination: TaskDestination,
  sortedBoardColumns: ReadonlyArray<BoardColumn>,
  isDisabled: boolean,
  h: HtmlBuilder<Message>,
): Html =>
  Select.view(
    {
      id: DESTINATION_SELECT_ID,
      name: DESTINATION_SELECT_ID,
      value: destinationValue(destination),
      isDisabled,
      onChange: value =>
        Message.SelectedTaskDestination({
          destination: destinationOfValue(value),
        }),
      toView: attributes =>
        h.div(
          [h.Class(formStyles.field)],
          [
            h.label(
              [...attributes.label, h.Class(formStyles.label)],
              [`Move its ${taskCountText(boardColumn.tasks)} to`],
            ),
            h.select(
              [...attributes.select, h.Class(formStyles.input)],
              [
                ...Array.map(
                  Array.filter(
                    sortedBoardColumns,
                    ({ column }) => column.id !== boardColumn.column.id,
                  ),
                  ({ column }) =>
                    h.keyed('option')(
                      column.id,
                      [h.Value(column.id)],
                      [column.name],
                    ),
                ),
                h.keyed('option')(
                  OFF_BOARD_VALUE,
                  [h.Value(OFF_BOARD_VALUE)],
                  ['Leave the Board'],
                ),
              ],
            ),
          ],
        ),
    },
    h,
  )

const deleteConfirmationView = (
  boardColumn: BoardColumn,
  destination: TaskDestination,
  sortedBoardColumns: ReadonlyArray<BoardColumn>,
  isDeleting: boolean,
  isWaiting: boolean,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [
      h.Class(styles.rowForm),
      h.Role('group'),
      h.AriaLabel(`Delete ${boardColumn.column.name}`),
    ],
    [
      h.p(
        [h.Class(styles.confirmationText)],
        [`Delete "${boardColumn.column.name}"?`],
      ),
      ...Array.match(boardColumn.tasks, {
        onEmpty: () => [
          h.p([h.Class(styles.confirmationText)], ['It has no Tasks.']),
        ],
        onNonEmpty: () => [
          destinationSelectView(
            boardColumn,
            destination,
            sortedBoardColumns,
            isDeleting,
            h,
          ),
          h.p(
            [h.Class(styles.confirmationHint)],
            [destinationText(destination, sortedBoardColumns)],
          ),
        ],
      }),
      h.div(
        [h.Class(styles.formActions)],
        [
          Button.view(
            {
              onClick: Message.ClickedCancelDeleteColumn(),
              isDisabled: isDeleting,
              toView: attributes =>
                h.button(
                  [
                    ...attributes.button,
                    h.Id(CANCEL_DELETE_COLUMN_ID),
                    h.Class(formStyles.secondaryButton),
                  ],
                  ['Cancel'],
                ),
            },
            h,
          ),
          Button.view(
            {
              onClick: Message.ClickedConfirmDeleteColumn(),
              isDisabled: isDeleting || isWaiting,
              toView: attributes =>
                h.button(
                  [...attributes.button, h.Class(styles.confirmDeleteButton)],
                  [isDeleting ? 'Deleting…' : 'Delete Column'],
                ),
            },
            h,
          ),
        ],
      ),
    ],
  )

// COLUMN ROW

const rowBodyView = (
  columnAction: ColumnAction,
  context: RowContext,
  h: HtmlBuilder<Message>,
): Html => {
  const { boardColumn, sortedBoardColumns } = context
  const isThisColumn = Option.contains(
    actionColumnId(columnAction),
    boardColumn.column.id,
  )

  if (!isThisColumn) {
    return rowActionsView(context, h)
  }
  return ColumnAction.match(columnAction, {
    Idle: () => rowActionsView(context, h),
    Renaming: renaming => renameFormView(renaming, boardColumn, h),
    ConfirmingDelete: ({ destination }) =>
      deleteConfirmationView(
        boardColumn,
        destination,
        sortedBoardColumns,
        false,
        isSavingDefaultColumn(context),
        h,
      ),
    Deleting: ({ destination }) =>
      deleteConfirmationView(
        boardColumn,
        destination,
        sortedBoardColumns,
        true,
        false,
        h,
      ),
  })
}

const columnRowView = (
  model: Model,
  context: RowContext,
  h: HtmlBuilder<Message>,
): Html =>
  h.keyed('li')(
    context.boardColumn.column.id,
    [h.Class(styles.columnRow)],
    [
      h.div(
        [h.Class(styles.columnSummary)],
        [
          h.span(
            [h.Class(styles.columnName)],
            [context.boardColumn.column.name],
          ),
          h.span(
            [h.Class(styles.taskCount)],
            [taskCountText(context.boardColumn.tasks)],
          ),
          context.isDefault
            ? h.span([h.Class(styles.defaultMark)], ['Default'])
            : h.empty,
        ],
      ),
      rowBodyView(model.columnAction, context, h),
    ],
  )

const columnsSectionView = (
  model: Model,
  board: Board,
  boardColumns: ReadonlyArray<BoardColumn>,
  h: HtmlBuilder<Message>,
): Html => {
  const isAColumnDeleting = model.columnAction._tag === 'Deleting'
  const maybeDefaultColumn = defaultColumn(board, boardColumns)

  return h.section(
    [h.Class(styles.section), h.AriaLabelledBy('columns-heading')],
    [
      h.h2(
        [h.Id('columns-heading'), h.Class(styles.sectionTitle)],
        ['Columns'],
      ),
      h.p(
        [h.Class(styles.sectionHint)],
        [
          'Columns appear on the Board from left to right in this order. New Tasks start in the Default Column unless you pick another.',
        ],
      ),
      Array.match(Array.sort(boardColumns, byPosition), {
        onEmpty: () => statusView('This Board has no Columns yet.', h),
        onNonEmpty: sortedBoardColumns =>
          h.ol(
            [h.Class(styles.columnList), h.AriaLabel('Columns')],
            Array.map(sortedBoardColumns, (boardColumn, index) =>
              columnRowView(
                model,
                {
                  boardColumn,
                  sortedBoardColumns,
                  index,
                  isDefault: Option.exists(
                    maybeDefaultColumn,
                    ({ column }) => column.id === boardColumn.column.id,
                  ),
                  columnOrder: model.columnOrder,
                  defaultColumnChange: model.defaultColumnChange,
                  isAnotherColumnDeleting:
                    isAColumnDeleting &&
                    !Option.contains(
                      actionColumnId(model.columnAction),
                      boardColumn.column.id,
                    ),
                },
                h,
              ),
            ),
          ),
      }),
      h.div(
        [h.Class(styles.newColumn)],
        [
          h.submodel({
            slotId: 'new-column',
            model: model.newColumn,
            view: NewColumn.view,
            toParentMessage: message =>
              Message.GotNewColumnMessage({ message }),
          }),
        ],
      ),
    ],
  )
}

// BOARD CONFIG

const failedChangeText = (failedChange: FailedChange): string =>
  FailedChange.match(failedChange, {
    Reorder: () =>
      'The new order could not be saved. The Columns below are in the order that was saved.',
    MakeDefault: ({ columnName }) =>
      `${columnName} could not be made the Default Column. The Columns below show what was saved.`,
    Delete: ({ columnName }) =>
      `${columnName} could not be deleted. The Columns below show what was saved, so some of its Tasks may already have moved.`,
  })

const failedChangeView = (
  failedChange: FailedChange,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(styles.failedChange), h.Role('alert')],
    [
      h.p([h.Class(styles.failedChangeText)], [failedChangeText(failedChange)]),
      Button.view(
        {
          onClick: Message.ClickedDismissFailedChange(),
          toView: attributes =>
            h.button(
              [...attributes.button, h.Class(formStyles.secondaryButton)],
              ['Dismiss'],
            ),
        },
        h,
      ),
    ],
  )

const loadedView = (
  model: Model,
  board: Board,
  boardColumns: ReadonlyArray<BoardColumn>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [],
    [
      h.a(
        [
          h.Href(
            boardRouter({ boardId: board.id, layout: DEFAULT_BOARD_LAYOUT }),
          ),
          h.Class(styles.backLink),
        ],
        [`← Back to ${board.name}`],
      ),
      h.header(
        [h.Class(styles.header)],
        [
          h.h1([h.Class(styles.title)], ['Config']),
          h.p([h.Class(styles.boardName)], [board.name]),
        ],
      ),
      columnsSectionView(model, board, boardColumns, h),
    ],
  )

const boardFailedView = (error: ApiError, h: HtmlBuilder<Message>): Html =>
  loadFailedView(
    error,
    {
      notFoundText: 'This Board does not exist.',
      failedText: 'The Board config could not be loaded.',
      onRetry: Message.ClickedRetryFetchBoard(),
    },
    h,
  )

export const view = Submodel.defineView<Model, Message>((model, h) =>
  h.section(
    [],
    [
      Option.match(model.maybeFailedChange, {
        onNone: () => h.empty,
        onSome: failedChange => failedChangeView(failedChange, h),
      }),
      AsyncData.matchDataSplitEmpty(model.boardDetail.data, {
        onIdle: () => h.empty,
        onLoading: () =>
          loadingView(model.boardDetail, 'Loading Board config…', h),
        onFailure: error => boardFailedView(error, h),
        onData: ({ board, boardColumns }) =>
          loadedView(model, board, boardColumns, h),
      }),
    ],
  ),
)
