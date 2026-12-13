import { Effect, Schema, String } from 'effect'
import { Command } from 'foldkit'

import { authorizedApi, catchApiError } from '../../../api/client'
import { Message } from './message'

/** An empty description is sent as none. */
export const CreateBoard = Command.define('CreateBoard', {
  args: { name: Schema.String, description: Schema.String },
  messages: [Message.SucceededCreateBoard, Message.FailedCreateBoard],
  execute: ({ name, description }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
      const board = yield* api.createBoard({
        payload: {
          name,
          description: String.isEmpty(description) ? null : description,
        },
      })
      return Message.SucceededCreateBoard({ board })
    }).pipe(catchApiError(error => Message.FailedCreateBoard({ error }))),
})
