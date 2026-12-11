import { Effect, Option, Schema } from 'effect'
import { Command } from 'foldkit'
import { pushUrl } from 'foldkit/navigation'

import { authorizedApi, toApiError } from '../../../api/client'
import { AccessToken } from '../../../domain/session'
import { boardTaskRouter } from '../../../route'
import { Message } from './message'

/**
 * Asks the API to put a Task into a Column directly above another Task, or at
 * the bottom without one. Within the Task's own Column this changes only its
 * Position; into another Column it is a Move.
 */
export const MoveTask = Command.define('MoveTask', {
  args: {
    token: AccessToken,
    taskId: Schema.String,
    fromColumnId: Schema.String,
    fromIndex: Schema.Number,
    toColumnId: Schema.String,
    maybeBeforeTaskId: Schema.Option(Schema.String),
  },
  messages: [Message.SucceededMoveTask, Message.FailedMoveTask],
  execute: ({
    token,
    taskId,
    fromColumnId,
    fromIndex,
    toColumnId,
    maybeBeforeTaskId,
  }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi(token)
      const task = yield* api.moveTaskToColumn(taskId, {
        payload: {
          column_id: toColumnId,
          before_task_id: Option.getOrNull(maybeBeforeTaskId),
        },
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
