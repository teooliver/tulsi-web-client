import { Array, Option } from 'effect'
import { AsyncData } from 'foldkit'
import {
  Command,
  expectNoOutMessage,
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
  assignedWriteSpec,
  grace,
  historyEvent,
  launch,
  roadmapHistoryNames,
  urgent,
  writeSpec,
} from '../../../testing/fixture'
import * as RemoteData from '../../../ui/remoteData'
import {
  FetchHistory,
  FetchOlderHistory,
  FetchTask,
  HISTORY_PAGE_SIZE,
  WaitBeforeHistoryLoadingNotice,
  WaitBeforeTaskLoadingNotice,
} from './command'
import { Message } from './message'
import { type Model, OlderHistory, TaskDetails, init } from './model'
import { load, update as taskUpdate } from './update'

const update = (model: Model, message: Message) => taskUpdate(model, message)

const loadingWriteSpec = load(init(), writeSpec.id).model

const writeSpecDetails = TaskDetails.make({
  task: assignedWriteSpec,
  labels: [urgent],
  maybeAuthor: Option.some(ada),
  maybeAssignee: Option.some(grace),
  maybeProject: Option.some(launch),
})

const loadedWriteSpec = modifyFields(loadingWriteSpec, {
  taskDetail: () =>
    RemoteData.loaded(writeSpecDetails.task.id, writeSpecDetails),
})

const loadingHistory = modifyFields(loadedWriteSpec, {
  historyDetail: () => RemoteData.loading(writeSpec.id),
})

const selectedTaskAction = (item: 'ShowHistory' | 'HideHistory') =>
  Message.GotActionsMenuMessage({
    message: Menu.Message.SelectedItem({ index: 0, item }),
  })

