import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { ApiError } from '../../api/client'
import { Board, User } from '../../api/generated'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedSignOut: {},
  ClickedRetryFetchBoards: {},
  SucceededFetchCurrentUser: { user: User },
  FailedFetchCurrentUser: { error: ApiError },
  SucceededFetchBoards: { boards: Schema.Array(Board) },
  FailedFetchBoards: { error: ApiError },
})
export type Message = typeof Message.Type

// OUT MESSAGE

export const OutMessage = defineMessageUnion({
  RequestedSignOut: {},
  ExpiredSession: {},
})
export type OutMessage = typeof OutMessage.Type
