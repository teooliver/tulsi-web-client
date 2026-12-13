import { Array, Effect, Option, Schema } from 'effect'
import { Command } from 'foldkit'

import {
  ApiError,
  type AuthorizedApi,
  authorizedApi,
  catchApiError,
  failWithApiError,
} from '../../../api/client'
import { isTaskId } from '../../../domain/task'
import { HistoryNames } from '../../../domain/taskHistory'
import { waitBeforeLoadingNotice } from '../../../ui/remoteData'
import { Message } from './message'
import { TaskDetails } from './model'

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

/** Fetches a Task by its id or its Task Reference. */
export const FetchTask = Command.define('FetchTask', {
  args: { taskIdOrReference: Schema.String },
  messages: [Message.SucceededFetchTask, Message.FailedFetchTask],
  execute: ({ taskIdOrReference }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
      const task = yield* (
        isTaskId(taskIdOrReference)
          ? api.getTask(taskIdOrReference, undefined)
          : api.getTaskByReference(taskIdOrReference, undefined)
      ).pipe(Effect.catch(failWithApiError))
      const [labels, maybeAuthor, maybeAssignee, maybeProject] =
        yield* Effect.all(
          [
            api
              .listTaskLabels(task.id, undefined)
              .pipe(Effect.catch(failWithApiError)),
            lookUp(task.author, id => api.getUser(id, undefined)),
            lookUp(task.assigned_to, id => api.getUser(id, undefined)),
            lookUp(task.project_id, id => api.getProject(id, undefined)),
          ],
          { concurrency: 'unbounded' },
        )
      return Message.SucceededFetchTask({
        taskIdOrReference,
        taskDetails: TaskDetails.make({
          task,
          labels,
          maybeAuthor,
          maybeAssignee,
          maybeProject,
        }),
      })
    }).pipe(
      catchApiError(error =>
        Message.FailedFetchTask({ taskIdOrReference, error }),
      ),
    ),
})

// HISTORY

/** How many History Events one request fetches. The API allows up to 100. */
export const WaitBeforeTaskLoadingNotice = Command.define(
  'WaitBeforeTaskLoadingNotice',
  {
    args: { taskIdOrReference: Schema.String },
    messages: [Message.CompletedWaitBeforeTaskLoadingNotice],
    execute: ({ taskIdOrReference }) =>
      waitBeforeLoadingNotice.pipe(
        Effect.as(
          Message.CompletedWaitBeforeTaskLoadingNotice({ taskIdOrReference }),
        ),
      ),
  },
)

export const HISTORY_PAGE_SIZE = 50

/** Stays under the browser's limit of parallel requests to one host. */
const BOARD_COLUMNS_CONCURRENCY = 4

/**
 * Every User, Project and Column, so History Events can name what their ids
 * refer to. The API only lists Columns per Board, so this lists every Board's.
 */
const fetchHistoryNames = (api: AuthorizedApi) =>
  Effect.all(
    {
      users: api.listUsers(undefined),
      projects: api.listProjects(undefined),
      columns: api.listBoards(undefined).pipe(
        Effect.flatMap(boards =>
          Effect.forEach(
            boards,
            board => api.listBoardColumns(board.id, undefined),
            { concurrency: BOARD_COLUMNS_CONCURRENCY },
          ),
        ),
        Effect.map(Array.flatten),
      ),
    },
    { concurrency: 'unbounded' },
  ).pipe(Effect.map(historyNames => HistoryNames.make(historyNames)))

const fetchHistoryPage = (api: AuthorizedApi, taskId: string, offset: number) =>
  api.getTaskHistory(taskId, {
    params: { limit: HISTORY_PAGE_SIZE, offset },
  })

export const FetchHistory = Command.define('FetchHistory', {
  args: { taskId: Schema.String },
  messages: [Message.SucceededFetchHistory, Message.FailedFetchHistory],
  execute: ({ taskId }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
      const { historyEvents, historyNames } = yield* Effect.all(
        {
          historyEvents: fetchHistoryPage(api, taskId, 0),
          historyNames: fetchHistoryNames(api),
        },
        { concurrency: 'unbounded' },
      )
      return Message.SucceededFetchHistory({
        taskId,
        historyEvents,
        historyNames,
      })
    }).pipe(
      catchApiError(error => Message.FailedFetchHistory({ taskId, error })),
    ),
})

export const FetchOlderHistory = Command.define('FetchOlderHistory', {
  args: { taskId: Schema.String, offset: Schema.Number },
  messages: [
    Message.SucceededFetchOlderHistory,
    Message.FailedFetchOlderHistory,
  ],
  execute: ({ taskId, offset }) =>
    Effect.gen(function* () {
      const api = yield* authorizedApi
      const historyEvents = yield* fetchHistoryPage(api, taskId, offset)
      return Message.SucceededFetchOlderHistory({ taskId, historyEvents })
    }).pipe(
      catchApiError(error =>
        Message.FailedFetchOlderHistory({ taskId, error }),
      ),
    ),
})

export const WaitBeforeHistoryLoadingNotice = Command.define(
  'WaitBeforeHistoryLoadingNotice',
  {
    args: { taskId: Schema.String },
    messages: [Message.CompletedWaitBeforeHistoryLoadingNotice],
    execute: ({ taskId }) =>
      waitBeforeLoadingNotice.pipe(
        Effect.as(Message.CompletedWaitBeforeHistoryLoadingNotice({ taskId })),
      ),
  },
)
