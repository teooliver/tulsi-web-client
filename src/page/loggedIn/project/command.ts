import { Effect, Schema } from 'effect'
import { Command } from 'foldkit'

import {
  ApiError,
  authorizedApi,
  catchApiError,
  failWithApiError,
} from '../../../api/client'
import { isId } from '../../../domain/id'
import { waitBeforeLoadingNotice } from '../../../ui/remoteData'
import { Message } from './message'
import { ProjectDetails } from './model'

/**
 * Fetches a Project with its Tasks. A link whose id is not shaped like one
 * names no Project, so it is not found without asking the API.
 */
export const FetchProject = Command.define('FetchProject', {
  args: { projectId: Schema.String },
  messages: [Message.SucceededFetchProject, Message.FailedFetchProject],
  execute: ({ projectId }) =>
    Effect.gen(function* () {
      if (!isId(projectId)) {
        return yield* Effect.fail(ApiError.NotFound())
      }
      const api = yield* authorizedApi
      const [project, tasks] = yield* Effect.all(
        [
          api
            .getProject(projectId, undefined)
            .pipe(Effect.catch(failWithApiError)),
          api
            .listProjectTasks(projectId, undefined)
            .pipe(Effect.catch(failWithApiError)),
        ],
        { concurrency: 'unbounded' },
      )
      return Message.SucceededFetchProject({
        projectId,
        projectDetails: ProjectDetails.make({ project, tasks }),
      })
    }).pipe(
      catchApiError(error => Message.FailedFetchProject({ projectId, error })),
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
