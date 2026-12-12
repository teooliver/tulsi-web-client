import { Effect, Schema } from 'effect'
import { Command, Dom } from 'foldkit'

import { authorizedApi, catchApiError } from '../../../../api/client'
import { Message } from './message'
import { NAME_INPUT_ID } from './model'

export const CreateColumn = Command.define('CreateColumn', {
  args: {
    boardId: Schema.String,
    name: Schema.String,
    position: Schema.Number,
  },
  messages: [Message.SucceededCreateColumn, Message.FailedCreateColumn],
  execute: ({ boardId, name, position }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
      const column = yield* api.createColumn(boardId, {
        payload: { name, position },
      })
      return Message.SucceededCreateColumn({ column })
    }).pipe(catchApiError(error => Message.FailedCreateColumn({ error }))),
})

export const FocusNameInput = Command.define('FocusNameInput', {
  messages: [Message.CompletedFocusNameInput],
  execute: Dom.focus(`#${NAME_INPUT_ID}`).pipe(
    Effect.ignore,
    Effect.as(Message.CompletedFocusNameInput()),
  ),
})
