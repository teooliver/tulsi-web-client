import { Array, Match, Option } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api, type ApiError } from '../../../api/client'
import { type TaskHistory as HistoryEvent } from '../../../api/generated'
import { type AccessToken } from '../../../domain/session'
import {
  FetchHistory,
  FetchOlderHistory,
  FetchTask,
  HISTORY_PAGE_SIZE,
} from './command'
import { Message, OutMessage } from './message'
import {
  ActionsMenu,
  HistoryDetail,
  type Model,
  OlderHistory,
  TaskDetail,
} from './model'

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>
type LoadReturn = Update.Return<Model, Message, Api>

// LOAD

/**
 * Starts showing a Task: fetches it with the Users, Project and Labels it
 * refers to. Its History stays hidden until a User asks for it.
 */
export const load = (
  model: Model,
  taskId: string,
  token: AccessToken,
): LoadReturn =>
  fetchTask(
    modifyFields(model, { historyDetail: () => HistoryDetail.NotAsked() }),
    taskId,
    token,
  )

const fetchTask = (
  model: Model,
  taskId: string,
  token: AccessToken,
): LoadReturn => ({
  model: modifyFields(model, {
    taskDetail: () => TaskDetail.Loading({ taskId }),
  }),
  commands: [FetchTask({ token, taskId })],
})

const fetchHistory = (
  model: Model,
  taskId: string,
  token: AccessToken,
): LoadReturn => ({
  model: modifyFields(model, {
    historyDetail: () => HistoryDetail.Loading({ taskId }),
  }),
  commands: [FetchHistory({ token, taskId })],
})

/** A fetched Task only applies while it is the Task being loaded. */
const isLoadingTask = (model: Model, taskId: string): boolean =>
  model.taskDetail._tag === 'Loading' && model.taskDetail.taskId === taskId

const isLoadingHistory = (model: Model, taskId: string): boolean =>
  model.historyDetail._tag === 'Loading' &&
  model.historyDetail.taskId === taskId

/** A full page means there may be older History Events to fetch. */
const olderHistoryAfter = (
  historyEvents: ReadonlyArray<HistoryEvent>,
): OlderHistory =>
  historyEvents.length < HISTORY_PAGE_SIZE
    ? OlderHistory.NoneLeft()
    : OlderHistory.Available()

/**
 * Adds a page of older History Events. A History Event recorded since the
 * first page shifts the pages by one, so one already shown is skipped.
 */
const appendOlderHistory = (
  historyEvents: ReadonlyArray<HistoryEvent>,
  olderHistoryEvents: ReadonlyArray<HistoryEvent>,
): ReadonlyArray<HistoryEvent> =>
  Array.appendAll(
    historyEvents,
    Array.filter(
      olderHistoryEvents,
      olderEvent =>
        !Array.some(
          historyEvents,
          historyEvent => historyEvent.id === olderEvent.id,
        ),
    ),
  )

/** Changes a Loaded History of this Task, and leaves any other state alone. */
const withLoadedHistory = (
  model: Model,
  taskId: string,
  toNextHistoryDetail: (
    loaded: typeof HistoryDetail.Loaded.Type,
  ) => HistoryDetail,
): Model =>
  Match.value(model.historyDetail).pipe(
    Match.withReturnType<Model>(),
    Match.tag('Loaded', loaded =>
      loaded.taskId === taskId
        ? modifyFields(model, {
            historyDetail: () => toNextHistoryDetail(loaded),
          })
        : model,
    ),
    Match.orElse(() => model),
  )

/** A 401 from any authorized request ends the Session. */
const handleApiError = (
  model: Model,
  error: ApiError,
  onOtherError: () => UpdateReturn,
): UpdateReturn =>
  Match.value(error).pipe(
    Match.withReturnType<UpdateReturn>(),
    Match.tag('Unauthorized', () => ({
      model,
      outMessage: OutMessage.ExpiredSession(),
    })),
    Match.orElse(onOtherError),
  )

// ACTIONS MENU

const loadedTaskId = (model: Model): Option.Option<string> =>
  Match.value(model.taskDetail).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.tag('Loaded', ({ taskDetails }) => Option.some(taskDetails.task.id)),
    Match.orElse(() => Option.none()),
  )

const showHistory = (model: Model, token: AccessToken): LoadReturn =>
  Option.match(loadedTaskId(model), {
    onNone: () => ({ model }),
    onSome: taskId => fetchHistory(model, taskId, token),
  })

const hideHistory = (model: Model): LoadReturn => ({
  model: modifyFields(model, {
    historyDetail: () => HistoryDetail.NotAsked(),
  }),
})

