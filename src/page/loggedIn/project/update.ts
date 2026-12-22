import { Option, Result } from 'effect'
import { type Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api, type ApiError } from '../../../api/client'
import * as RemoteData from '../../../ui/remoteData'
import {
  FetchProject,
  WaitBeforeProjectLoadingNotice,
  WaitBeforeSearch,
} from './command'
import { Message, OutMessage } from './message'
import { type Model, type ProjectDetail, isUpToDate } from './model'

type LoadReturn = Update.Return<Model, Message, Api>
type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>

/** What the page shows of a Project: a page of its Tasks, maybe searched. */
type Shown = Readonly<{ search: string; page: number }>

// LOAD

/**
 * Starts showing a page of a Project's Tasks. The same Project stays shown,
 * with the Tasks it had, while the new ones load; another Project is dropped.
 * The search box follows the link, except when the link only caught up with
 * the search or changed the page: the User may have typed on since.
 */
export const load = (
  model: Model,
  projectId: string,
  { search, page }: Shown,
): LoadReturn => {
  const isSameSearch =
    Option.contains(model.projectDetail.maybeKey, projectId) &&
    search === model.search
  const projectDetail = RemoteData.load(model.projectDetail, projectId)
  return {
    model: modifyFields(model, {
      search: () => search,
      page: () => page,
      searchText: searchText => (isSameSearch ? searchText : search),
      projectDetail: () => projectDetail,
    }),
    commands: [
      FetchProject({ projectId, search, page }),
      ...RemoteData.loadingNoticeWait(model.projectDetail, projectDetail, () =>
        WaitBeforeProjectLoadingNotice({ projectId }),
      ),
    ],
  }
}

/**
 * A failed refresh keeps the Tasks shown, but a failed search or move to
 * another page must not leave the old Tasks under the new link.
 */
const failFetch = (
  model: Model,
  projectId: string,
  error: ApiError,
): ProjectDetail => {
  const { projectDetail } = model
  const isShowingOthers = Option.exists(
    RemoteData.getData(projectDetail),
    shown => !isUpToDate(model, shown),
  )
  return isShowingOthers && RemoteData.isLoadingFor(projectDetail, projectId)
    ? RemoteData.failed(projectId, error)
    : RemoteData.settleFor(projectDetail, projectId, Result.fail(error))
}

// UPDATE

export const update = (model: Model, message: Message) =>
  Message.match<UpdateReturn>(message, {
    ClickedRetryFetchProject: () =>
      Option.match(RemoteData.failedKey(model.projectDetail), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: projectId => load(model, projectId, model),
      }),

    /** A response for a search or page the User has since left is ignored. */
    SucceededFetchProject: ({ projectId, projectDetails }) =>
      isUpToDate(model, projectDetails)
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

    FailedFetchProject: ({ projectId, search, page, error }) =>
      search === model.search && page === model.page
        ? {
            model: modifyFields(model, {
              projectDetail: () => failFetch(model, projectId, error),
            }),
          }
        : { model },

    CompletedWaitBeforeProjectLoadingNotice: ({ projectId }) => ({
      model: modifyFields(model, {
        projectDetail: projectDetail =>
          RemoteData.showLoadingNoticeFor(projectDetail, projectId),
      }),
    }),

    UpdatedSearch: ({ value }) => ({
      model: modifyFields(model, { searchText: () => value }),
      commands: Option.match(model.projectDetail.maybeKey, {
        onNone: () => [],
        onSome: projectId => [
          WaitBeforeSearch({ projectId, searchText: value }),
        ],
      }),
    }),

    /** Only the last wait still matches the box, so typing on restarts it. */
    CompletedWaitBeforeSearch: ({ projectId, searchText }) => {
      const search = searchText.trim()
      return searchText === model.searchText &&
        Option.contains(model.projectDetail.maybeKey, projectId) &&
        search !== model.search
        ? {
            model: modifyFields(model, { search: () => search }),
            outMessage: OutMessage.ChangedSearch({ projectId, search }),
          }
        : { model }
    },
  })
