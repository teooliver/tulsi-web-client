import { Option } from 'effect'
import { fromString } from 'foldkit/url'
import { describe, expect, test } from 'vitest'

import { AppRoute, projectRouter, urlToAppRoute } from './route'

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
      AppRoute.Project({
        projectId: '3a7b9c1d-2e4f-4a6b-8c0d-1e2f3a4b5c60',
        search: '',
        page: 1,
      }),
    )
  })

  test('a page of a Project', () => {
    expect(routeOf('/projects/p1?page=2')).toEqual(
      AppRoute.Project({ projectId: 'p1', search: '', page: 2 }),
    )
  })

  test('a missing or invalid page is the first page', () => {
    for (const search of ['', '?page=', '?page=0', '?page=-1', '?page=two']) {
      expect(routeOf(`/projects/p1${search}`)).toEqual(
        AppRoute.Project({ projectId: 'p1', search: '', page: 1 }),
      )
    }
  })

  test('a search in a Project, without surrounding spaces', () => {
    expect(routeOf('/projects/p1?q=%20log%20in%20&page=2')).toEqual(
      AppRoute.Project({ projectId: 'p1', search: 'log in', page: 2 }),
    )
    expect(routeOf('/projects/p1?q=%20')).toEqual(
      AppRoute.Project({ projectId: 'p1', search: '', page: 1 }),
    )
  })

  test('a link to a search reads back as the same search', () => {
    const route = { projectId: 'p1', search: '100% a&b=c #1 é', page: 2 }
    expect(routeOf(projectRouter(route))).toEqual(AppRoute.Project(route))
  })

  test('a link leaves out the first page', () => {
    expect(projectRouter({ projectId: 'p1', search: '', page: 1 })).toBe(
      '/projects/p1',
    )
    expect(projectRouter({ projectId: 'p1', search: '', page: 2 })).toBe(
      '/projects/p1?page=2',
    )
  })
})
