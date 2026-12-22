import { Effect, Schema } from 'effect'
import { Command } from 'foldkit'

import { authorizedApi, catchApiError } from '../../../api/client'
import { Message } from './message'

/** Whether a Project has Tasks, which fixes its Prefix. */
export const CheckTasks = Command.define('CheckTasks', {
  args: { projectId: Schema.String },
  messages: [Message.SucceededCheckTasks, Message.FailedCheckTasks],
  execute: ({ projectId }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
      const { total } = yield* api.listProjectTasks(projectId, {
        params: { limit: 1 },
      })
      return Message.SucceededCheckTasks({
        projectId,
        hasTasks: total > 0,
      })
    }).pipe(
      catchApiError(error => Message.FailedCheckTasks({ projectId, error })),
    ),
})

/** The API treats an unchanged Prefix as no change. */
export const UpdateProject = Command.define('UpdateProject', {
  args: {
    projectId: Schema.String,
    name: Schema.String,
    prefix: Schema.String,
    description: Schema.String,
  },
  messages: [Message.SucceededUpdateProject, Message.FailedUpdateProject],
  execute: ({ projectId, name, prefix, description }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
      const project = yield* api.updateProject(projectId, {
        payload: { name, prefix, description },
      })
      return Message.SucceededUpdateProject({ project })
    }).pipe(
      catchApiError(error => Message.FailedUpdateProject({ projectId, error })),
    ),
})

export const DeleteProject = Command.define('DeleteProject', {
  args: { projectId: Schema.String },
  messages: [Message.SucceededDeleteProject, Message.FailedDeleteProject],
  execute: ({ projectId }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
      yield* api.deleteProject(projectId, undefined)
      return Message.SucceededDeleteProject({ projectId })
    }).pipe(
      catchApiError(error => Message.FailedDeleteProject({ projectId, error })),
    ),
})
