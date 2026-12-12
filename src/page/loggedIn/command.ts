import { Effect, Schema } from 'effect'
import { Command } from 'foldkit'
import { pushUrl } from 'foldkit/navigation'

import { authorizedApi, catchApiError } from '../../api/client'
import { boardRouter } from '../../route'
import { Message } from './message'

export const FetchBoards = Command.define('FetchBoards', {
  messages: [Message.SucceededFetchBoards, Message.FailedFetchBoards],
  execute: Effect.gen(function* () {
    const api = yield* authorizedApi
    const boards = yield* api.listBoards(undefined)
    return Message.SucceededFetchBoards({ boards })
  }).pipe(catchApiError(error => Message.FailedFetchBoards({ error }))),
})

export const FetchProjects = Command.define('FetchProjects', {
  messages: [Message.SucceededFetchProjects, Message.FailedFetchProjects],
  execute: Effect.gen(function* () {
    const api = yield* authorizedApi
    const projects = yield* api.listProjects(undefined)
    return Message.SucceededFetchProjects({ projects })
  }).pipe(catchApiError(error => Message.FailedFetchProjects({ error }))),
})

export const NavigateToBoard = Command.define('NavigateToBoard', {
  args: { boardId: Schema.String },
  messages: [Message.CompletedNavigateToBoard],
  execute: ({ boardId }) =>
    pushUrl(boardRouter({ boardId })).pipe(
      Effect.as(Message.CompletedNavigateToBoard()),
    ),
})
