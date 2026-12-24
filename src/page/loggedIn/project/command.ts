import { Effect, Schema } from 'effect'
import { Command } from 'foldkit'

import {
  ApiError,
  authorizedApi,
  catchApiError,
  failWithApiError,
} from '../../../api/client'
import { isId } from '../../../domain/id'
import { PAGE_SIZE, pageOffset } from '../../../domain/paging'
import { ANY, ShownTasks } from '../../../domain/shownTasks'
import { waitBeforeLoadingNotice } from '../../../ui/remoteData'
import { fetchBoardsWithColumns } from '../taskForm'
import { Message } from './message'
import { ProjectDetails } from './model'

/**
 * Fetches a Project with the page of its Tasks that `shownTasks` names. A link
 * whose id is not shaped like one names no Project, so it is not found without
 * asking the API.
 */
export const FetchProject = Command.define('FetchProject', {
  args: {
    projectId: Schema.String,
    shownTasks: ShownTasks,
  },
  messages: [Message.SucceededFetchProject, Message.FailedFetchProject],
  execute: ({ projectId, shownTasks }) =>
    Effect.gen(function* () {
      if (!isId(projectId)) {
        return yield* Effect.fail(ApiError.NotFound())
      }
      const { search, boardId, columnId, page } = shownTasks
      const api = yield* authorizedApi
      const [project, { tasks, total }] = yield* Effect.all(
        [
          api
            .getProject(projectId, undefined)
            .pipe(Effect.catch(failWithApiError)),
          api
            .listProjectTasks(projectId, {
              params: {
                limit: PAGE_SIZE,
                offset: pageOffset(page),
                ...(search === '' ? {} : { q: search }),
                ...(boardId === ANY ? {} : { board_id: boardId }),
                ...(columnId === ANY ? {} : { column_id: columnId }),
              },
            })
            .pipe(Effect.catch(failWithApiError)),
        ],
        { concurrency: 'unbounded' },
      )
      return Message.SucceededFetchProject({
        projectId,
        projectDetails: ProjectDetails.make({
          project,
          shownTasks,
          tasks,
          totalTasks: total,
        }),
      })
    }).pipe(
      catchApiError(error =>
        Message.FailedFetchProject({ projectId, shownTasks, error }),
      ),
    ),
})

/** Fetches the Boards to pick from, with their Columns. */
export const FetchBoards = Command.define('FetchBoards', {
  messages: [Message.SucceededFetchBoards, Message.FailedFetchBoards],
  execute: Effect.gen(function* () {
    const api = yield* authorizedApi
    const boardsWithColumns = yield* fetchBoardsWithColumns(api)
    return Message.SucceededFetchBoards({ boardsWithColumns })
  }).pipe(catchApiError(error => Message.FailedFetchBoards({ error }))),
})

export const WaitBeforeProjectLoadingNotice = Command.define(
  'WaitBeforeProjectLoadingNotice',
  {
    args: { projectId: Schema.String },
    messages: [Message.CompletedWaitBeforeProjectLoadingNotice],
    execute: ({ projectId }) =>
      waitBeforeLoadingNotice.pipe(
        Effect.as(
          Message.CompletedWaitBeforeProjectLoadingNotice({ projectId }),
        ),
      ),
  },
)
