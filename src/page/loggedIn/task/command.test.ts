import { Effect, Option } from 'effect'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../../../api/client'
import { HistoryNames } from '../../../domain/taskHistory'
import { type FakeRoute, fakeApi } from '../../../testing/fakeApi'
import {
  ada,
  assignedWriteSpec,
  buildSidebar,
  done,
  grace,
  historyEvent,
  inProgress,
  launch,
  roadmap,
  roadmapHistoryNames,
  toDo,
  urgent,
  writeSpec,
} from '../../../testing/fixture'
import { DeleteTask, FetchHistory, FetchTask } from './command'
import { Message } from './message'
import { TaskDetails } from './model'

const fetchTaskAgainst = (
  taskIdOrReference: string,
  routes: Readonly<Record<string, FakeRoute>>,
) =>
  Effect.runPromise(
    FetchTask({ taskIdOrReference }).effect.pipe(
      Effect.provide(fakeApi(routes)),
    ),
  )

const taskPath = `/tasks/${assignedWriteSpec.id}`

describe('FetchTask', () => {
  test('fetches a Task by its Task Reference', async () => {
    const message = await fetchTaskAgainst('lnch-2', {
      '/tasks/by-reference/lnch-2': { status: 200, body: buildSidebar },
      [`/tasks/${buildSidebar.id}/labels`]: { status: 200, body: [] },
    })

    expect(message).toEqual(
      Message.SucceededFetchTask({
        taskIdOrReference: 'lnch-2',
        taskDetails: TaskDetails.make({
          task: buildSidebar,
          labels: [],
          maybeAuthor: Option.none(),
          maybeAssignee: Option.none(),
          maybeProject: Option.none(),
        }),
      }),
    )
  })

  test('fetches the Task with its Author, Assignee, Project and Labels', async () => {
    const message = await fetchTaskAgainst(assignedWriteSpec.id, {
      [taskPath]: { status: 200, body: assignedWriteSpec },
      [`${taskPath}/labels`]: { status: 200, body: [urgent] },
      [`/users/${ada.id}`]: { status: 200, body: ada },
      [`/users/${grace.id}`]: { status: 200, body: grace },
      [`/projects/${launch.id}`]: { status: 200, body: launch },
    })

    expect(message).toEqual(
      Message.SucceededFetchTask({
        taskIdOrReference: assignedWriteSpec.id,
        taskDetails: TaskDetails.make({
          task: assignedWriteSpec,
          labels: [urgent],
          maybeAuthor: Option.some(ada),
          maybeAssignee: Option.some(grace),
          maybeProject: Option.some(launch),
        }),
      }),
    )
  })

  test('fetches nothing more for a Task that refers to nothing', async () => {
    const message = await fetchTaskAgainst(buildSidebar.id, {
      [`/tasks/${buildSidebar.id}`]: { status: 200, body: buildSidebar },
      [`/tasks/${buildSidebar.id}/labels`]: { status: 200, body: [] },
    })

    expect(message).toEqual(
      Message.SucceededFetchTask({
        taskIdOrReference: buildSidebar.id,
        taskDetails: TaskDetails.make({
          task: buildSidebar,
          labels: [],
          maybeAuthor: Option.none(),
          maybeAssignee: Option.none(),
          maybeProject: Option.none(),
        }),
      }),
    )
  })

  test('shows a Task whose Assignee or Project no longer exists', async () => {
    const message = await fetchTaskAgainst(assignedWriteSpec.id, {
      [taskPath]: { status: 200, body: assignedWriteSpec },
      [`${taskPath}/labels`]: { status: 200, body: [] },
      [`/users/${ada.id}`]: { status: 200, body: ada },
    })

    expect(message).toEqual(
      Message.SucceededFetchTask({
        taskIdOrReference: assignedWriteSpec.id,
        taskDetails: TaskDetails.make({
          task: assignedWriteSpec,
          labels: [],
          maybeAuthor: Option.some(ada),
          maybeAssignee: Option.none(),
          maybeProject: Option.none(),
        }),
      }),
    )
  })

  test('fails when the Task does not exist', async () => {
    const message = await fetchTaskAgainst(assignedWriteSpec.id, {})

    expect(message).toEqual(
      Message.FailedFetchTask({
        taskIdOrReference: assignedWriteSpec.id,
        error: ApiError.NotFound(),
      }),
    )
  })

  test('fails when something it refers to cannot be fetched', async () => {
    const message = await fetchTaskAgainst(assignedWriteSpec.id, {
      [taskPath]: { status: 200, body: assignedWriteSpec },
      [`${taskPath}/labels`]: { status: 200, body: [] },
      [`/users/${ada.id}`]: { status: 200, body: ada },
      [`/users/${grace.id}`]: { status: 500, body: null },
      [`/projects/${launch.id}`]: { status: 200, body: launch },
    })

    expect(message).toEqual(
      Message.FailedFetchTask({
        taskIdOrReference: assignedWriteSpec.id,
        error: ApiError.ServerError(),
      }),
    )
  })
})

