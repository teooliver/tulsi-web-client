import { Option, Result } from 'effect'
import { type Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api, type ApiError } from '../../../api/client'
import * as RemoteData from '../../../ui/remoteData'
import { FetchProject, WaitBeforeProjectLoadingNotice } from './command'
import { Message } from './message'
import { type Model, type ProjectDetail } from './model'

type UpdateReturn = Update.Return<Model, Message, Api>

// LOAD

/**
 * Starts showing a page of a Project's Tasks. The same Project stays shown,
 * with the page it had, while the new page loads; another Project is dropped.
 */
export const load = (
  model: Model,
  projectId: string,
  page: number,
): UpdateReturn => {
  const projectDetail = RemoteData.load(model.projectDetail, projectId)
  return {
    model: modifyFields(model, {
      page: () => page,
      projectDetail: () => projectDetail,
    }),
    commands: [
      FetchProject({ projectId, page }),
      ...RemoteData.loadingNoticeWait(model.projectDetail, projectDetail, () =>
        WaitBeforeProjectLoadingNotice({ projectId }),
      ),
    ],
  }
}

/**
 * A failed refresh keeps the page shown, but a failed move to another page
 * must not leave the old page under the new link.
 */
const failFetch = (
  projectDetail: ProjectDetail,
  projectId: string,
  page: number,
  error: ApiError,
): ProjectDetail => {
  const isOtherPageShown = Option.exists(
    RemoteData.getData(projectDetail),
    shown => shown.page !== page,
  )
  return isOtherPageShown && RemoteData.isLoadingFor(projectDetail, projectId)
    ? RemoteData.failed(projectId, error)
    : RemoteData.settleFor(projectDetail, projectId, Result.fail(error))
}

// UPDATE

export const update = (model: Model, message: Message) =>
  Message.match<UpdateReturn>(message, {
    ClickedRetryFetchProject: () =>
      Option.match(RemoteData.failedKey(model.projectDetail), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: projectId => load(model, projectId, model.page),
      }),

    /** A response for a page the User has since left is ignored. */
    SucceededFetchProject: ({ projectId, projectDetails }) =>
      projectDetails.page === model.page
        ? {
            model: modifyFields(model, {
              projectDetail: projectDetail =>
                RemoteData.settleFor(
                  projectDetail,
                  projectId,
                  Result.succeed(projectDetails),
                ),
            }),
          }
        : { model },

    FailedFetchProject: ({ projectId, page, error }) =>
      page === model.page
        ? {
            model: modifyFields(model, {
              projectDetail: projectDetail =>
                failFetch(projectDetail, projectId, page, error),
            }),
          }
        : { model },

    CompletedWaitBeforeProjectLoadingNotice: ({ projectId }) => ({
      model: modifyFields(model, {
        projectDetail: projectDetail =>
          RemoteData.showLoadingNoticeFor(projectDetail, projectId),
      }),
    }),
  })
