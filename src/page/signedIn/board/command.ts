import { Effect, Schema } from 'effect'
import { Command } from 'foldkit'
import { pushUrl } from 'foldkit/navigation'

import { Api, toApiError } from '../../../api/client'
import { BoardColumn } from '../../../domain/board'
import { AccessToken } from '../../../domain/session'
import { boardTaskRouter } from '../../../route'
import { Message } from './message'

/** Stays under the browser's limit of parallel requests to one host. */
const COLUMN_TASKS_CONCURRENCY = 4

export const FetchBoard = Command.define('FetchBoard', {
  args: { token: AccessToken, boardId: Schema.String },
  messages: [Message.SucceededFetchBoard, Message.FailedFetchBoard],
  execute: ({ token, boardId }) =>
    Effect.gen(function* () {
      const api = yield* Api
      const authorizedApi = api.authorized(token)
      const [board, columns] = yield* Effect.all(
        [
          authorizedApi.getBoard(boardId, undefined),
          authorizedApi.listBoardColumns(boardId, undefined),
        ],
        { concurrency: 'unbounded' },
      )
      const boardColumns = yield* Effect.forEach(
        columns,
        column =>
          authorizedApi
            .listColumnTasks(boardId, column.id, undefined)
            .pipe(Effect.map(tasks => BoardColumn.make({ column, tasks }))),
        { concurrency: COLUMN_TASKS_CONCURRENCY },
      )
      return Message.SucceededFetchBoard({ board, boardColumns })
    }).pipe(
      Effect.catch(error =>
        Effect.map(toApiError(error), apiError =>
          Message.FailedFetchBoard({ boardId, error: apiError }),
        ),
      ),
    ),
})

export const MoveTask = Command.define('MoveTask', {
  args: {
    token: AccessToken,
    taskId: Schema.String,
    fromColumnId: Schema.String,
    fromIndex: Schema.Number,
    toColumnId: Schema.String,
  },
  messages: [Message.SucceededMoveTask, Message.FailedMoveTask],
  execute: ({ token, taskId, fromColumnId, fromIndex, toColumnId }) =>
    Effect.gen(function* () {
      const api = yield* Api
      const task = yield* api.authorized(token).moveTaskToColumn(taskId, {
        payload: { column_id: toColumnId },
      })
      return Message.SucceededMoveTask({ task })
    }).pipe(
      Effect.catch(error =>
        Effect.map(toApiError(error), apiError =>
          Message.FailedMoveTask({
            taskId,
            fromColumnId,
            fromIndex,
            error: apiError,
          }),
        ),
      ),
    ),
})

export const NavigateToBoardTask = Command.define('NavigateToBoardTask', {
  args: { boardId: Schema.String, taskId: Schema.String },
  messages: [Message.CompletedNavigateToBoardTask],
  execute: ({ boardId, taskId }) =>
    pushUrl(boardTaskRouter({ boardId, taskId })).pipe(
      Effect.as(Message.CompletedNavigateToBoardTask()),
    ),
})
