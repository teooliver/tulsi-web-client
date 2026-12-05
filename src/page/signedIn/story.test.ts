import {
  Command,
  expectNoOutMessage,
  expectOutMessage,
  given,
  message,
  model,
  story,
} from 'foldkit/story'
import { modifyFields } from 'foldkit/struct'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../../api/client'
import { AppRoute } from '../../route'
import { adaSession, roadmap } from '../../testing/fixture'
import * as BoardPage from './board'
import { FetchBoard } from './board/command'
import { FetchBoards } from './command'
import { Message, OutMessage } from './message'
import { BoardList, init } from './model'
import { boot, changeRoute, update } from './update'

const loadingBoards = modifyFields(init(AppRoute.Boards(), adaSession), {
  boardList: () => BoardList.Loading(),
})

describe('boards', () => {
  test('booting on Boards fetches the Boards', () => {
    const boot_ = boot(AppRoute.Boards(), adaSession)
    expect(boot_.model.boardList).toEqual(BoardList.Loading())
    expect(boot_.commands?.map(command => command.name)).toEqual([
      FetchBoards.name,
    ])
  })

  test('moving to Boards fetches the Boards', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.Home(), adaSession),
      AppRoute.Boards(),
    )
    expect(changeRoute_.model.route).toEqual(AppRoute.Boards())
    expect(changeRoute_.model.boardList).toEqual(BoardList.Loading())
    expect(changeRoute_.commands?.map(command => command.name)).toEqual([
      FetchBoards.name,
    ])
  })

  test('moving Home fetches nothing', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.Boards(), adaSession),
      AppRoute.Home(),
    )
    expect(changeRoute_.commands).toBeUndefined()
  })

  test('fetched Boards are shown', () => {
    story(
      update,
      given(loadingBoards),
      message(Message.SucceededFetchBoards({ boards: [roadmap] })),
      model(model => {
        expect(model.boardList).toEqual(BoardList.Loaded({ boards: [roadmap] }))
      }),
      expectNoOutMessage(),
    )
  })

  test('a failed fetch can be retried', () => {
    story(
      update,
      given(loadingBoards),
      message(Message.FailedFetchBoards({ error: ApiError.NetworkError() })),
      model(model => {
        expect(model.boardList).toEqual(
          BoardList.Failed({ error: ApiError.NetworkError() }),
        )
      }),
      message(Message.ClickedRetryFetchBoards()),
      model(model => {
        expect(model.boardList).toEqual(BoardList.Loading())
      }),
      Command.expectExact(FetchBoards),
      Command.resolve(
        FetchBoards,
        Message.SucceededFetchBoards({ boards: [] }),
      ),
      model(model => {
        expect(model.boardList).toEqual(BoardList.Loaded({ boards: [] }))
      }),
    )
  })

  test('a rejected Session while fetching expires the Session', () => {
    story(
      update,
      given(loadingBoards),
      message(Message.FailedFetchBoards({ error: ApiError.Unauthorized() })),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })
})

describe('board', () => {
  test('moving to a Board loads it', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.Boards(), adaSession),
      AppRoute.Board({ boardId: roadmap.id }),
    )
    expect(changeRoute_.model.boardPage.boardDetail).toEqual(
      BoardPage.BoardDetail.Loading({ boardId: roadmap.id }),
    )
    expect(changeRoute_.commands?.map(command => command.name)).toEqual([
      FetchBoard.name,
    ])
  })
})
