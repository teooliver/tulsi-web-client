import { Effect } from 'effect'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../../../api/client'
import { makeAccessToken } from '../../../domain/session'
import { type FakeRoute, fakeApi } from '../../../testing/fakeApi'
import { inProgress, roadmap, toDo, writeSpec } from '../../../testing/fixture'
import { FetchBoard, MoveTask } from './command'
import { Message } from './message'

const boardsPath = `/boards/${roadmap.id}`
const columnsPath = `${boardsPath}/columns`
const tasksPath = (columnId: string) => `${columnsPath}/${columnId}/tasks`

const token = makeAccessToken('jwt')

const fetchBoardAgainst = (routes: Readonly<Record<string, FakeRoute>>) =>
  Effect.runPromise(
    FetchBoard({ token, boardId: roadmap.id }).effect.pipe(
      Effect.provide(fakeApi(routes)),
    ),
  )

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

describe('FetchBoard', () => {
  test('fetches the Board, its Columns and the Tasks in each Column', async () => {
    const message = await fetchBoardAgainst({
      [boardsPath]: { status: 200, body: roadmap },
      [columnsPath]: {
        status: 200,
        body: [toDo.column, inProgress.column],
      },
      [tasksPath(toDo.column.id)]: { status: 200, body: toDo.tasks },
      [tasksPath(inProgress.column.id)]: { status: 200, body: [] },
    })

    expect(message).toEqual(
      Message.SucceededFetchBoard({
        board: roadmap,
        boardColumns: [toDo, inProgress],
      }),
    )
  })

  test('fails when the Tasks of any Column cannot be fetched', async () => {
    const message = await fetchBoardAgainst({
      [boardsPath]: { status: 200, body: roadmap },
      [columnsPath]: {
        status: 200,
        body: [toDo.column, inProgress.column],
      },
      [tasksPath(toDo.column.id)]: { status: 200, body: toDo.tasks },
      [tasksPath(inProgress.column.id)]: { status: 500, body: null },
    })

    expect(message).toEqual(
      Message.FailedFetchBoard({
        boardId: roadmap.id,
        error: ApiError.ServerError(),
      }),
    )
  })
})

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
