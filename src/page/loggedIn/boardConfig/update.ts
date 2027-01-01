import { Array, Match, Option, String, pipe } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api } from '../../../api/client'
import { type Column } from '../../../api/generated'
import {
  BoardColumn,
  type ColumnDirection,
  changedPositions,
  defaultColumn,
  findBoardColumn,
  moveColumn,
  moveColumnTasks,
  neighbourColumn,
  nextColumnPosition,
} from '../../../domain/board'
import { Submission, isSubmitting, recordFailure } from '../../../ui/submission'
import * as BoardDetail from '../boardDetail'
import {
  DeleteColumn,
  FocusCancelDeleteColumn,
  FocusRenameInput,
  MakeDefaultColumn,
  RenameColumn,
  SaveColumnOrder,
} from './command'
import { Message } from './message'
import {
  ColumnAction,
  ColumnOrder,
  DefaultColumnChange,
  FailedChange,
  type Model,
  TaskDestination,
  canSubmitRename,
} from './model'
import * as NewColumn from './newColumn'

type UpdateReturn = Update.Return<Model, Message, Api>
type LoadReturn = Update.Return<Model, Message, Api>
type Renaming = typeof ColumnAction.Renaming.Type

// LOAD

/** Starts showing a Board's config: fetches its Columns and their Tasks. */
export const load = (model: Model, boardId: string): LoadReturn =>
  Update.foldChildInit(BoardDetail.load(model.boardDetail, boardId), {
    toParentModel: boardDetail =>
      modifyFields(model, {
        boardDetail: () => boardDetail,
        newColumn: () => NewColumn.init(),
        columnAction: () => ColumnAction.Idle(),
        columnOrder: () => ColumnOrder.Saved(),
        defaultColumnChange: () => DefaultColumnChange.Idle(),
        maybeFailedChange: () => Option.none(),
      }),
    toParentMessage: message => Message.GotBoardDetailMessage({ message }),
  })

/** Fetches the Columns again after a change failed part way, and says so. */
const reloadAfter = (model: Model, failedChange: FailedChange): LoadReturn =>
  Option.match(loadedBoard(model), {
    onNone: () => ({ model }),
    onSome: ({ board }) =>
      Update.combine(model, [
        stepModel => load(stepModel, board.id),
        stepModel => ({
          model: modifyFields(stepModel, {
            maybeFailedChange: () => Option.some(failedChange),
          }),
        }),
      ]),
  })

const loadedBoard = (model: Model): Option.Option<BoardDetail.LoadedBoard> =>
  BoardDetail.loadedBoard(model.boardDetail)

const findColumn = (
  model: Model,
  columnId: string,
): Option.Option<BoardColumn> =>
  Option.flatMap(loadedBoard(model), ({ boardColumns }) =>
    findBoardColumn(boardColumns, columnId),
  )

/** How a message about a failed change names a Column. */
const quotedColumnName = (model: Model, columnId: string): string =>
  Option.match(findColumn(model, columnId), {
    onNone: () => 'The Column',
    onSome: ({ column }) => `"${column.name}"`,
  })

// COLUMNS

const withBoardColumns = (
  model: Model,
  toNextBoardColumns: (
    boardColumns: ReadonlyArray<BoardColumn>,
  ) => ReadonlyArray<BoardColumn>,
): Model =>
  modifyFields(model, {
    boardDetail: boardDetail =>
      BoardDetail.withBoardColumns(boardDetail, toNextBoardColumns),
  })

/** A created Column joins the end of its Board, if that Board is shown. */
const addCreatedColumn = (model: Model, column: Column): Model =>
  Option.exists(loadedBoard(model), ({ board }) => board.id === column.board_id)
    ? withBoardColumns(model, boardColumns =>
        Array.append(boardColumns, BoardColumn.make({ column, tasks: [] })),
      )
    : model

/** The Column an action is about. None while no Column is being changed. */
export const actionColumnId = (
  columnAction: ColumnAction,
): Option.Option<string> =>
  Match.value(columnAction).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.tag('Renaming', 'ConfirmingDelete', 'Deleting', ({ columnId }) =>
      Option.some(columnId),
    ),
    Match.orElse(() => Option.none()),
  )

