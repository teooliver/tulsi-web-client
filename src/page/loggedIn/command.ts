import { Effect, Schema } from 'effect'
import { Command } from 'foldkit'
import { pushUrl } from 'foldkit/navigation'

import { authorizedApi, catchApiError } from '../../api/client'
import { AccessToken } from '../../domain/session'
import { boardRouter } from '../../route'
import { Message } from './message'

export const FetchCurrentUser = Command.define('FetchCurrentUser', {
  args: { token: AccessToken },
  messages: [Message.SucceededFetchCurrentUser, Message.FailedFetchCurrentUser],
  execute: ({ token }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi(token)
      const user = yield* api.me(undefined)
      return Message.SucceededFetchCurrentUser({ user })
    }).pipe(catchApiError(error => Message.FailedFetchCurrentUser({ error }))),
})

export const FetchBoards = Command.define('FetchBoards', {
  args: { token: AccessToken },
  messages: [Message.SucceededFetchBoards, Message.FailedFetchBoards],
  execute: ({ token }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi(token)
      const boards = yield* api.listBoards(undefined)
      return Message.SucceededFetchBoards({ boards })
    }).pipe(catchApiError(error => Message.FailedFetchBoards({ error }))),
})

export const FetchProjects = Command.define('FetchProjects', {
  args: { token: AccessToken },
  messages: [Message.SucceededFetchProjects, Message.FailedFetchProjects],
  execute: ({ token }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi(token)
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
