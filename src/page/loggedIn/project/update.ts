import { Option, Result } from 'effect'
import { type Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api } from '../../../api/client'
import * as RemoteData from '../../../ui/remoteData'
import { FetchProject, WaitBeforeProjectLoadingNotice } from './command'
import { Message } from './message'
import { type Model } from './model'

type UpdateReturn = Update.Return<Model, Message, Api>

// LOAD

/**
 * Starts showing a Project with its Tasks. The same Project stays shown while
 * it refreshes; another Project is dropped.
 */
export const load = (model: Model, projectId: string): UpdateReturn => {
  const projectDetail = RemoteData.load(model.projectDetail, projectId)
  return {
    model: modifyFields(model, { projectDetail: () => projectDetail }),
    commands: [
      FetchProject({ projectId }),
      ...RemoteData.loadingNoticeWait(model.projectDetail, projectDetail, () =>
        WaitBeforeProjectLoadingNotice({ projectId }),
      ),
    ],
  }
}

// UPDATE

export const update = (model: Model, message: Message) =>
  Message.match<UpdateReturn>(message, {
    ClickedRetryFetchProject: () =>
      Option.match(RemoteData.failedKey(model.projectDetail), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: projectId => load(model, projectId),
      }),

    SucceededFetchProject: ({ projectId, projectDetails }) => ({
      model: modifyFields(model, {
        projectDetail: projectDetail =>
          RemoteData.settleFor(
            projectDetail,
            projectId,
            Result.succeed(projectDetails),
          ),
      }),
    }),

    FailedFetchProject: ({ projectId, error }) => ({
      model: modifyFields(model, {
        projectDetail: projectDetail =>
          RemoteData.settleFor(projectDetail, projectId, Result.fail(error)),
      }),
    }),

    CompletedWaitBeforeProjectLoadingNotice: ({ projectId }) => ({
      model: modifyFields(model, {
        projectDetail: projectDetail =>
          RemoteData.showLoadingNoticeFor(projectDetail, projectId),
      }),
    }),
  })
