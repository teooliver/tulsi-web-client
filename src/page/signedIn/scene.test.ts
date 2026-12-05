import { Command, click, expect, given, role, scene, text } from 'foldkit/scene'
import { modifyFields } from 'foldkit/struct'
import { describe, test } from 'vitest'

import { ApiError } from '../../api/client'
import { AppRoute } from '../../route'
import { adaSession, roadmap } from '../../testing/fixture'
import { FetchBoards } from './command'
import { Message } from './message'
import { BoardList, init } from './model'
import { update } from './update'
import { view } from './view'

const onBoards = (boardList: BoardList) =>
  modifyFields(init(AppRoute.Boards(), adaSession), {
    boardList: () => boardList,
  })

describe('boards page', () => {
  test('the sidebar marks Boards as the current page', () => {
    scene(
      { update, view },
      given(onBoards(BoardList.Loading())),
      expect(role('link', { name: 'Boards' })).toHaveAttr(
        'aria-current',
        'page',
      ),
      expect(role('link', { name: 'Home' })).not.toHaveAttr('aria-current'),
      expect(text('Loading Boards…')).toExist(),
    )
  })

  test('lists each Board with its description', () => {
    scene(
      { update, view },
      given(onBoards(BoardList.Loaded({ boards: [roadmap] }))),
      expect(role('link', { name: /Roadmap/ })).toHaveAttr(
        'href',
        `/boards/${roadmap.id}`,
      ),
      expect(text('What we are building next')).toExist(),
    )
  })

  test('says so when there are no Boards', () => {
    scene(
      { update, view },
      given(onBoards(BoardList.Loaded({ boards: [] }))),
      expect(text('You have no Boards yet.')).toExist(),
    )
  })

  test('retries after a failed fetch', () => {
    scene(
      { update, view },
      given(onBoards(BoardList.Failed({ error: ApiError.ServerError() }))),
      expect(role('alert')).toContainText('The Boards could not be loaded.'),
      click(role('button', { name: 'Try again' })),
      Command.resolve(
        FetchBoards,
        Message.SucceededFetchBoards({ boards: [roadmap] }),
      ),
      expect(role('heading', { name: 'Roadmap' })).toExist(),
    )
  })
})

describe('board page', () => {
  test('keeps Boards marked in the sidebar', () => {
    scene(
      { update, view },
      given(init(AppRoute.Board({ boardId: roadmap.id }), adaSession)),
      expect(role('link', { name: 'Boards' })).toHaveAttr(
        'aria-current',
        'true',
      ),
    )
  })
})
