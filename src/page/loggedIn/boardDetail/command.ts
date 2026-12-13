import { Effect, Schema } from 'effect'
import { Command } from 'foldkit'

import { fetchBoardWithColumns } from '../../../api/board'
import { catchApiError } from '../../../api/client'
import { waitBeforeLoadingNotice } from '../../../ui/remoteData'
import { Message } from './message'

export const FetchBoard = Command.define('FetchBoard', {
  args: { boardId: Schema.String },
  messages: [Message.SucceededFetchBoard, Message.FailedFetchBoard],
  execute: ({ boardId }) =>
    fetchBoardWithColumns(boardId).pipe(
      Effect.map(({ board, boardColumns }) =>
        Message.SucceededFetchBoard({ board, boardColumns }),
      ),
      catchApiError(error => Message.FailedFetchBoard({ boardId, error })),
    ),
})

export const WaitBeforeBoardLoadingNotice = Command.define(
  'WaitBeforeBoardLoadingNotice',
  {
    args: { boardId: Schema.String },
    messages: [Message.CompletedWaitBeforeBoardLoadingNotice],
    execute: ({ boardId }) =>
      waitBeforeLoadingNotice.pipe(
        Effect.as(Message.CompletedWaitBeforeBoardLoadingNotice({ boardId })),
      ),
  },
)
