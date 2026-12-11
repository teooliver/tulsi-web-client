import { Effect, Schema } from 'effect'
import { Command } from 'foldkit'
import { pushUrl } from 'foldkit/navigation'

import { authorizedApi, toApiError } from '../../../api/client'
import { AccessToken } from '../../../domain/session'
import { boardTaskRouter } from '../../../route'
import { Message } from './message'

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
      const api = yield* authorizedApi(token)
      const task = yield* api.moveTaskToColumn(taskId, {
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

/** Opens a Task over its Board, with its Task Reference in the URL. */
export const NavigateToBoardTask = Command.define('NavigateToBoardTask', {
  args: { boardId: Schema.String, reference: Schema.String },
  messages: [Message.CompletedNavigateToBoardTask],
  execute: ({ boardId, reference }) =>
    pushUrl(boardTaskRouter({ boardId, taskIdOrReference: reference })).pipe(
      Effect.as(Message.CompletedNavigateToBoardTask()),
    ),
})