describe('FetchHistory', () => {
  test('fetches the History with every name it can refer to', async () => {
    const moved = historyEvent({
      id: 'moved',
      eventType: 'ColumnChanged',
      oldValue: toDo.column.id,
      newValue: inProgress.column.id,
    })

    const message = await Effect.runPromise(
      FetchHistory({ taskId: writeSpec.id }).effect.pipe(
        Effect.provide(
          fakeApi({
            [`/tasks/${writeSpec.id}/history`]: { status: 200, body: [moved] },
            '/users': { status: 200, body: [ada, grace] },
            '/projects': { status: 200, body: [launch] },
            '/boards': { status: 200, body: [roadmap] },
            [`/boards/${roadmap.id}/columns`]: {
              status: 200,
              body: [toDo.column, inProgress.column, done.column],
            },
          }),
        ),
      ),
    )

    expect(message).toEqual(
      Message.SucceededFetchHistory({
        taskId: writeSpec.id,
        historyEvents: [moved],
        historyNames: HistoryNames.make(roadmapHistoryNames),
      }),
    )
  })

  test('fails when a name cannot be fetched', async () => {
    const message = await Effect.runPromise(
      FetchHistory({ taskId: writeSpec.id }).effect.pipe(
        Effect.provide(
          fakeApi({
            [`/tasks/${writeSpec.id}/history`]: { status: 200, body: [] },
            '/users': { status: 500, body: null },
            '/projects': { status: 200, body: [] },
            '/boards': { status: 200, body: [] },
          }),
        ),
      ),
    )

    expect(message).toEqual(
      Message.FailedFetchHistory({
        taskId: writeSpec.id,
        error: ApiError.ServerError(),
      }),
    )
  })
})

describe('DeleteTask', () => {
  const inToDo = { ...writeSpec, column_id: toDo.column.id }

  const deleteAgainst = (
    maybeColumnId: Option.Option<string>,
    routes: Readonly<Record<string, FakeRoute>>,
  ) =>
    Effect.runPromise(
      DeleteTask({ taskId: inToDo.id, maybeColumnId }).effect.pipe(
        Effect.provide(fakeApi(routes)),
      ),
    )

  const boardRoutes: Readonly<Record<string, FakeRoute>> = {
    '/boards': { status: 200, body: [roadmap] },
    [`/boards/${roadmap.id}/columns`]: {
      status: 200,
      body: [toDo.column, inProgress.column, done.column],
    },
  }

  test('deletes the Task and finds the Board it was on', async () => {
    const message = await deleteAgainst(Option.some(toDo.column.id), {
      [`/tasks/${inToDo.id}`]: { status: 204, body: null },
      ...boardRoutes,
    })

    expect(message).toEqual(
      Message.SucceededDeleteTask({
        taskId: inToDo.id,
        maybeBoardId: Option.some(roadmap.id),
      }),
    )
  })

  test('a Task in no Column was on no Board', async () => {
    const message = await deleteAgainst(Option.none(), {
      [`/tasks/${inToDo.id}`]: { status: 204, body: null },
    })

    expect(message).toEqual(
      Message.SucceededDeleteTask({
        taskId: inToDo.id,
        maybeBoardId: Option.none(),
      }),
    )
  })

  test('a Board that cannot be found does not undo the delete', async () => {
    const message = await deleteAgainst(Option.some(toDo.column.id), {
      [`/tasks/${inToDo.id}`]: { status: 204, body: null },
      '/boards': { status: 500, body: null },
    })

    expect(message).toEqual(
      Message.SucceededDeleteTask({
        taskId: inToDo.id,
        maybeBoardId: Option.none(),
      }),
    )
  })

  test('a failed delete says why', async () => {
    const message = await deleteAgainst(Option.some(toDo.column.id), {
      [`/tasks/${inToDo.id}`]: { status: 500, body: null },
    })

    expect(message).toEqual(
      Message.FailedDeleteTask({
        taskId: inToDo.id,
        error: ApiError.ServerError(),
      }),
    )
  })
})
