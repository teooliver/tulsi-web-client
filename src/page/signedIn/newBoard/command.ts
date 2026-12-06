import { Effect, Schema, String } from 'effect'
import { Command } from 'foldkit'

import { Api, toApiError } from '../../../api/client'
import { AccessToken } from '../../../domain/session'
import { Message } from './message'

/** An empty description is sent as none. */
export const CreateBoard = Command.define('CreateBoard', {
  args: { token: AccessToken, name: Schema.String, description: Schema.String },
  messages: [Message.SucceededCreateBoard, Message.FailedCreateBoard],
  execute: ({ token, name, description }) =>
    Effect.gen(function* () {
      const api = yield* Api
      const board = yield* api.authorized(token).createBoard({
        payload: {
          name,
          description: String.isEmpty(description) ? null : description,
        },
      })
      return Message.SucceededCreateBoard({ board })
    }).pipe(
      Effect.catch(error =>
        Effect.map(toApiError(error), apiError =>
          Message.FailedCreateBoard({ error: apiError }),
        ),
      ),
    ),
})
