import { Array, Option } from 'effect'
import {
  Command,
  expectNoOutMessage,
  expectOutMessage,
  given,
  message,
  model,
  story,
} from 'foldkit/story'
import { modifyFields } from 'foldkit/struct'
import { describe, expect, test } from 'vitest'

import { Menu } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import { type TaskHistory as HistoryEvent } from '../../../api/generated'
import {
  ada,
  adaSession,
  assignedWriteSpec,
  grace,
  historyEvent,
  launch,
  roadmapHistoryNames,
  urgent,
  writeSpec,
} from '../../../testing/fixture'
import {
  FetchHistory,
  FetchOlderHistory,
  FetchTask,
  HISTORY_PAGE_SIZE,
} from './command'
import { Message, OutMessage } from './message'
import {
  HistoryDetail,
  type Model,
  OlderHistory,
  TaskDetail,
  TaskDetails,
  init,
} from './model'
import { load, update as taskUpdate } from './update'

const update = (model: Model, message: Message) =>
  taskUpdate(model, message, adaSession.token)

const loadingWriteSpec = load(init(), writeSpec.id, adaSession.token).model

const writeSpecDetails = TaskDetails.make({
  task: assignedWriteSpec,
  labels: [urgent],
  maybeAuthor: Option.some(ada),
  maybeAssignee: Option.some(grace),
  maybeProject: Option.some(launch),
})

const loadedWriteSpec = modifyFields(loadingWriteSpec, {
  taskDetail: () => TaskDetail.Loaded({ taskDetails: writeSpecDetails }),
})

const loadingHistory = modifyFields(loadedWriteSpec, {
  historyDetail: () => HistoryDetail.Loading({ taskId: writeSpec.id }),
})

const selectedTaskAction = (item: 'ShowHistory' | 'HideHistory') =>
  Message.GotActionsMenuMessage({
    message: Menu.Message.SelectedItem({ index: 0, item }),
  })

