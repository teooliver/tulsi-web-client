import { Effect, Schema, String } from 'effect'
import { Command } from 'foldkit'

import { authorizedApi, catchApiError } from '../../../api/client'
import { AccessToken } from '../../../domain/session'
import { Message } from './message'

/** An empty description is sent as none. */
export const CreateBoard = Command.define('CreateBoard', {
  args: { token: AccessToken, name: Schema.String, description: Schema.String },
  messages: [Message.SucceededCreateBoard, Message.FailedCreateBoard],
  execute: ({ token, name, description }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi(token)
      const board = yield* api.createBoard({
        payload: {
          name,
          description: String.isEmpty(description) ? null : description,
        },
      })
      return Message.SucceededCreateBoard({ board })
    }).pipe(catchApiError(error => Message.FailedCreateBoard({ error }))),
})
