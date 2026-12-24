import { Effect, Option, Schema } from 'effect'
import { Command } from 'foldkit'
import { pushUrl } from 'foldkit/navigation'

import { authorizedApi, catchApiError, toApiError } from '../../../api/client'
import { BoardLayout } from '../../../domain/boardLayout'
import { boardTaskRouter } from '../../../route'
import { Message } from './message'

/**
 * Asks the API to put a Task into a Column directly above another Task, or at
 * the bottom without one. Within the Task's own Column this changes only its
 * Position; into another Column it is a Move.
 */
export const MoveTask = Command.define('MoveTask', {
  args: {
    taskId: Schema.String,
    fromColumnId: Schema.String,
    fromIndex: Schema.Number,
    toColumnId: Schema.String,
    maybeBeforeTaskId: Schema.Option(Schema.String),
  },
  messages: [Message.SucceededMoveTask, Message.FailedMoveTask],
  execute: ({
    taskId,
    fromColumnId,
    fromIndex,
    toColumnId,
    maybeBeforeTaskId,
  }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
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

/** Fetches every User, to name the Assignees of the Board's Tasks. */
export const FetchUsers = Command.define('FetchUsers', {
  messages: [Message.SucceededFetchUsers, Message.FailedFetchUsers],
  execute: Effect.gen(function* () {
    const api = yield* authorizedApi
    const users = yield* api.listUsers(undefined)
    return Message.SucceededFetchUsers({ users })
  }).pipe(catchApiError(error => Message.FailedFetchUsers({ error }))),
})

/** Opens a Task over its Board, keeping the Board's layout, with its Task Reference in the URL. */
export const NavigateToBoardTask = Command.define('NavigateToBoardTask', {
  args: {
    boardId: Schema.String,
    reference: Schema.String,
    layout: BoardLayout,
  },
  messages: [Message.CompletedNavigateToBoardTask],
  execute: ({ boardId, reference, layout }) =>
    pushUrl(
      boardTaskRouter({ boardId, taskIdOrReference: reference, layout }),
    ).pipe(Effect.as(Message.CompletedNavigateToBoardTask())),
})
