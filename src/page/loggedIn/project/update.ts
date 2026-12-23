import { Option, Result } from 'effect'
import { type Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api, type ApiError } from '../../../api/client'
import { FIRST_PAGE } from '../../../domain/paging'
import {
  ANY,
  type ShownTasks,
  isSameShownTasks,
} from '../../../domain/shownTasks'
import * as RemoteData from '../../../ui/remoteData'
import { findBoardOfColumn } from '../taskForm'
import {
  FetchBoards,
  FetchProject,
  WaitBeforeProjectLoadingNotice,
} from './command'
import { Message, OutMessage } from './message'
import { type Model, type ProjectDetail, isUpToDate } from './model'

type LoadReturn = Update.Return<Model, Message, Api>
type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>

// LOAD

/**
 * Starts showing some of a Project's Tasks. The same Project stays shown,
 * with the Tasks it had, while the new ones load; another Project is dropped.
 * The search box follows the link, except when the link only caught up with
 * the search or changed the rest: the User may have typed on since.
 */
export const load = (
  model: Model,
  projectId: string,
  shownTasks: ShownTasks,
): LoadReturn => {
  const isSameSearch =
    Option.contains(model.projectDetail.maybeKey, projectId) &&
    shownTasks.search === model.shownTasks.search
  const projectDetail = RemoteData.load(model.projectDetail, projectId)
  return {
    model: modifyFields(model, {
      shownTasks: () => shownTasks,
      searchText: searchText => (isSameSearch ? searchText : shownTasks.search),
      projectDetail: () => projectDetail,
    }),
    commands: [
      FetchProject({ projectId, shownTasks }),
      ...RemoteData.loadingNoticeWait(model.projectDetail, projectDetail, () =>
        WaitBeforeProjectLoadingNotice({ projectId }),
      ),
    ],
  }
}

/** Fetches the Boards to pick from. Those already loaded stay meanwhile. */
export const loadBoards = (model: Model): LoadReturn => ({
  model: modifyFields(model, { boardChoices: RemoteData.reload }),
  commands: [FetchBoards()],
})

/**
 * A failed refresh keeps the Tasks shown, but a failed search, choice or move
 * to another page must not leave the old Tasks under the new link.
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

// SHOWN TASKS

/**
 * Asks for the first page of other Tasks, through the link. Does nothing when
 * they are the ones already asked for.
 */
const changeShownTasks = (
  model: Model,
  changes: Partial<Omit<ShownTasks, 'page'>>,
): UpdateReturn => {
  const samePage: ShownTasks = { ...model.shownTasks, ...changes }
  const shownTasks: ShownTasks = { ...samePage, page: FIRST_PAGE }
  return Option.match(model.projectDetail.maybeKey, {
    onNone: (): UpdateReturn => ({ model }),
    onSome: projectId =>
      isSameShownTasks(samePage, model.shownTasks)
        ? { model }
        : {
            model: modifyFields(model, { shownTasks: () => shownTasks }),
            outMessage: OutMessage.ChangedShownTasks({ projectId, shownTasks }),
          },
  })
}

/** Whether a Column is on a Board. Unknown, so no, until the Boards load. */
const isColumnOnBoard = (
  model: Model,
  columnId: string,
  boardId: string,
): boolean =>
  Option.exists(
    Option.flatMap(RemoteData.getData(model.boardChoices), boards =>
      findBoardOfColumn(boards, columnId),
    ),
    board => board.id === boardId,
  )

// UPDATE

export const update = (model: Model, message: Message) =>
  Message.match<UpdateReturn>(message, {
    ClickedRetryFetchProject: () =>
      Option.match(RemoteData.failedKey(model.projectDetail), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: projectId => load(model, projectId, model.shownTasks),
      }),

    /** A response for Tasks the User has since moved on from is ignored. */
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

    FailedFetchProject: ({ projectId, shownTasks, error }) =>
      isSameShownTasks(shownTasks, model.shownTasks)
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
    }),

    /** Submitting the search already shown does nothing. */
    SubmittedSearch: () =>
      changeShownTasks(model, { search: model.searchText.trim() }),

    /** A Column that isn't on the picked Board is cleared. */
    SelectedBoard: ({ boardId }) => {
      const { columnId } = model.shownTasks
      const keepsColumn =
        boardId === ANY || isColumnOnBoard(model, columnId, boardId)
      return changeShownTasks(model, {
        boardId,
        columnId: keepsColumn ? columnId : ANY,
      })
    },

    SelectedColumn: ({ columnId }) => changeShownTasks(model, { columnId }),

    ClickedRetryFetchBoards: () => loadBoards(model),

    SucceededFetchBoards: ({ boardsWithColumns }) => ({
      model: modifyFields(model, {
        boardChoices: boardChoices =>
          RemoteData.settle(boardChoices, Result.succeed(boardsWithColumns)),
      }),
    }),

    FailedFetchBoards: ({ error }) => ({
      model: modifyFields(model, {
        boardChoices: boardChoices =>
          RemoteData.settle(boardChoices, Result.fail(error)),
      }),
    }),
  })
