import { Effect, Schema } from 'effect'
import { Command, Dom } from 'foldkit'

import {
  authorizedApi,
  catchApiError,
  failWithApiError,
} from '../../../api/client'
import { ColumnPosition } from '../../../domain/board'
import { Message } from './message'
import {
  CANCEL_DELETE_COLUMN_ID,
  RENAME_INPUT_ID,
  TaskDestination,
} from './model'

/** Stays under the browser's limit of parallel requests to one host. */
const REQUEST_CONCURRENCY = 4

export const SaveColumnOrder = Command.define('SaveColumnOrder', {
  args: {
    boardId: Schema.String,
    columnPositions: Schema.Array(ColumnPosition),
  },
  messages: [Message.SucceededSaveColumnOrder, Message.FailedSaveColumnOrder],
  execute: ({ boardId, columnPositions }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
      yield* Effect.forEach(
        columnPositions,
        ({ columnId, position }) =>
          api
            .updateColumn(boardId, columnId, { payload: { position } })
            .pipe(Effect.catch(failWithApiError)),
        { concurrency: REQUEST_CONCURRENCY, discard: true },
      )
      return Message.SucceededSaveColumnOrder()
    }).pipe(catchApiError(error => Message.FailedSaveColumnOrder({ error }))),
})

export const MakeDefaultColumn = Command.define('MakeDefaultColumn', {
  args: { boardId: Schema.String, columnId: Schema.String },
  messages: [
    Message.SucceededMakeDefaultColumn,
    Message.FailedMakeDefaultColumn,
  ],
  execute: ({ boardId, columnId }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
      const board = yield* api.updateBoard(boardId, {
        payload: { default_column_id: columnId },
      })
      return Message.SucceededMakeDefaultColumn({ board })
    }).pipe(
      catchApiError(error =>
        Message.FailedMakeDefaultColumn({ columnId, error }),
      ),
    ),
})

export const RenameColumn = Command.define('RenameColumn', {
  args: {
    boardId: Schema.String,
    columnId: Schema.String,
    name: Schema.String,
  },
  messages: [Message.SucceededRenameColumn, Message.FailedRenameColumn],
  execute: ({ boardId, columnId, name }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
      const column = yield* api.updateColumn(boardId, columnId, {
        payload: { name },
      })
      return Message.SucceededRenameColumn({ column })
    }).pipe(
      catchApiError(error => Message.FailedRenameColumn({ columnId, error })),
    ),
})

/**
 * Moves a Column's Tasks to the chosen destination, then deletes the Column.
 * Tasks that leave the Board need no request: the API takes them off the
 * Board when their Column is deleted.
 *
 * The Moves go one at a time, top Task first: each Task goes to the bottom of
 * the destination, so sending them in parallel would shuffle their order.
 */
export const DeleteColumn = Command.define('DeleteColumn', {
  args: {
    boardId: Schema.String,
    columnId: Schema.String,
    taskIds: Schema.Array(Schema.String),
    destination: TaskDestination,
  },
  messages: [Message.SucceededDeleteColumn, Message.FailedDeleteColumn],
  execute: ({ boardId, columnId, taskIds, destination }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
      yield* TaskDestination.match(destination, {
        OffBoard: () => Effect.void,
        Column: ({ columnId: toColumnId }) =>
          Effect.forEach(
            taskIds,
            taskId =>
              api
                .moveTaskToColumn(taskId, {
                  payload: { column_id: toColumnId },
                })
                .pipe(Effect.catch(failWithApiError)),
            { discard: true },
          ),
      })
      yield* api
        .deleteColumn(boardId, columnId, undefined)
        .pipe(Effect.catch(failWithApiError))
      return Message.SucceededDeleteColumn({ columnId, destination })
    }).pipe(
      catchApiError(error => Message.FailedDeleteColumn({ columnId, error })),
    ),
})

export const FocusCancelDeleteColumn = Command.define(
  'FocusCancelDeleteColumn',
  {
    messages: [Message.CompletedFocusCancelDeleteColumn],
    execute: Dom.focus(`#${CANCEL_DELETE_COLUMN_ID}`).pipe(
      Effect.ignore,
      Effect.as(Message.CompletedFocusCancelDeleteColumn()),
    ),
  },
)

export const FocusRenameInput = Command.define('FocusRenameInput', {
  messages: [Message.CompletedFocusRenameInput],
  execute: Dom.focus(`#${RENAME_INPUT_ID}`).pipe(
    Effect.ignore,
    Effect.as(Message.CompletedFocusRenameInput()),
  ),
})