const isActingOn = (
  columnAction: ColumnAction,
  tag: ColumnAction['_tag'],
  columnId: string,
): boolean =>
  columnAction._tag === tag &&
  Option.contains(actionColumnId(columnAction), columnId)

/** Another Column cannot be changed while one is being deleted. */
const isDeletingAColumn = (model: Model): boolean =>
  model.columnAction._tag === 'Deleting'

// REORDER

const moveColumnTo = (
  model: Model,
  columnId: string,
  direction: ColumnDirection,
): UpdateReturn => {
  if (model.columnOrder._tag === 'Saving' || isDeletingAColumn(model)) {
    return { model }
  }

  return Option.match(
    Option.flatMap(loadedBoard(model), ({ board, boardColumns }) =>
      Option.map(
        moveColumn(boardColumns, columnId, direction),
        movedColumns => ({ board, boardColumns, movedColumns }),
      ),
    ),
    {
      onNone: () => ({ model }),
      onSome: ({ board, boardColumns, movedColumns }) => ({
        model: modifyFields(
          withBoardColumns(model, () => movedColumns),
          { columnOrder: () => ColumnOrder.Saving() },
        ),
        commands: [
          SaveColumnOrder({
            boardId: board.id,
            columnPositions: changedPositions(boardColumns, movedColumns),
          }),
        ],
      }),
    },
  )
}

// DEFAULT COLUMN

/** The default can't change again, nor a Column be deleted, until it is saved. */
const isSavingDefaultColumn = (model: Model): boolean =>
  model.defaultColumnChange._tag === 'Saving'

const makeDefaultColumn = (model: Model, columnId: string): UpdateReturn => {
  if (isSavingDefaultColumn(model) || isDeletingAColumn(model)) {
    return { model }
  }

  return pipe(
    loadedBoard(model),
    Option.filter(
      ({ board, boardColumns }) =>
        Option.isSome(findBoardColumn(boardColumns, columnId)) &&
        !Option.exists(
          defaultColumn(board, boardColumns),
          ({ column }) => column.id === columnId,
        ),
    ),
    Option.match({
      onNone: (): UpdateReturn => ({ model }),
      onSome: ({ board }) => ({
        model: modifyFields(model, {
          defaultColumnChange: () => DefaultColumnChange.Saving({ columnId }),
          maybeFailedChange: () => Option.none(),
        }),
        commands: [MakeDefaultColumn({ boardId: board.id, columnId })],
      }),
    }),
  )
}

// RENAME

const withRenaming = (
  model: Model,
  onRenaming: (renaming: Renaming) => UpdateReturn,
): UpdateReturn =>
  Match.value(model.columnAction).pipe(
    Match.withReturnType<UpdateReturn>(),
    Match.tag('Renaming', onRenaming),
    Match.orElse(() => ({ model })),
  )

const submitRename = (model: Model, renaming: Renaming): UpdateReturn => {
  const name = String.trim(renaming.name)
  const isUnchanged = Option.exists(
    findColumn(model, renaming.columnId),
    ({ column }) => column.name === name,
  )

  if (!canSubmitRename(renaming)) {
    return { model }
  }
  if (isUnchanged) {
    return {
      model: modifyFields(model, { columnAction: () => ColumnAction.Idle() }),
    }
  }

  return Option.match(loadedBoard(model), {
    onNone: () => ({ model }),
    onSome: ({ board }) => ({
      model: modifyFields(model, {
        columnAction: () =>
          modifyFields(renaming, {
            submission: () => Submission.Submitting(),
          }),
      }),
      commands: [
        RenameColumn({
          boardId: board.id,
          columnId: renaming.columnId,
          name,
        }),
      ],
    }),
  })
}

const renameColumn = (model: Model, renamedColumn: Column): Model =>
  withBoardColumns(model, boardColumns =>
    Array.map(boardColumns, boardColumn =>
      boardColumn.column.id === renamedColumn.id
        ? modifyFields(boardColumn, {
            column: column =>
              modifyFields(column, { name: () => renamedColumn.name }),
          })
        : boardColumn,
    ),
  )

// DELETE

