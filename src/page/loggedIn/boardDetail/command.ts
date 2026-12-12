import { Effect, Schema } from 'effect'
import { Command } from 'foldkit'

import { fetchBoardWithColumns } from '../../../api/board'
import { catchApiError } from '../../../api/client'
import { AccessToken } from '../../../domain/session'
import { Message } from './message'

export const FetchBoard = Command.define('FetchBoard', {
  args: { token: AccessToken, boardId: Schema.String },
  messages: [Message.SucceededFetchBoard, Message.FailedFetchBoard],
  execute: ({ token, boardId }) =>
    fetchBoardWithColumns(token, boardId).pipe(
      Effect.map(({ board, boardColumns }) =>
        Message.SucceededFetchBoard({ board, boardColumns }),
      ),
      catchApiError(error => Message.FailedFetchBoard({ boardId, error })),
    ),
})
