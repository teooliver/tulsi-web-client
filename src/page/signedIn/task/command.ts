import { Array, Effect, Option, Schema } from 'effect'
import { Command } from 'foldkit'

import { Api, type ApiClient, ApiError, toApiError } from '../../../api/client'
import { AccessToken } from '../../../domain/session'
import { HistoryNames } from '../../../domain/taskHistory'
import { Message } from './message'
import { TaskDetails } from './model'

const failWithApiError = (error: unknown): Effect.Effect<never, ApiError> =>
  Effect.flatMap(toApiError(error), Effect.fail)

/** Looks up something a Task refers to. A missing one is absent, not a failure. */
const lookUp = <A, E>(
  maybeId: string | null | undefined,
  fetch: (id: string) => Effect.Effect<A, E>,
): Effect.Effect<Option.Option<A>, ApiError> =>
  Option.match(Option.fromNullishOr(maybeId), {
    onNone: () => Effect.succeed(Option.none()),
    onSome: id =>
      fetch(id).pipe(
        Effect.map(Option.some),
        Effect.catch(failWithApiError),
        Effect.catchTag('NotFound', () => Effect.succeed(Option.none())),
      ),
  })

export const FetchTask = Command.define('FetchTask', {
  args: { token: AccessToken, taskId: Schema.String },
  messages: [Message.SucceededFetchTask, Message.FailedFetchTask],
  execute: ({ token, taskId }) =>
    Effect.gen(function* () {
      const api = yield* Api
      const authorizedApi = api.authorized(token)
      const task = yield* authorizedApi
        .getTask(taskId, undefined)
        .pipe(Effect.catch(failWithApiError))
      const [labels, maybeAuthor, maybeAssignee, maybeProject] =
        yield* Effect.all(
          [
            authorizedApi
              .listTaskLabels(task.id, undefined)
              .pipe(Effect.catch(failWithApiError)),
            lookUp(task.author, id => authorizedApi.getUser(id, undefined)),
            lookUp(task.assigned_to, id =>
              authorizedApi.getUser(id, undefined),
            ),
            lookUp(task.project_id, id =>
              authorizedApi.getProject(id, undefined),
            ),
          ],
          { concurrency: 'unbounded' },
        )
      return Message.SucceededFetchTask({
        taskDetails: TaskDetails.make({
          task,
          labels,
          maybeAuthor,
          maybeAssignee,
          maybeProject,
        }),
      })
    }).pipe(
      Effect.catch(error =>
        Effect.succeed(Message.FailedFetchTask({ taskId, error })),
      ),
    ),
})

// HISTORY

/** How many History Events one request fetches. The API allows up to 100. */
export const HISTORY_PAGE_SIZE = 50

/** Stays under the browser's limit of parallel requests to one host. */
const BOARD_COLUMNS_CONCURRENCY = 4

type AuthorizedApi = ReturnType<ApiClient['authorized']>

/**
 * Every User, Project and Column, so History Events can name what their ids
 * refer to. The API only lists Columns per Board, so this lists every Board's.
 */
const fetchHistoryNames = (authorizedApi: AuthorizedApi) =>
  Effect.all(
    {
      users: authorizedApi.listUsers(undefined),
      projects: authorizedApi.listProjects(undefined),
      columns: authorizedApi.listBoards(undefined).pipe(
        Effect.flatMap(boards =>
          Effect.forEach(
            boards,
            board => authorizedApi.listBoardColumns(board.id, undefined),
            { concurrency: BOARD_COLUMNS_CONCURRENCY },
          ),
        ),
        Effect.map(Array.flatten),
      ),
    },
    { concurrency: 'unbounded' },
  ).pipe(Effect.map(historyNames => HistoryNames.make(historyNames)))

const fetchHistoryPage = (
  authorizedApi: AuthorizedApi,
  taskId: string,
  offset: number,
) =>
  authorizedApi.getTaskHistory(taskId, {
    params: { limit: HISTORY_PAGE_SIZE, offset },
  })

export const FetchHistory = Command.define('FetchHistory', {
  args: { token: AccessToken, taskId: Schema.String },
  messages: [Message.SucceededFetchHistory, Message.FailedFetchHistory],
  execute: ({ token, taskId }) =>
    Effect.gen(function* () {
      const api = yield* Api
      const authorizedApi = api.authorized(token)
      const { historyEvents, historyNames } = yield* Effect.all(
        {
          historyEvents: fetchHistoryPage(authorizedApi, taskId, 0),
          historyNames: fetchHistoryNames(authorizedApi),
        },
        { concurrency: 'unbounded' },
      )
      return Message.SucceededFetchHistory({
        taskId,
        historyEvents,
        historyNames,
      })
    }).pipe(
      Effect.catch(error =>
        Effect.map(toApiError(error), apiError =>
          Message.FailedFetchHistory({ taskId, error: apiError }),
        ),
      ),
    ),
})

export const FetchOlderHistory = Command.define('FetchOlderHistory', {
  args: { token: AccessToken, taskId: Schema.String, offset: Schema.Number },
  messages: [
    Message.SucceededFetchOlderHistory,
    Message.FailedFetchOlderHistory,
  ],
  execute: ({ token, taskId, offset }) =>
    Effect.gen(function* () {
      const api = yield* Api
      const historyEvents = yield* fetchHistoryPage(
        api.authorized(token),
        taskId,
        offset,
      )
      return Message.SucceededFetchOlderHistory({ taskId, historyEvents })
    }).pipe(
      Effect.catch(error =>
        Effect.map(toApiError(error), apiError =>
          Message.FailedFetchOlderHistory({ taskId, error: apiError }),
        ),
      ),
    ),
})