/** By default a deleted Column's Tasks go to the Column beside it. */
const defaultDestination = (model: Model, columnId: string): TaskDestination =>
  Option.match(
    Option.flatMap(loadedBoard(model), ({ boardColumns }) =>
      neighbourColumn(boardColumns, columnId),
    ),
    {
      onNone: () => TaskDestination.OffBoard(),
      onSome: ({ column }) => TaskDestination.Column({ columnId: column.id }),
    },
  )

const confirmDelete = (model: Model): UpdateReturn =>
  Match.value(model.columnAction).pipe(
    Match.withReturnType<UpdateReturn>(),
    Match.when(
      () => isSavingDefaultColumn(model),
      () => ({ model }),
    ),
    Match.tag('ConfirmingDelete', ({ columnId, destination }) =>
      Option.match(
        Option.all({
          loaded: loadedBoard(model),
          boardColumn: findColumn(model, columnId),
        }),
        {
          onNone: () => ({ model }),
          onSome: ({ loaded, boardColumn }) => ({
            model: modifyFields(model, {
              columnAction: () =>
                ColumnAction.Deleting({ columnId, destination }),
            }),
            commands: [
              DeleteColumn({
                boardId: loaded.board.id,
                columnId,
                taskIds: Array.map(boardColumn.tasks, task => task.id),
                destination,
              }),
            ],
          }),
        },
      ),
    ),
    Match.orElse(() => ({ model })),
  )

const removeDeletedColumn = (
  model: Model,
  columnId: string,
  destination: TaskDestination,
): Model =>
  modifyFields(
    withBoardColumns(model, boardColumns =>
      Array.filter(
        TaskDestination.match(destination, {
          OffBoard: () => boardColumns,
          Column: ({ columnId: toColumnId }) =>
            moveColumnTasks(boardColumns, columnId, toColumnId),
        }),
        boardColumn => boardColumn.column.id !== columnId,
      ),
    ),
    {
      columnAction: columnAction =>
        isActingOn(columnAction, 'Deleting', columnId)
          ? ColumnAction.Idle()
          : columnAction,
    },
  )

// BOARD DETAIL

const boardDetailFold = {
  read: (model: Model) => Option.some(model.boardDetail),
  write: (model: Model, nextBoardDetail: BoardDetail.Model): Model =>
    modifyFields(model, { boardDetail: () => nextBoardDetail }),
  toParentMessage: (message: BoardDetail.Message): Message =>
    Message.GotBoardDetailMessage({ message }),
}

const foldBoardDetail = Update.foldChild({
  update: BoardDetail.update,
  ...boardDetailFold,
})

const retryBoardDetail = Update.foldChildStep({
  update: (boardDetail: BoardDetail.Model) => BoardDetail.retry(boardDetail),
  ...boardDetailFold,
})

// NEW COLUMN

const foldNewColumn = (placement: NewColumn.Placement) =>
  Update.foldChild({
    update: (newColumn: NewColumn.Model, message: NewColumn.Message) =>
      NewColumn.update(newColumn, message, placement),
    read: (model: Model) => Option.some(model.newColumn),
    write: (model, nextNewColumn) =>
      modifyFields(model, { newColumn: () => nextNewColumn }),
    toParentMessage: message => Message.GotNewColumnMessage({ message }),
    foldOutMessage: NewColumn.OutMessage.match<Update.Step<Model, Message>>({
      CreatedColumn:
        ({ column }) =>
        stepModel => ({ model: addCreatedColumn(stepModel, column) }),
    }),
  })

// UPDATE

