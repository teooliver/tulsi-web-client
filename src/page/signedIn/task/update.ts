import { Array, Match, Option, Result } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api } from '../../../api/client'
import { type TaskHistory as HistoryEvent } from '../../../api/generated'
import { type AccessToken } from '../../../domain/session'
import * as RemoteData from '../../../ui/remoteData'
import {
  FetchHistory,
  FetchOlderHistory,
  FetchTask,
  HISTORY_PAGE_SIZE,
} from './command'
import { Message } from './message'
import { ActionsMenu, LoadedHistory, type Model, OlderHistory } from './model'

type UpdateReturn = Update.Return<Model, Message, Api>
type LoadReturn = Update.Return<Model, Message, Api>

// LOAD

/**
 * Starts showing a Task, named by its id or Task Reference: fetches it with
 * the Users, Project and Labels it refers to. Its History stays hidden until a
 * User asks for it.
 */
export const load = (
  model: Model,
  taskIdOrReference: string,
  token: AccessToken,
): LoadReturn =>
  fetchTask(
    modifyFields(model, { historyDetail: () => RemoteData.idle() }),
    taskIdOrReference,
    token,
  )

const fetchTask = (
  model: Model,
  taskIdOrReference: string,
  token: AccessToken,
): LoadReturn => ({
  model: modifyFields(model, {
    taskDetail: () => RemoteData.load(taskIdOrReference),
  }),
  commands: [FetchTask({ token, taskIdOrReference })],
})

const fetchHistory = (
  model: Model,
  taskId: string,
  token: AccessToken,
): LoadReturn => ({
  model: modifyFields(model, {
    historyDetail: () => RemoteData.load(taskId),
  }),
  commands: [FetchHistory({ token, taskId })],
})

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

/** Changes a loaded History of this Task, and leaves any other state alone. */
const withLoadedHistory = (
  model: Model,
  taskId: string,
  toNextHistory: (loaded: LoadedHistory) => LoadedHistory,
): Model =>
  Option.contains(model.historyDetail.maybeKey, taskId)
    ? modifyFields(model, {
        historyDetail: historyDetail =>
          RemoteData.mapData(historyDetail, toNextHistory),
      })
    : model

// ACTIONS MENU

const loadedTaskId = (model: Model): Option.Option<string> =>
  Option.map(RemoteData.getData(model.taskDetail), ({ task }) => task.id)

const showHistory = (model: Model, token: AccessToken): LoadReturn =>
  Option.match(loadedTaskId(model), {
    onNone: () => ({ model }),
    onSome: taskId => fetchHistory(model, taskId, token),
  })

const hideHistory = (model: Model): LoadReturn => ({
  model: modifyFields(model, {
    historyDetail: () => RemoteData.idle(),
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
      Option.match(RemoteData.failedKey(model.taskDetail), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: taskIdOrReference => fetchTask(model, taskIdOrReference, token),
      }),

    SucceededFetchTask: ({ taskIdOrReference, taskDetails }) => ({
      model: modifyFields(model, {
        taskDetail: taskDetail =>
          RemoteData.settleFor(
            taskDetail,
            taskIdOrReference,
            Result.succeed(taskDetails),
          ),
      }),
    }),

    FailedFetchTask: ({ taskIdOrReference, error }) => ({
      model: modifyFields(model, {
        taskDetail: taskDetail =>
          RemoteData.settleFor(
            taskDetail,
            taskIdOrReference,
            Result.fail(error),
          ),
      }),
    }),

    ClickedRetryFetchHistory: () =>
      Option.match(RemoteData.failedKey(model.historyDetail), {
        onNone: (): UpdateReturn => ({ model }),
        onSome: taskId => fetchHistory(model, taskId, token),
      }),

    SucceededFetchHistory: ({ taskId, historyEvents, historyNames }) => ({
      model: modifyFields(model, {
        historyDetail: historyDetail =>
          RemoteData.settleFor(
            historyDetail,
            taskId,
            Result.succeed(
              LoadedHistory.make({
                historyEvents,
                historyNames,
                olderHistory: olderHistoryAfter(historyEvents),
              }),
            ),
          ),
      }),
    }),

    FailedFetchHistory: ({ taskId, error }) => ({
      model: modifyFields(model, {
        historyDetail: historyDetail =>
          RemoteData.settleFor(historyDetail, taskId, Result.fail(error)),
      }),
    }),

    ClickedShowOlderHistory: () =>
      Option.match(
        Option.all({
          taskId: model.historyDetail.maybeKey,
          loaded: RemoteData.getData(model.historyDetail),
        }),
        {
          onNone: (): UpdateReturn => ({ model }),
          onSome: ({ taskId, loaded }) =>
            Match.value(loaded.olderHistory).pipe(
              Match.withReturnType<UpdateReturn>(),
              Match.tag('Available', 'Failed', () => ({
                model: withLoadedHistory(model, taskId, history =>
                  modifyFields(history, {
                    olderHistory: () => OlderHistory.Loading(),
                  }),
                ),
                commands: [
                  FetchOlderHistory({
                    token,
                    taskId,
                    offset: loaded.historyEvents.length,
                  }),
                ],
              })),
              Match.orElse(() => ({ model })),
            ),
        },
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

    FailedFetchOlderHistory: ({ taskId, error }) => ({
      model: withLoadedHistory(model, taskId, loaded =>
        loaded.olderHistory._tag === 'Loading'
          ? modifyFields(loaded, {
              olderHistory: () => OlderHistory.Failed({ error }),
            })
          : loaded,
      ),
    }),
  })
