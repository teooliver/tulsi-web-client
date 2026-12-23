import { Effect } from 'effect'
import { describe, expect, test } from 'vitest'

import { ALL_TASKS, type ShownTasks } from '../../../domain/shownTasks'
import { fakeApi } from '../../../testing/fakeApi'
import {
  launch,
  roadmap,
  toDo,
  writeSpecOnLaunch,
} from '../../../testing/fixture'
import { FetchProject } from './command'
import { Message } from './message'
import { ProjectDetails } from './model'

const fetchLaunch = (shownTasks: ShownTasks, sentQueries: Array<string>) =>
  Effect.runPromise(
    FetchProject({ projectId: launch.id, shownTasks }).effect.pipe(
      Effect.provide(
        fakeApi(
          {
            [`/projects/${launch.id}`]: { status: 200, body: launch },
            [`/projects/${launch.id}/tasks`]: {
              status: 200,
              body: { tasks: [writeSpecOnLaunch], total: 21 },
            },
          },
          [],
          [],
          sentQueries,
        ),
      ),
    ),
  )

describe('FetchProject', () => {
  test('asks only for the Tasks to show', async () => {
    const shownTasks = {
      search: 'spec',
      boardId: roadmap.id,
      columnId: toDo.column.id,
      page: 2,
    }
    const sentQueries: Array<string> = []

    const message = await fetchLaunch(shownTasks, sentQueries)

    expect(message).toEqual(
      Message.SucceededFetchProject({
        projectId: launch.id,
        projectDetails: ProjectDetails.make({
          project: launch,
          shownTasks,
          tasks: [writeSpecOnLaunch],
          totalTasks: 21,
        }),
      }),
    )
    expect(sentQueries.map(query => new URLSearchParams(query))).toEqual([
      new URLSearchParams({
        limit: '20',
        offset: '20',
        q: 'spec',
        board_id: roadmap.id,
        column_id: toDo.column.id,
      }),
    ])
  })

  test('leaves out what narrows nothing', async () => {
    const sentQueries: Array<string> = []

    await fetchLaunch(ALL_TASKS, sentQueries)

    expect(sentQueries.map(query => new URLSearchParams(query))).toEqual([
      new URLSearchParams({ limit: '20', offset: '0' }),
    ])
  })
})