export const update = (model: Model, message: Message) =>
  Message.match<UpdateReturn>(message, {
    ClickedRetryFetchBoard: () => retryBoardDetail(model),

    GotBoardDetailMessage: ({ message }) => foldBoardDetail(model, message),

    GotNewColumnMessage: ({ message }) =>
      Option.match(loadedBoard(model), {
        onNone: () => ({ model }),
        onSome: ({ board, boardColumns }) =>
          foldNewColumn({
            boardId: board.id,
            position: nextColumnPosition(boardColumns),
          })(model, message),
      }),

    ClickedDismissFailedChange: () => ({
      model: modifyFields(model, { maybeFailedChange: () => Option.none() }),
    }),

    ClickedMoveColumn: ({ columnId, direction }) =>
      moveColumnTo(model, columnId, direction),

    SucceededSaveColumnOrder: () => ({
      model: modifyFields(model, { columnOrder: () => ColumnOrder.Saved() }),
    }),

    FailedSaveColumnOrder: () => reloadAfter(model, FailedChange.Reorder()),

    ClickedMakeDefaultColumn: ({ columnId }) =>
      makeDefaultColumn(model, columnId),

    SucceededMakeDefaultColumn: ({ board: savedBoard }) =>
      Option.exists(
        loadedBoard(model),
        ({ board }) => board.id === savedBoard.id,
      )
        ? {
            model: modifyFields(model, {
              boardDetail: boardDetail =>
                BoardDetail.showSavedBoard(boardDetail, savedBoard),
              defaultColumnChange: () => DefaultColumnChange.Idle(),
            }),
          }
        : { model },

    FailedMakeDefaultColumn: ({ columnId }) =>
      Option.isSome(findColumn(model, columnId))
        ? reloadAfter(
            model,
            FailedChange.MakeDefault({
              columnName: quotedColumnName(model, columnId),
            }),
          )
        : { model },

    ClickedRenameColumn: ({ columnId }) =>
      isDeletingAColumn(model)
        ? { model }
        : Option.match(findColumn(model, columnId), {
            onNone: () => ({ model }),
            onSome: ({ column }) => ({
              model: modifyFields(model, {
                columnAction: () =>
                  ColumnAction.Renaming({
                    columnId,
                    name: column.name,
                    submission: Submission.Idle(),
                  }),
              }),
              commands: [FocusRenameInput()],
            }),
          }),

    UpdatedColumnName: ({ value }) =>
      withRenaming(model, renaming => ({
        model: modifyFields(model, {
          columnAction: () => modifyFields(renaming, { name: () => value }),
        }),
      })),

    SubmittedRenameColumn: () =>
      withRenaming(model, renaming => submitRename(model, renaming)),

    CancelledRenameColumn: () =>
      withRenaming(model, renaming =>
        isSubmitting(renaming.submission)
          ? { model }
          : {
              model: modifyFields(model, {
                columnAction: () => ColumnAction.Idle(),
              }),
            },
      ),

    CompletedFocusRenameInput: () => ({ model }),

    SucceededRenameColumn: ({ column }) => ({
      model: modifyFields(renameColumn(model, column), {
        columnAction: columnAction =>
          isActingOn(columnAction, 'Renaming', column.id)
            ? ColumnAction.Idle()
            : columnAction,
      }),
    }),

    FailedRenameColumn: ({ columnId, error }) =>
      withRenaming(model, renaming =>
        renaming.columnId === columnId
          ? {
              model: modifyFields(model, {
                columnAction: () =>
                  modifyFields(renaming, {
                    submission: submission => recordFailure(submission, error),
                  }),
              }),
            }
          : { model },
      ),

    ClickedDeleteColumn: ({ columnId }) =>
      isDeletingAColumn(model)
        ? { model }
        : {
            model: modifyFields(model, {
              columnAction: () =>
                ColumnAction.ConfirmingDelete({
                  columnId,
                  destination: defaultDestination(model, columnId),
                }),
            }),
            commands: [FocusCancelDeleteColumn()],
          },

    SelectedTaskDestination: ({ destination }) =>
      Match.value(model.columnAction).pipe(
        Match.withReturnType<UpdateReturn>(),
        Match.tag('ConfirmingDelete', confirming => ({
          model: modifyFields(model, {
            columnAction: () =>
              modifyFields(confirming, { destination: () => destination }),
          }),
        })),
        Match.orElse(() => ({ model })),
      ),

    ClickedConfirmDeleteColumn: () => confirmDelete(model),

    ClickedCancelDeleteColumn: () =>
      model.columnAction._tag === 'ConfirmingDelete'
        ? {
            model: modifyFields(model, {
              columnAction: () => ColumnAction.Idle(),
            }),
          }
        : { model },

    CompletedFocusCancelDeleteColumn: () => ({ model }),

    SucceededDeleteColumn: ({ columnId, destination }) => ({
      model: removeDeletedColumn(model, columnId, destination),
    }),

    FailedDeleteColumn: ({ columnId }) =>
      reloadAfter(
        model,
        FailedChange.Delete({ columnName: quotedColumnName(model, columnId) }),
      ),
  })
