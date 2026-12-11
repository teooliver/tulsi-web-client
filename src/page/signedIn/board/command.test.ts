import { Effect, Option } from 'effect'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../../../api/client'
import { makeAccessToken } from '../../../domain/session'
import { type FakeRoute, fakeApi } from '../../../testing/fakeApi'
import {
  buildSidebar,
  inProgress,
  toDo,
  writeSpec,
} from '../../../testing/fixture'
import { MoveTask } from './command'
import { Message } from './message'

const token = makeAccessToken('jwt')

const moveWriteSpecAgainst = (
  routes: Readonly<Record<string, FakeRoute>>,
  maybeBeforeTaskId: Option.Option<string> = Option.none(),
  sentBodies?: Array<unknown>,
) =>
  Effect.runPromise(
    MoveTask({
      token,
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
