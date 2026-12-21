import { Effect, Schema } from 'effect'
import { Command } from 'foldkit'
import { pushUrl } from 'foldkit/navigation'

import { authorizedApi, catchApiError } from '../../api/client'
import { boardRouter, boardsRouter } from '../../route'
import { waitBeforeLoadingNotice } from '../../ui/remoteData'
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

export const WaitBeforeBoardsLoadingNotice = Command.define(
  'WaitBeforeBoardsLoadingNotice',
  {
    messages: [Message.CompletedWaitBeforeBoardsLoadingNotice],
    execute: waitBeforeLoadingNotice.pipe(
      Effect.as(Message.CompletedWaitBeforeBoardsLoadingNotice()),
    ),
  },
)

export const WaitBeforeProjectsLoadingNotice = Command.define(
  'WaitBeforeProjectsLoadingNotice',
  {
    messages: [Message.CompletedWaitBeforeProjectsLoadingNotice],
    execute: waitBeforeLoadingNotice.pipe(
      Effect.as(Message.CompletedWaitBeforeProjectsLoadingNotice()),
    ),
  },
)

export const NavigateToBoard = Command.define('NavigateToBoard', {
  args: { boardId: Schema.String },
  messages: [Message.CompletedNavigateToBoard],
  execute: ({ boardId }) =>
    pushUrl(boardRouter({ boardId })).pipe(
      Effect.as(Message.CompletedNavigateToBoard()),
    ),
})

export const NavigateToBoards = Command.define('NavigateToBoards', {
  messages: [Message.CompletedNavigateToBoards],
  execute: pushUrl(boardsRouter()).pipe(
    Effect.as(Message.CompletedNavigateToBoards()),
  ),
})
