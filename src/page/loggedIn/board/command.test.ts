import { Effect, Option } from 'effect'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../../../api/client'
import { type FakeRoute, fakeApi } from '../../../testing/fakeApi'
import {
  ada,
  buildSidebar,
  grace,
  inProgress,
  toDo,
  writeSpec,
} from '../../../testing/fixture'
import { FetchUsers, MoveTask } from './command'
import { Message } from './message'

const moveWriteSpecAgainst = (
  routes: Readonly<Record<string, FakeRoute>>,
  maybeBeforeTaskId: Option.Option<string> = Option.none(),
  sentBodies?: Array<unknown>,
) =>
  Effect.runPromise(
    MoveTask({
      taskId: writeSpec.id,
      fromColumnId: toDo.column.id,
      fromIndex: 0,
      toColumnId: inProgress.column.id,
      maybeBeforeTaskId,
    }).effect.pipe(Effect.provide(fakeApi(routes, sentBodies))),
  )

const movePath = `/tasks/${writeSpec.id}/move`

describe('MoveTask', () => {
  test('records the Move with the API', async () => {
    const movedTask = { ...writeSpec, column_id: inProgress.column.id }

    const message = await moveWriteSpecAgainst({
      [movePath]: { status: 200, body: movedTask },
    })

    expect(message).toEqual(Message.SucceededMoveTask({ task: movedTask }))
  })

  test('names the Task to go above, or none to go to the bottom', async () => {
    const sentBodies: Array<unknown> = []
    const routes = { [movePath]: { status: 200, body: writeSpec } }

    await moveWriteSpecAgainst(routes, Option.some(buildSidebar.id), sentBodies)
    await moveWriteSpecAgainst(routes, Option.none(), sentBodies)

    expect(sentBodies).toEqual([
      { column_id: inProgress.column.id, before_task_id: buildSidebar.id },
      { column_id: inProgress.column.id, before_task_id: null },
    ])
  })

  test('reports where the Task came from when the Move fails', async () => {
    const message = await moveWriteSpecAgainst({
      [movePath]: { status: 500, body: null },
    })

    expect(message).toEqual(
      Message.FailedMoveTask({
        taskId: writeSpec.id,
        fromColumnId: toDo.column.id,
        fromIndex: 0,
        error: ApiError.ServerError(),
      }),
    )
  })
})

describe('FetchUsers', () => {
  const fetchUsersAgainst = (route: FakeRoute) =>
    Effect.runPromise(
      FetchUsers().effect.pipe(Effect.provide(fakeApi({ '/users': route }))),
    )

  test('fetches every User', async () => {
    expect(
      await fetchUsersAgainst({ status: 200, body: [ada, grace] }),
    ).toEqual(Message.SucceededFetchUsers({ users: [ada, grace] }))
  })

  test('reports a failed fetch', async () => {
    expect(await fetchUsersAgainst({ status: 500, body: null })).toEqual(
      Message.FailedFetchUsers({ error: ApiError.ServerError() }),
    )
  })
})
