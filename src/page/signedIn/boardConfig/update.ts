import { Array, Match, Option, String } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api, type ApiError } from '../../../api/client'
import { type Board, type Column } from '../../../api/generated'
import {
  BoardColumn,
  type ColumnDirection,
  changedPositions,
  findBoardColumn,
  moveColumn,
  moveColumnTasks,
  neighbourColumn,
  nextColumnPosition,
} from '../../../domain/board'
import { type AccessToken } from '../../../domain/session'
import { Submission, isSubmitting } from '../../../ui/submission'
import { BoardDetail } from '../board'
import {
  DeleteColumn,
  FetchBoardConfig,
  FocusCancelDeleteColumn,
  FocusRenameInput,
  RenameColumn,
  SaveColumnOrder,
} from './command'
import { Message, OutMessage } from './message'
import {
  ColumnAction,
  ColumnOrder,
  FailedChange,
  type Model,
  TaskDestination,
} from './model'
import * as NewColumn from './newColumn'

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>
type LoadReturn = Update.Return<Model, Message, Api>
type LoadedBoard = Readonly<{
  board: Board
  boardColumns: ReadonlyArray<BoardColumn>
}>
type Renaming = typeof ColumnAction.Renaming.Type

// LOAD

/** Starts showing a Board's config: fetches its Columns and their Tasks. */
export const load = (
  model: Model,
  boardId: string,
  token: AccessToken,
): LoadReturn => ({
  model: modifyFields(model, {
    boardDetail: () => BoardDetail.Loading({ boardId }),
    newColumn: () => NewColumn.init(),
    columnAction: () => ColumnAction.Idle(),
    columnOrder: () => ColumnOrder.Saved(),
    maybeFailedChange: () => Option.none(),
  }),
  commands: [FetchBoardConfig({ token, boardId })],
})

/** Fetches the Columns again after a change failed part way, and says so. */
const reloadAfter = (
  model: Model,
  failedChange: FailedChange,
  token: AccessToken,
): LoadReturn =>
  Option.match(loadedBoard(model), {
    onNone: () => ({ model }),
    onSome: ({ board }) =>
      Update.combine(model, [
        stepModel => load(stepModel, board.id, token),
        stepModel => ({
          model: modifyFields(stepModel, {
            maybeFailedChange: () => Option.some(failedChange),
          }),
        }),
      ]),
  })

const isLoadingBoard = (model: Model, boardId: string): boolean =>
  model.boardDetail._tag === 'Loading' && model.boardDetail.boardId === boardId

const loadedBoard = (model: Model): Option.Option<LoadedBoard> =>
  Match.value(model.boardDetail).pipe(
    Match.withReturnType<Option.Option<LoadedBoard>>(),
    Match.tag('Loaded', ({ board, boardColumns }) =>
      Option.some({ board, boardColumns }),
    ),
    Match.orElse(() => Option.none()),
  )

const findColumn = (
  model: Model,
  columnId: string,
): Option.Option<BoardColumn> =>
  Option.flatMap(loadedBoard(model), ({ boardColumns }) =>
    findBoardColumn(boardColumns, columnId),
  )

// COLUMNS

const withBoardColumns = (
  model: Model,
  toNextBoardColumns: (
    boardColumns: ReadonlyArray<BoardColumn>,
  ) => ReadonlyArray<BoardColumn>,
): Model =>
  Match.value(model.boardDetail).pipe(
    Match.withReturnType<Model>(),
    Match.tag('Loaded', ({ board, boardColumns }) =>
      modifyFields(model, {
        boardDetail: () =>
          BoardDetail.Loaded({
            board,
            boardColumns: toNextBoardColumns(boardColumns),
          }),
      }),
    ),
    Match.orElse(() => model),
  )

/** A created Column joins the end of its Board, if that Board is shown. */
const addCreatedColumn = (model: Model, column: Column): Model =>
  Match.value(model.boardDetail).pipe(
    Match.withReturnType<Model>(),
    Match.tag('Loaded', ({ board }) =>
      board.id === column.board_id
        ? withBoardColumns(model, boardColumns =>
            Array.append(boardColumns, BoardColumn.make({ column, tasks: [] })),
          )
        : model,
    ),
    Match.orElse(() => model),
  )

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
  token: AccessToken,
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
            token,
            boardId: board.id,
            columnPositions: changedPositions(boardColumns, movedColumns),
          }),
        ],
      }),
    },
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

