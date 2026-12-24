import { Effect, Schema } from 'effect'
import { Command, Dom } from 'foldkit'

import { authorizedApi, catchApiError } from '../../../../api/client'
import { Estimate } from '../../../../api/generated'
import { Message } from './message'
import { NEW_TASK_BUTTON_ID } from './model'

export const CreateTask = Command.define('CreateTask', {
  args: {
    columnId: Schema.String,
    title: Schema.String,
    description: Schema.NullOr(Schema.String),
    projectId: Schema.String,
    estimate: Schema.NullOr(Estimate),
  },
  messages: [Message.SucceededCreateTask, Message.FailedCreateTask],
  execute: ({ columnId, title, description, projectId, estimate }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
      const task = yield* api.createTask({
        payload: {
          title,
          description,
          column_id: columnId,
          project_id: projectId,
          estimate,
        },
      })
      return Message.SucceededCreateTask({ columnId, task })
    }).pipe(catchApiError(error => Message.FailedCreateTask({ error }))),
})

export const FetchProjects = Command.define('FetchProjects', {
  messages: [Message.SucceededFetchProjects, Message.FailedFetchProjects],
  execute: Effect.gen(function* () {
    const api = yield* authorizedApi
    const projects = yield* api.listProjects(undefined)
    return Message.SucceededFetchProjects({ projects })
  }).pipe(catchApiError(error => Message.FailedFetchProjects({ error }))),
})

/**
 * Focuses the "New Task" button before the drawer opens. The drawer gives
 * focus back to whatever had it when it opened, and a click does not focus a
 * button in every browser, nor does the `n` shortcut.
 */
export const FocusNewTaskButton = Command.define('FocusNewTaskButton', {
  args: { columnId: Schema.String },
  messages: [Message.CompletedFocusNewTaskButton],
  execute: ({ columnId }) =>
    Dom.focus(`#${NEW_TASK_BUTTON_ID}`).pipe(
      Effect.ignore,
      Effect.as(Message.CompletedFocusNewTaskButton({ columnId })),
    ),
})
