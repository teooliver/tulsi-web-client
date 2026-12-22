import { Duration, Effect, Schema } from 'effect'
import { Command } from 'foldkit'

import {
  ApiError,
  authorizedApi,
  catchApiError,
  failWithApiError,
} from '../../../api/client'
import { isId } from '../../../domain/id'
import { PAGE_SIZE, PageNumber, pageOffset } from '../../../domain/paging'
import { waitBeforeLoadingNotice } from '../../../ui/remoteData'
import { Message } from './message'
import { ProjectDetails } from './model'

/**
 * Fetches a Project with one page of its Tasks, or of those matching `search`
 * when it isn't empty. A link whose id is not shaped like one names no Project,
 * so it is not found without asking the API.
 */
export const FetchProject = Command.define('FetchProject', {
  args: {
    projectId: Schema.String,
    search: Schema.String,
    page: PageNumber,
  },
  messages: [Message.SucceededFetchProject, Message.FailedFetchProject],
  execute: ({ projectId, search, page }) =>
    Effect.gen(function* () {
      if (!isId(projectId)) {
        return yield* Effect.fail(ApiError.NotFound())
      }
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
          search,
          page,
          tasks,
          totalTasks: total,
        }),
      })
    }).pipe(
      catchApiError(error =>
        Message.FailedFetchProject({ projectId, search, page, error }),
      ),
    ),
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

/** How long the User must stop typing before their search runs. */
export const SEARCH_DELAY = Duration.millis(300)

export const WaitBeforeSearch = Command.define('WaitBeforeSearch', {
  args: { projectId: Schema.String, searchText: Schema.String },
  messages: [Message.CompletedWaitBeforeSearch],
  execute: ({ projectId, searchText }) =>
    Effect.sleep(SEARCH_DELAY).pipe(
      Effect.as(Message.CompletedWaitBeforeSearch({ projectId, searchText })),
    ),
})
