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
import { adaSession, roadmap, toDo } from '../../testing/fixture'
import { FetchBoard, FetchBoards } from './command'
import { Message, OutMessage } from './message'
import { BoardDetail, BoardList, init } from './model'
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

const roadmapRoute = AppRoute.Board({ boardId: roadmap.id })

const loadingRoadmap = modifyFields(init(roadmapRoute, adaSession), {
  boardDetail: () => BoardDetail.Loading(),
})

describe('board', () => {
  test('moving to a Board fetches it with its Columns', () => {
    const changeRoute_ = changeRoute(
      init(AppRoute.Boards(), adaSession),
      roadmapRoute,
    )
    expect(changeRoute_.model.boardDetail).toEqual(BoardDetail.Loading())
    expect(changeRoute_.commands?.map(command => command.args)).toEqual([
      { token: adaSession.token, boardId: roadmap.id },
    ])
  })

  test('the fetched Board is shown', () => {
    story(
      update,
      given(loadingRoadmap),
      message(
        Message.SucceededFetchBoard({ board: roadmap, boardColumns: [toDo] }),
      ),
      model(model => {
        expect(model.boardDetail).toEqual(
          BoardDetail.Loaded({ board: roadmap, boardColumns: [toDo] }),
        )
      }),
    )
  })

  test('a Board that arrives after moving to another Board is ignored', () => {
    story(
      update,
      given(
        modifyFields(loadingRoadmap, {
          route: () => AppRoute.Board({ boardId: 'another-board' }),
        }),
      ),
      message(
        Message.SucceededFetchBoard({ board: roadmap, boardColumns: [] }),
      ),
      model(model => {
        expect(model.boardDetail).toEqual(BoardDetail.Loading())
      }),
    )
  })

  test('a failed fetch can be retried', () => {
    story(
      update,
      given(loadingRoadmap),
      message(
        Message.FailedFetchBoard({
          boardId: roadmap.id,
          error: ApiError.ServerError(),
        }),
      ),
      model(model => {
        expect(model.boardDetail).toEqual(
          BoardDetail.Failed({ error: ApiError.ServerError() }),
        )
      }),
      message(Message.ClickedRetryFetchBoard({ boardId: roadmap.id })),
      Command.expectExact(FetchBoard),
      Command.resolve(
        FetchBoard,
        Message.SucceededFetchBoard({ board: roadmap, boardColumns: [] }),
      ),
      model(model => {
        expect(model.boardDetail).toEqual(
          BoardDetail.Loaded({ board: roadmap, boardColumns: [] }),
        )
      }),
    )
  })

  test('a rejected Session while fetching expires the Session', () => {
    story(
      update,
      given(loadingRoadmap),
      message(
        Message.FailedFetchBoard({
          boardId: roadmap.id,
          error: ApiError.Unauthorized(),
        }),
      ),
      expectOutMessage(OutMessage.ExpiredSession()),
    )
  })
})
