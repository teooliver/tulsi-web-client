import { Option } from 'effect'
import { fromString } from 'foldkit/url'
import { describe, expect, test } from 'vitest'

import { AppRoute, urlToAppRoute } from './route'

const routeOf = (raw: string): AppRoute =>
  urlToAppRoute(
    Option.getOrThrowWith(
      fromString(`http://localhost${raw}`),
      () => new Error(`Failed to parse url: ${raw}`),
    ),
  )

describe('board routes', () => {
  test('a Board', () => {
    expect(routeOf('/boards/b1')).toEqual(AppRoute.Board({ boardId: 'b1' }))
  })

  test('a Board config', () => {
    expect(routeOf('/boards/b1/config')).toEqual(
      AppRoute.BoardConfig({ boardId: 'b1' }),
    )
  })

  test('a Task over its Board', () => {
    expect(routeOf('/boards/b1/tasks/t1')).toEqual(
      AppRoute.BoardTask({ boardId: 'b1', taskIdOrReference: 't1' }),
    )
  })
})

describe('task routes', () => {
  test('a Task by its Task Reference', () => {
    expect(routeOf('/tasks/WEB-42')).toEqual(
      AppRoute.Task({ taskIdOrReference: 'WEB-42' }),
    )
  })

  test('a Task by its id, from an old link', () => {
    expect(routeOf('/tasks/9c4e1a2b-3d5f-4a6b-8c7d-1e2f3a4b5c01')).toEqual(
      AppRoute.Task({
        taskIdOrReference: '9c4e1a2b-3d5f-4a6b-8c7d-1e2f3a4b5c01',
      }),
    )
  })
})

describe('project routes', () => {
  test('the Projects', () => {
    expect(routeOf('/projects')).toEqual(AppRoute.Projects())
  })

  test('a Project, by its id', () => {
    expect(routeOf('/projects/3a7b9c1d-2e4f-4a6b-8c0d-1e2f3a4b5c60')).toEqual(
      AppRoute.Project({ projectId: '3a7b9c1d-2e4f-4a6b-8c0d-1e2f3a4b5c60' }),
    )
  })
})
