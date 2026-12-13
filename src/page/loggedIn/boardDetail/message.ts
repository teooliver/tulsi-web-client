import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { ApiError } from '../../../api/client'
import { Board } from '../../../api/generated'
import { BoardColumn } from '../../../domain/board'

// MESSAGE

export const Message = defineMessageUnion({
  SucceededFetchBoard: {
    board: Board,
    boardColumns: Schema.Array(BoardColumn),
  },
  FailedFetchBoard: { boardId: Schema.String, error: ApiError },
  CompletedWaitBeforeBoardLoadingNotice: { boardId: Schema.String },
})
export type Message = typeof Message.Type