const foldActionsMenu = (token: AccessToken) =>
  Update.foldChild({
    update: ActionsMenu.update,
    read: (model: Model) => Option.some(model.actionsMenu),
    write: (model, nextActionsMenu) =>
      modifyFields(model, { actionsMenu: () => nextActionsMenu }),
    toParentMessage: message => Message.GotActionsMenuMessage({ message }),
    foldOutMessage: ({ value }) =>
      Match.value(value).pipe(
        Match.withReturnType<Update.Step<Model, Message, Api>>(),
        Match.when(
          'ShowHistory',
          () => stepModel => showHistory(stepModel, token),
        ),
        Match.when('HideHistory', () => hideHistory),
        Match.exhaustive,
      ),
  })

// UPDATE

export const update = (model: Model, message: Message, token: AccessToken) =>
  Message.match<UpdateReturn>(message, {
    GotActionsMenuMessage: ({ message: actionsMenuMessage }) =>
      foldActionsMenu(token)(model, actionsMenuMessage),

    ClickedRetryFetchTask: () =>
      Match.value(model.taskDetail).pipe(
        Match.withReturnType<UpdateReturn>(),
        Match.tag('Failed', ({ taskId }) => fetchTask(model, taskId, token)),
        Match.orElse(() => ({ model })),
      ),

    SucceededFetchTask: ({ taskDetails }) =>
      isLoadingTask(model, taskDetails.task.id)
        ? {
            model: modifyFields(model, {
              taskDetail: () => TaskDetail.Loaded({ taskDetails }),
            }),
          }
        : { model },

    FailedFetchTask: ({ taskId, error }) =>
      handleApiError(model, error, () =>
        isLoadingTask(model, taskId)
          ? {
              model: modifyFields(model, {
                taskDetail: () => TaskDetail.Failed({ taskId, error }),
              }),
            }
          : { model },
      ),

    ClickedRetryFetchHistory: () =>
      Match.value(model.historyDetail).pipe(
        Match.withReturnType<UpdateReturn>(),
        Match.tag('Failed', ({ taskId }) => fetchHistory(model, taskId, token)),
        Match.orElse(() => ({ model })),
      ),

    SucceededFetchHistory: ({ taskId, historyEvents, historyNames }) =>
      isLoadingHistory(model, taskId)
        ? {
            model: modifyFields(model, {
              historyDetail: () =>
                HistoryDetail.Loaded({
                  taskId,
                  historyEvents,
                  historyNames,
                  olderHistory: olderHistoryAfter(historyEvents),
                }),
            }),
          }
        : { model },

    FailedFetchHistory: ({ taskId, error }) =>
      handleApiError(model, error, () =>
        isLoadingHistory(model, taskId)
          ? {
              model: modifyFields(model, {
                historyDetail: () => HistoryDetail.Failed({ taskId, error }),
              }),
            }
          : { model },
      ),

    ClickedShowOlderHistory: () =>
      Match.value(model.historyDetail).pipe(
        Match.withReturnType<UpdateReturn>(),
        Match.tag('Loaded', loaded =>
          Match.value(loaded.olderHistory).pipe(
            Match.withReturnType<UpdateReturn>(),
            Match.tag('Available', 'Failed', () => ({
              model: modifyFields(model, {
                historyDetail: () =>
                  modifyFields(loaded, {
                    olderHistory: () => OlderHistory.Loading(),
                  }),
              }),
              commands: [
                FetchOlderHistory({
                  token,
                  taskId: loaded.taskId,
                  offset: loaded.historyEvents.length,
                }),
              ],
            })),
            Match.orElse(() => ({ model })),
          ),
        ),
        Match.orElse(() => ({ model })),
      ),

    SucceededFetchOlderHistory: ({ taskId, historyEvents }) => ({
      model: withLoadedHistory(model, taskId, loaded =>
        loaded.olderHistory._tag === 'Loading'
          ? modifyFields(loaded, {
              historyEvents: shownHistoryEvents =>
                appendOlderHistory(shownHistoryEvents, historyEvents),
              olderHistory: () => olderHistoryAfter(historyEvents),
            })
          : loaded,
      ),
    }),

    FailedFetchOlderHistory: ({ taskId, error }) =>
      handleApiError(model, error, () => ({
        model: withLoadedHistory(model, taskId, loaded =>
          loaded.olderHistory._tag === 'Loading'
            ? modifyFields(loaded, {
                olderHistory: () => OlderHistory.Failed({ error }),
              })
            : loaded,
        ),
      })),
  })
