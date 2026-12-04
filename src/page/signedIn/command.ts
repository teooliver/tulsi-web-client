import { Effect, Schema } from 'effect'
import { Command } from 'foldkit'

import { Api, toApiError } from '../../api/client'
import { BoardColumn } from '../../domain/board'
import { AccessToken } from '../../domain/session'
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

/** Stays under the browser's limit of parallel requests to one host. */
const COLUMN_TASKS_CONCURRENCY = 4

export const FetchBoard = Command.define('FetchBoard', {
  args: { token: AccessToken, boardId: Schema.String },
  messages: [Message.SucceededFetchBoard, Message.FailedFetchBoard],
  execute: ({ token, boardId }) =>
    Effect.gen(function* () {
      const api = yield* Api
      const authorizedApi = api.authorized(token)
      const [board, columns] = yield* Effect.all(
        [
          authorizedApi.getBoard(boardId, undefined),
          authorizedApi.listBoardColumns(boardId, undefined),
        ],
        { concurrency: 'unbounded' },
      )
      const boardColumns = yield* Effect.forEach(
        columns,
        column =>
          authorizedApi
            .listColumnTasks(boardId, column.id, undefined)
            .pipe(Effect.map(tasks => BoardColumn.make({ column, tasks }))),
        { concurrency: COLUMN_TASKS_CONCURRENCY },
      )
      return Message.SucceededFetchBoard({ board, boardColumns })
    }).pipe(
      Effect.catch(error =>
        Effect.map(toApiError(error), apiError =>
          Message.FailedFetchBoard({ boardId, error: apiError }),
        ),
      ),
    ),
})
