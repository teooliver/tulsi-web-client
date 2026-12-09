import { Effect } from 'effect'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../../../api/client'
import { makeAccessToken } from '../../../domain/session'
import { type FakeRoute, fakeApi } from '../../../testing/fakeApi'
import { inProgress, toDo, writeSpec } from '../../../testing/fixture'
import { MoveTask } from './command'
import { Message } from './message'

const token = makeAccessToken('jwt')

const moveWriteSpecAgainst = (routes: Readonly<Record<string, FakeRoute>>) =>
  Effect.runPromise(
    MoveTask({
      token,
      taskId: writeSpec.id,
      fromColumnId: toDo.column.id,
      fromIndex: 0,
      toColumnId: inProgress.column.id,
    }).effect.pipe(Effect.provide(fakeApi(routes))),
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
