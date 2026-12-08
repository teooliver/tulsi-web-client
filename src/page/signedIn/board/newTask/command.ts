import { Effect, Schema } from 'effect'
import { Command, Dom } from 'foldkit'

import { authorizedApi, catchApiError } from '../../../../api/client'
import { AccessToken } from '../../../../domain/session'
import { Message } from './message'
import { TITLE_INPUT_ID, addTaskButtonId } from './model'

export const CreateTask = Command.define('CreateTask', {
  args: {
    token: AccessToken,
    columnId: Schema.String,
    title: Schema.String,
    description: Schema.NullOr(Schema.String),
    projectId: Schema.NullOr(Schema.String),
  },
  messages: [Message.SucceededCreateTask, Message.FailedCreateTask],
  execute: ({ token, columnId, title, description, projectId }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi(token)
      const task = yield* api.createTask({
        payload: {
          title,
          description,
          column_id: columnId,
          project_id: projectId,
        },
      })
      return Message.SucceededCreateTask({ columnId, task })
    }).pipe(
      catchApiError(error => Message.FailedCreateTask({ columnId, error })),
    ),
})

export const FetchProjects = Command.define('FetchProjects', {
  args: { token: AccessToken },
  messages: [Message.SucceededFetchProjects, Message.FailedFetchProjects],
  execute: ({ token }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi(token)
      const projects = yield* api.listProjects(undefined)
      return Message.SucceededFetchProjects({ projects })
    }).pipe(catchApiError(error => Message.FailedFetchProjects({ error }))),
})

export const FocusAddTaskButton = Command.define('FocusAddTaskButton', {
  args: { columnId: Schema.String },
  messages: [Message.CompletedFocusAddTaskButton],
  execute: ({ columnId }) =>
    Dom.focus(`#${addTaskButtonId(columnId)}`).pipe(
      Effect.ignore,
      Effect.as(Message.CompletedFocusAddTaskButton()),
    ),
})

export const FocusTitleInput = Command.define('FocusTitleInput', {
  messages: [Message.CompletedFocusTitleInput],
  execute: Dom.focus(`#${TITLE_INPUT_ID}`).pipe(
    Effect.ignore,
    Effect.as(Message.CompletedFocusTitleInput()),
  ),
})
