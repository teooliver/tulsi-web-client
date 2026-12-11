import { Effect, Schema, String } from 'effect'
import { Command } from 'foldkit'

import { authorizedApi, catchApiError } from '../../../api/client'
import { AccessToken } from '../../../domain/session'
import { Message } from './message'

/** An empty description is sent as none. */
export const CreateProject = Command.define('CreateProject', {
  args: {
    token: AccessToken,
    name: Schema.String,
    prefix: Schema.String,
    description: Schema.String,
  },
  messages: [Message.SucceededCreateProject, Message.FailedCreateProject],
  execute: ({ token, name, prefix, description }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi(token)
      const project = yield* api.createProject({
        payload: {
          name,
          prefix,
          description: String.isEmpty(description) ? null : description,
        },
      })
      return Message.SucceededCreateProject({ project })
    }).pipe(catchApiError(error => Message.FailedCreateProject({ error }))),
})
