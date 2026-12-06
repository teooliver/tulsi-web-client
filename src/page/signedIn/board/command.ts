import { Effect, Schema } from 'effect'
import { Command } from 'foldkit'
import { pushUrl } from 'foldkit/navigation'

import { fetchBoardWithColumns } from '../../../api/board'
import { Api, toApiError } from '../../../api/client'
import { AccessToken } from '../../../domain/session'
import { boardTaskRouter } from '../../../route'
import { Message } from './message'

export const FetchBoard = Command.define('FetchBoard', {
  args: { token: AccessToken, boardId: Schema.String },
  messages: [Message.SucceededFetchBoard, Message.FailedFetchBoard],
  execute: ({ token, boardId }) =>
    fetchBoardWithColumns(token, boardId).pipe(
      Effect.map(({ board, boardColumns }) =>
        Message.SucceededFetchBoard({ board, boardColumns }),
      ),
      Effect.catch(error =>
        Effect.succeed(Message.FailedFetchBoard({ boardId, error })),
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