describe('task page', () => {
  test('loading a Task fetches it, without its History', () => {
    const load_ = load(init(), writeSpec.id)
    expect(load_.model.taskDetail).toEqual(RemoteData.loading(writeSpec.id))
    expect(load_.model.historyDetail).toEqual(RemoteData.idle())
    expect(load_.commands?.map(command => command.name)).toEqual([
      FetchTask.name,
      WaitBeforeTaskLoadingNotice.name,
    ])
  })

  test('loading the shown Task again keeps it while it refreshes', () => {
    const load_ = load(loadedWriteSpec, writeSpec.id)
    expect(load_.model.taskDetail.data).toEqual(
      AsyncData.Refreshing({ data: writeSpecDetails }),
    )
    expect(load_.commands?.map(command => command.name)).toEqual([
      FetchTask.name,
    ])
  })

  test('the loading message shows once the Task has taken long enough', () => {
    story(
      update,
      given(loadingWriteSpec),
      message(
        Message.CompletedWaitBeforeTaskLoadingNotice({
          taskIdOrReference: writeSpec.id,
        }),
      ),
      model(model => {
        expect(model.taskDetail.loadingNotice).toEqual(
          RemoteData.LoadingNotice.Shown(),
        )
      }),
    )
  })

  test('loading another Task hides the History of the last one', () => {
    const load_ = load(loadingHistory, 'another-task')
    expect(load_.model.historyDetail).toEqual(RemoteData.idle())
  })

  test('a fetched Task is shown', () => {
    story(
      update,
      given(loadingWriteSpec),
      message(
        Message.SucceededFetchTask({
          taskIdOrReference: writeSpec.id,
          taskDetails: writeSpecDetails,
        }),
      ),
      model(model => {
        expect(model.taskDetail).toEqual(
          RemoteData.loaded(writeSpecDetails.task.id, writeSpecDetails),
        )
      }),
      expectNoOutMessage(),
    )
  })

  test('a Task fetched after moving on to another Task is ignored', () => {
    story(
      update,
      given(load(init(), 'another-task').model),
      message(
        Message.SucceededFetchTask({
          taskIdOrReference: writeSpec.id,
          taskDetails: writeSpecDetails,
        }),
      ),
      model(model => {
        expect(model.taskDetail).toEqual(RemoteData.loading('another-task'))
      }),
    )
  })

  test('a failed fetch can be retried', () => {
    story(
      update,
      given(loadingWriteSpec),
      message(
        Message.FailedFetchTask({
          taskIdOrReference: writeSpec.id,
          error: ApiError.ServerError(),
        }),
      ),
      model(model => {
        expect(model.taskDetail).toEqual(
          RemoteData.failed(writeSpec.id, ApiError.ServerError()),
        )
      }),
      message(Message.ClickedRetryFetchTask()),
      Command.expectExact(FetchTask, WaitBeforeTaskLoadingNotice),
      Command.resolve(
        FetchTask,
        Message.SucceededFetchTask({
          taskIdOrReference: writeSpec.id,
          taskDetails: writeSpecDetails,
        }),
      ),
      Command.resolve(
        WaitBeforeTaskLoadingNotice,
        Message.CompletedWaitBeforeTaskLoadingNotice({
          taskIdOrReference: writeSpec.id,
        }),
      ),
      model(model => {
        expect(AsyncData.isSuccess(model.taskDetail.data)).toBe(true)
      }),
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
        FetchHistory({ taskId: writeSpec.id }),
        WaitBeforeHistoryLoadingNotice({ taskId: writeSpec.id }),
      ),
      model(model => {
        expect(model.historyDetail).toEqual(RemoteData.loading(writeSpec.id))
      }),
      Command.resolve(
        WaitBeforeHistoryLoadingNotice,
        Message.CompletedWaitBeforeHistoryLoadingNotice({
          taskId: writeSpec.id,
        }),
      ),
      model(model => {
        expect(model.historyDetail.loadingNotice).toEqual(
          RemoteData.LoadingNotice.Shown(),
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
        expect(AsyncData.isSuccess(model.historyDetail.data)).toBe(true)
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
        expect(model.historyDetail).toEqual(RemoteData.idle())
      }),
    )
  })

  test('Hide History hides it, and a late response is ignored', () => {
    story(
      update,
      given(loadingHistory),
      message(selectedTaskAction('HideHistory')),
      model(model => {
        expect(model.historyDetail).toEqual(RemoteData.idle())
      }),
      message(
        Message.SucceededFetchHistory({
          taskId: writeSpec.id,
          historyEvents: [],
          historyNames: roadmapHistoryNames,
        }),
      ),
      model(model => {
        expect(model.historyDetail).toEqual(RemoteData.idle())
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
        RemoteData.loaded(writeSpec.id, {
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
          RemoteData.loaded(writeSpec.id, {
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
          Option.map(
            RemoteData.getData(model.historyDetail),
            ({ olderHistory }) => olderHistory,
          ),
        ).toEqual(Option.some(OlderHistory.Available()))
      }),
      message(Message.ClickedShowOlderHistory()),
      Command.expectExact(
        FetchOlderHistory({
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
          RemoteData.loaded(writeSpec.id, {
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
          Option.map(
            RemoteData.getData(model.historyDetail),
            ({ historyEvents }) => Array.map(historyEvents, ({ id }) => id),
          ),
        ).toEqual(Option.some(['shown', 'older']))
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
          Option.map(
            RemoteData.getData(model.historyDetail),
            ({ olderHistory }) => olderHistory,
          ),
        ).toEqual(
          Option.some(OlderHistory.Failed({ error: ApiError.NetworkError() })),
        )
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
          RemoteData.failed(writeSpec.id, ApiError.ServerError()),
        )
        expect(AsyncData.isSuccess(model.taskDetail.data)).toBe(true)
      }),
      message(Message.ClickedRetryFetchHistory()),
      Command.expectExact(FetchHistory, WaitBeforeHistoryLoadingNotice),
      Command.resolve(
        FetchHistory,
        Message.SucceededFetchHistory({
          taskId: writeSpec.id,
          historyEvents: [],
          historyNames: roadmapHistoryNames,
        }),
      ),
      Command.resolve(
        WaitBeforeHistoryLoadingNotice,
        Message.CompletedWaitBeforeHistoryLoadingNotice({
          taskId: writeSpec.id,
        }),
      ),
      model(model => {
        expect(AsyncData.isSuccess(model.historyDetail.data)).toBe(true)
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
        expect(model.historyDetail).toEqual(RemoteData.loading(writeSpec.id))
      }),
    )
  })
})
