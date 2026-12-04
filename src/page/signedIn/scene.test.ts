import {
  Command,
  all,
  click,
  expect,
  expectAll,
  given,
  inside,
  label,
  role,
  scene,
  text,
} from 'foldkit/scene'
import { modifyFields } from 'foldkit/struct'
import { describe, test } from 'vitest'

import { ApiError } from '../../api/client'
import { AppRoute } from '../../route'
import {
  adaSession,
  done,
  inProgress,
  roadmap,
  toDo,
} from '../../testing/fixture'
import { FetchBoard, FetchBoards } from './command'
import { Message } from './message'
import { BoardDetail, BoardList, init } from './model'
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

const onRoadmap = (boardDetail: BoardDetail) =>
  modifyFields(init(AppRoute.Board({ boardId: roadmap.id }), adaSession), {
    boardDetail: () => boardDetail,
  })

describe('board page', () => {
  test('shows the Columns in Position order', () => {
    scene(
      { update, view },
      given(
        onRoadmap(
          BoardDetail.Loaded({
            board: roadmap,
            boardColumns: [done, toDo, inProgress],
          }),
        ),
      ),
      expect(role('heading', { name: 'Roadmap', level: 1 })).toExist(),
      expect(role('list', { name: 'Columns' })).toHaveText(
        /^To do.*In progress.*Done/,
      ),
    )
  })

  test('shows the Tasks in each Column', () => {
    scene(
      { update, view },
      given(
        onRoadmap(
          BoardDetail.Loaded({
            board: roadmap,
            boardColumns: [toDo, inProgress],
          }),
        ),
      ),
      expect(label('2 Tasks')).toHaveText('2'),
      inside(
        role('list', { name: 'To do Tasks' }),
        expectAll(all.role('listitem')).toHaveCount(2),
      ),
      expect(role('heading', { name: 'Write the spec', level: 3 })).toExist(),
      expect(text('Agree on scope before building')).toExist(),
      expect(
        role('heading', { name: 'Build the sidebar', level: 3 }),
      ).toExist(),
      expect(label('0 Tasks')).toExist(),
      expect(text('No Tasks')).toExist(),
    )
  })

  test('keeps Boards marked in the sidebar', () => {
    scene(
      { update, view },
      given(onRoadmap(BoardDetail.Loading())),
      expect(role('link', { name: 'Boards' })).toHaveAttr(
        'aria-current',
        'true',
      ),
      expect(role('link', { name: '← All Boards' })).toHaveAttr(
        'href',
        '/boards',
      ),
    )
  })

  test('says so when the Board has no Columns', () => {
    scene(
      { update, view },
      given(
        onRoadmap(BoardDetail.Loaded({ board: roadmap, boardColumns: [] })),
      ),
      expect(text('This Board has no Columns yet.')).toExist(),
    )
  })

  test('says so when the Board does not exist', () => {
    scene(
      { update, view },
      given(onRoadmap(BoardDetail.Failed({ error: ApiError.NotFound() }))),
      expect(text('This Board does not exist.')).toExist(),
      expect(role('button', { name: 'Try again' })).not.toExist(),
    )
  })

  test('retries after a failed fetch', () => {
    scene(
      { update, view },
      given(onRoadmap(BoardDetail.Failed({ error: ApiError.NetworkError() }))),
      click(role('button', { name: 'Try again' })),
      Command.resolve(
        FetchBoard,
        Message.SucceededFetchBoard({ board: roadmap, boardColumns: [toDo] }),
      ),
      expect(role('heading', { name: 'To do' })).toExist(),
    )
  })
})