export const canSubmitRename = (renaming: Renaming): boolean =>
  String.isNonEmpty(String.trim(renaming.name)) &&
  !isSubmitting(renaming.submission)

const submitRename = (
  model: Model,
  renaming: Renaming,
  token: AccessToken,
): UpdateReturn => {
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
          token,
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

const confirmDelete = (model: Model, token: AccessToken): UpdateReturn =>
  Match.value(model.columnAction).pipe(
    Match.withReturnType<UpdateReturn>(),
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
                token,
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
      ExpiredSession: () => stepModel => ({ model: stepModel }),
    }),
    toParentOutMessage: NewColumn.OutMessage.match<OutMessage | undefined>({
      CreatedColumn: () => undefined,
      ExpiredSession: () => OutMessage.ExpiredSession(),
    }),
  })

/** A 401 from any authorized request ends the Session. */
const handleApiError = (
  model: Model,
  error: ApiError,
  onOtherError: () => UpdateReturn,
): UpdateReturn =>
  Match.value(error).pipe(
    Match.withReturnType<UpdateReturn>(),
    Match.tag('Unauthorized', () => ({
      model,
      outMessage: OutMessage.ExpiredSession(),
    })),
    Match.orElse(onOtherError),
  )

// UPDATE

export const update = (model: Model, message: Message, token: AccessToken) =>
  Message.match<UpdateReturn>(message, {
    ClickedRetryFetchBoard: () =>
      Match.value(model.boardDetail).pipe(
        Match.withReturnType<UpdateReturn>(),
        Match.tag('Failed', ({ boardId }) => load(model, boardId, token)),
        Match.orElse(() => ({ model })),
      ),

    SucceededFetchBoard: ({ board, boardColumns }) =>
      isLoadingBoard(model, board.id)
        ? {
            model: modifyFields(model, {
              boardDetail: () => BoardDetail.Loaded({ board, boardColumns }),
            }),
          }
        : { model },

    FailedFetchBoard: ({ boardId, error }) =>
      handleApiError(model, error, () =>
        isLoadingBoard(model, boardId)
          ? {
              model: modifyFields(model, {
                boardDetail: () => BoardDetail.Failed({ boardId, error }),
              }),
            }
          : { model },
      ),

    GotNewColumnMessage: ({ message }) =>
      Option.match(loadedBoard(model), {
        onNone: () => ({ model }),
        onSome: ({ board, boardColumns }) =>
          foldNewColumn({
            token,
            boardId: board.id,
            position: nextColumnPosition(boardColumns),
          })(model, message),
      }),

    ClickedDismissFailedChange: () => ({
      model: modifyFields(model, { maybeFailedChange: () => Option.none() }),
    }),

    ClickedMoveColumn: ({ columnId, direction }) =>
      moveColumnTo(model, columnId, direction, token),

    SucceededSaveColumnOrder: () => ({
      model: modifyFields(model, { columnOrder: () => ColumnOrder.Saved() }),
    }),

    FailedSaveColumnOrder: ({ error }) =>
      handleApiError(model, error, () =>
        reloadAfter(model, FailedChange.Reorder(), token),
      ),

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
      withRenaming(model, renaming => submitRename(model, renaming, token)),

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
      handleApiError(model, error, () =>
        withRenaming(model, renaming =>
          renaming.columnId === columnId && isSubmitting(renaming.submission)
            ? {
                model: modifyFields(model, {
                  columnAction: () =>
                    modifyFields(renaming, {
                      submission: () => Submission.Failed({ error }),
                    }),
                }),
              }
            : { model },
        ),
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

    ClickedConfirmDeleteColumn: () => confirmDelete(model, token),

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

    FailedDeleteColumn: ({ columnId, error }) =>
      handleApiError(model, error, () => {
        const columnName = Option.match(findColumn(model, columnId), {
          onNone: () => 'The Column',
          onSome: ({ column }) => `"${column.name}"`,
        })
        return reloadAfter(model, FailedChange.Delete({ columnName }), token)
      }),
  })