describe('task page', () => {
  test('loading a Task fetches it, without its History', () => {
    const load_ = load(init(), writeSpec.id, adaSession.token)
    expect(load_.model.taskDetail).toEqual(
      TaskDetail.Loading({ taskId: writeSpec.id }),
    )
    expect(load_.model.historyDetail).toEqual(HistoryDetail.NotAsked())
    expect(load_.commands?.map(command => command.name)).toEqual([
      FetchTask.name,
    ])
  })

  test('loading another Task hides the History of the last one', () => {
    const load_ = load(loadingHistory, 'another-task', adaSession.token)
    expect(load_.model.historyDetail).toEqual(HistoryDetail.NotAsked())
  })

  test('a fetched Task is shown', () => {
    story(
      update,
      given(loadingWriteSpec),
      message(Message.SucceededFetchTask({ taskDetails: writeSpecDetails })),
      model(model => {
        expect(model.taskDetail).toEqual(
          TaskDetail.Loaded({ taskDetails: writeSpecDetails }),
        )
      }),
      expectNoOutMessage(),
    )
  })

  test('a Task fetched after moving on to another Task is ignored', () => {
    story(
      update,
      given(load(init(), 'another-task', adaSession.token).model),
      message(Message.SucceededFetchTask({ taskDetails: writeSpecDetails })),
      model(model => {
        expect(model.taskDetail).toEqual(
          TaskDetail.Loading({ taskId: 'another-task' }),
        )
      }),
    )
  })

  test('a failed fetch can be retried', () => {
    story(
      update,
      given(loadingWriteSpec),
      message(
        Message.FailedFetchTask({
          taskId: writeSpec.id,
          error: ApiError.ServerError(),
        }),
      ),
      model(model => {
        expect(model.taskDetail).toEqual(
          TaskDetail.Failed({
            taskId: writeSpec.id,
            error: ApiError.ServerError(),
          }),
        )
      }),
      message(Message.ClickedRetryFetchTask()),
      Command.expectExact(FetchTask),
      Command.resolve(
        FetchTask,
        Message.SucceededFetchTask({ taskDetails: writeSpecDetails }),
      ),
      model(model => {
        expect(model.taskDetail._tag).toBe('Loaded')
      }),
    )
  })

  test('a rejected Session while fetching expires the Session', () => {
    story(
      update,
      given(loadingWriteSpec),
      message(
        Message.FailedFetchTask({
          taskId: writeSpec.id,
          error: ApiError.Unauthorized(),
        }),
      ),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })
})

describe('task history', () => {
  test('Show History in the actions Menu fetches the History', () => {
    story(
      update,
      given(loadedWriteSpec),
      message(selectedTaskAction('ShowHistory')),
      Command.expectExact(
        FetchHistory({ token: adaSession.token, taskId: writeSpec.id }),
      ),
      model(model => {
        expect(model.historyDetail).toEqual(
          HistoryDetail.Loading({ taskId: writeSpec.id }),
        )
      }),
      Command.resolve(
        FetchHistory,
        Message.SucceededFetchHistory({
          taskId: writeSpec.id,
          historyEvents: [],
          historyNames: roadmapHistoryNames,
        }),
      ),
      model(model => {
        expect(model.historyDetail._tag).toBe('Loaded')
      }),
    )
  })

  test('Show History before the Task has loaded does nothing', () => {
    story(
      update,
      given(loadingWriteSpec),
      message(selectedTaskAction('ShowHistory')),
      Command.expectNone(),
      model(model => {
        expect(model.historyDetail).toEqual(HistoryDetail.NotAsked())
      }),
    )
  })

  test('Hide History hides it, and a late response is ignored', () => {
    story(
      update,
      given(loadingHistory),
      message(selectedTaskAction('HideHistory')),
      model(model => {
        expect(model.historyDetail).toEqual(HistoryDetail.NotAsked())
      }),
      message(
        Message.SucceededFetchHistory({
          taskId: writeSpec.id,
          historyEvents: [],
          historyNames: roadmapHistoryNames,
        }),
      ),
      model(model => {
        expect(model.historyDetail).toEqual(HistoryDetail.NotAsked())
      }),
    )
  })

  const fullPage = Array.makeBy(HISTORY_PAGE_SIZE, index =>
    historyEvent({ id: `event-${index}`, eventType: 'TitleChanged' }),
  )

  const loadedHistory = (
    historyEvents: ReadonlyArray<HistoryEvent>,
    olderHistory: OlderHistory,
  ) =>
    modifyFields(loadedWriteSpec, {
      historyDetail: () =>
        HistoryDetail.Loaded({
          taskId: writeSpec.id,
          historyEvents,
          historyNames: roadmapHistoryNames,
          olderHistory,
        }),
    })

  test('a fetched History is shown, with no older History after a short page', () => {
    const created = historyEvent({ id: 'created', eventType: 'TaskCreated' })

    story(
      update,
      given(loadingHistory),
      message(
        Message.SucceededFetchHistory({
          taskId: writeSpec.id,
          historyEvents: [created],
          historyNames: roadmapHistoryNames,
        }),
      ),
      model(model => {
        expect(model.historyDetail).toEqual(
          HistoryDetail.Loaded({
            taskId: writeSpec.id,
            historyEvents: [created],
            historyNames: roadmapHistoryNames,
            olderHistory: OlderHistory.NoneLeft(),
          }),
        )
      }),
    )
  })

  test('a full page offers older History, fetched from where it ends', () => {
    const older = historyEvent({ id: 'older', eventType: 'TaskCreated' })

    story(
      update,
      given(loadingHistory),
      message(
        Message.SucceededFetchHistory({
          taskId: writeSpec.id,
          historyEvents: fullPage,
          historyNames: roadmapHistoryNames,
        }),
      ),
      model(model => {
        expect(
          model.historyDetail._tag === 'Loaded' &&
            model.historyDetail.olderHistory,
        ).toEqual(OlderHistory.Available())
      }),
      message(Message.ClickedShowOlderHistory()),
      Command.expectExact(
        FetchOlderHistory({
          token: adaSession.token,
          taskId: writeSpec.id,
          offset: HISTORY_PAGE_SIZE,
        }),
      ),
      Command.resolve(
        FetchOlderHistory,
        Message.SucceededFetchOlderHistory({
          taskId: writeSpec.id,
          historyEvents: [older],
        }),
      ),
      model(model => {
        expect(model.historyDetail).toEqual(
          HistoryDetail.Loaded({
            taskId: writeSpec.id,
            historyEvents: [...fullPage, older],
            historyNames: roadmapHistoryNames,
            olderHistory: OlderHistory.NoneLeft(),
          }),
        )
      }),
    )
  })

  test('older History skips History Events already shown', () => {
    const shown = historyEvent({ id: 'shown', eventType: 'TitleChanged' })
    const older = historyEvent({ id: 'older', eventType: 'TaskCreated' })

    story(
      update,
      given(loadedHistory([shown], OlderHistory.Loading())),
      message(
        Message.SucceededFetchOlderHistory({
          taskId: writeSpec.id,
          historyEvents: [shown, older],
        }),
      ),
      model(model => {
        expect(
          model.historyDetail._tag === 'Loaded' &&
            Array.map(model.historyDetail.historyEvents, ({ id }) => id),
        ).toEqual(['shown', 'older'])
      }),
    )
  })

  test('older History that fails can be tried again', () => {
    story(
      update,
      given(loadedHistory(fullPage, OlderHistory.Loading())),
      message(
        Message.FailedFetchOlderHistory({
          taskId: writeSpec.id,
          error: ApiError.NetworkError(),
        }),
      ),
      model(model => {
        expect(
          model.historyDetail._tag === 'Loaded' &&
            model.historyDetail.olderHistory,
        ).toEqual(OlderHistory.Failed({ error: ApiError.NetworkError() }))
      }),
      message(Message.ClickedShowOlderHistory()),
      Command.expectExact(FetchOlderHistory),
      Command.resolve(
        FetchOlderHistory,
        Message.SucceededFetchOlderHistory({
          taskId: writeSpec.id,
          historyEvents: [],
        }),
      ),
    )
  })

  test('a failed History fetch is retried on its own', () => {
    story(
      update,
      given(loadingHistory),
      message(
        Message.FailedFetchHistory({
          taskId: writeSpec.id,
          error: ApiError.ServerError(),
        }),
      ),
      model(model => {
        expect(model.historyDetail).toEqual(
          HistoryDetail.Failed({
            taskId: writeSpec.id,
            error: ApiError.ServerError(),
          }),
        )
        expect(model.taskDetail._tag).toBe('Loaded')
      }),
      message(Message.ClickedRetryFetchHistory()),
      Command.expectExact(FetchHistory),
      Command.resolve(
        FetchHistory,
        Message.SucceededFetchHistory({
          taskId: writeSpec.id,
          historyEvents: [],
          historyNames: roadmapHistoryNames,
        }),
      ),
      model(model => {
        expect(model.historyDetail._tag).toBe('Loaded')
      }),
    )
  })

  test('a History fetched for another Task is ignored', () => {
    story(
      update,
      given(loadingHistory),
      message(
        Message.SucceededFetchHistory({
          taskId: 'another-task',
          historyEvents: [],
          historyNames: roadmapHistoryNames,
        }),
      ),
      model(model => {
        expect(model.historyDetail).toEqual(
          HistoryDetail.Loading({ taskId: writeSpec.id }),
        )
      }),
    )
  })

  test('a rejected Session while fetching History expires the Session', () => {
    story(
      update,
      given(loadingHistory),
      message(
        Message.FailedFetchHistory({
          taskId: writeSpec.id,
          error: ApiError.Unauthorized(),
        }),
      ),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })
})
