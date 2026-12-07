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
      AppRoute.BoardTask({ boardId: 'b1', taskId: 't1' }),
    )
  })
})

describe('project routes', () => {
  test('the Projects', () => {
    expect(routeOf('/projects')).toEqual(AppRoute.Projects())
  })
})
