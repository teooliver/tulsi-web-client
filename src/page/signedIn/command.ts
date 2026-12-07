import { Effect, Schema } from 'effect'
import { Command } from 'foldkit'
import { pushUrl } from 'foldkit/navigation'

import { Api, toApiError } from '../../api/client'
import { AccessToken } from '../../domain/session'
import { boardRouter } from '../../route'
import { Message } from './message'

export const FetchCurrentUser = Command.define('FetchCurrentUser', {
  args: { token: AccessToken },
  messages: [Message.SucceededFetchCurrentUser, Message.FailedFetchCurrentUser],
  execute: ({ token }) =>
    Effect.gen(function* () {
      const api = yield* Api
      const user = yield* api.authorized(token).me(undefined)
      return Message.SucceededFetchCurrentUser({ user })
    }).pipe(
      Effect.catch(error =>
        Effect.map(toApiError(error), apiError =>
          Message.FailedFetchCurrentUser({ error: apiError }),
        ),
      ),
    ),
})

export const FetchBoards = Command.define('FetchBoards', {
  args: { token: AccessToken },
  messages: [Message.SucceededFetchBoards, Message.FailedFetchBoards],
  execute: ({ token }) =>
    Effect.gen(function* () {
      const api = yield* Api
      const boards = yield* api.authorized(token).listBoards(undefined)
      return Message.SucceededFetchBoards({ boards })
    }).pipe(
      Effect.catch(error =>
        Effect.map(toApiError(error), apiError =>
          Message.FailedFetchBoards({ error: apiError }),
        ),
      ),
    ),
})

export const FetchProjects = Command.define('FetchProjects', {
  args: { token: AccessToken },
  messages: [Message.SucceededFetchProjects, Message.FailedFetchProjects],
  execute: ({ token }) =>
    Effect.gen(function* () {
      const api = yield* Api
      const projects = yield* api.authorized(token).listProjects(undefined)
      return Message.SucceededFetchProjects({ projects })
    }).pipe(
      Effect.catch(error =>
        Effect.map(toApiError(error), apiError =>
          Message.FailedFetchProjects({ error: apiError }),
        ),
      ),
    ),
})

export const NavigateToBoard = Command.define('NavigateToBoard', {
  args: { boardId: Schema.String },
  messages: [Message.CompletedNavigateToBoard],
  execute: ({ boardId }) =>
    pushUrl(boardRouter({ boardId })).pipe(
      Effect.as(Message.CompletedNavigateToBoard()),
    ),
})
