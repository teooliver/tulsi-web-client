import { Effect, Schema, String } from 'effect'
import { Command } from 'foldkit'

import { Api, toApiError } from '../../../api/client'
import { AccessToken } from '../../../domain/session'
import { Message } from './message'

/** An empty description is sent as none. */
export const CreateProject = Command.define('CreateProject', {
  args: { token: AccessToken, name: Schema.String, description: Schema.String },
  messages: [Message.SucceededCreateProject, Message.FailedCreateProject],
  execute: ({ token, name, description }) =>
    Effect.gen(function* () {
      const api = yield* Api
      const project = yield* api.authorized(token).createProject({
        payload: {
          name,
          description: String.isEmpty(description) ? null : description,
        },
      })
      return Message.SucceededCreateProject({ project })
    }).pipe(
      Effect.catch(error =>
        Effect.map(toApiError(error), apiError =>
          Message.FailedCreateProject({ error: apiError }),
        ),
      ),
    ),
})
