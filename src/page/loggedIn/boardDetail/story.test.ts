import { AsyncData } from 'foldkit'
import { given, message, model, story } from 'foldkit/story'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../../../api/client'
import { roadmap, toDo } from '../../../testing/fixture'
import * as RemoteData from '../../../ui/remoteData'
import { FetchBoard, WaitBeforeBoardLoadingNotice } from './command'
import { Message } from './message'
import { init } from './model'
import { load, retry, update } from './update'

const loadingRoadmap = load(init(), roadmap.id).model

const loadedRoadmap = RemoteData.loaded(roadmap.id, {
  board: roadmap,
  boardColumns: [toDo],
})

describe('loading a Board', () => {
  test('fetches the Board with its Columns and Tasks', () => {
    const load_ = load(init(), roadmap.id)
    expect(load_.model).toEqual(RemoteData.loading(roadmap.id))
    expect(load_.commands?.map(command => command.name)).toEqual([
      FetchBoard.name,
      WaitBeforeBoardLoadingNotice.name,
    ])
    expect(load_.commands?.map(command => command.args)).toEqual([
      { boardId: roadmap.id },
      { boardId: roadmap.id },
    ])
  })

  test('shows the fetched Board', () => {
    story(
      update,
      given(loadingRoadmap),
      message(
        Message.SucceededFetchBoard({ board: roadmap, boardColumns: [toDo] }),
      ),
      model(model => {
        expect(model).toEqual(loadedRoadmap)
      }),
    )
  })

  test('ignores a Board that arrives after another Board was asked for', () => {
    story(
      update,
      given(load(init(), 'another-board').model),
      message(
        Message.SucceededFetchBoard({ board: roadmap, boardColumns: [toDo] }),
      ),
      message(
        Message.FailedFetchBoard({
          boardId: roadmap.id,
          error: ApiError.ServerError(),
        }),
      ),
      model(model => {
        expect(model).toEqual(RemoteData.loading('another-board'))
      }),
    )
  })

  test('records a failed fetch', () => {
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
        expect(model).toEqual(
          RemoteData.failed(roadmap.id, ApiError.ServerError()),
        )
      }),
    )
  })

  test('retry loads a failed Board again', () => {
    const retry_ = retry(RemoteData.failed(roadmap.id, ApiError.ServerError()))
    expect(retry_.model).toEqual(RemoteData.loading(roadmap.id))
    expect(retry_.commands?.map(command => command.name)).toEqual([
      FetchBoard.name,
      WaitBeforeBoardLoadingNotice.name,
    ])
  })

  test('retry does nothing unless a fetch failed', () => {
    expect(retry(init())).toEqual({ model: init() })
    expect(retry(loadingRoadmap)).toEqual({
      model: loadingRoadmap,
    })
  })
})

describe('loading the same Board again', () => {
  test('keeps it shown while it refreshes, with no loading message', () => {
    const load_ = load(loadedRoadmap, roadmap.id)
    expect(load_.model.data).toEqual(
      AsyncData.Refreshing({ data: { board: roadmap, boardColumns: [toDo] } }),
    )
    expect(load_.commands?.map(command => command.name)).toEqual([
      FetchBoard.name,
    ])
  })

  test('shows the refreshed Board', () => {
    story(
      update,
      given(load(loadedRoadmap, roadmap.id).model),
      message(
        Message.SucceededFetchBoard({ board: roadmap, boardColumns: [] }),
      ),
      model(model => {
        expect(model).toEqual(
          RemoteData.loaded(roadmap.id, { board: roadmap, boardColumns: [] }),
        )
      }),
    )
  })

  test('keeps the Board shown when the refresh fails', () => {
    story(
      update,
      given(load(loadedRoadmap, roadmap.id).model),
      message(
        Message.FailedFetchBoard({
          boardId: roadmap.id,
          error: ApiError.NetworkError(),
        }),
      ),
      model(model => {
        expect(model.data).toEqual(
          AsyncData.Stale({
            error: ApiError.NetworkError(),
            data: { board: roadmap, boardColumns: [toDo] },
          }),
        )
      }),
    )
  })

  test('drops it when another Board is loaded', () => {
    expect(load(loadedRoadmap, 'another-board').model).toEqual(
      RemoteData.loading('another-board'),
    )
  })
})

describe('the loading message', () => {
  test('is hidden while a load is quick', () => {
    expect(loadingRoadmap.loadingNotice).toEqual(
      RemoteData.LoadingNotice.Hidden(),
    )
  })

  test('shows once the load has waited long enough', () => {
    story(
      update,
      given(loadingRoadmap),
      message(
        Message.CompletedWaitBeforeBoardLoadingNotice({ boardId: roadmap.id }),
      ),
      model(model => {
        expect(model.loadingNotice).toEqual(RemoteData.LoadingNotice.Shown())
      }),
    )
  })

  test('stays hidden when the wait was for another Board', () => {
    story(
      update,
      given(loadingRoadmap),
      message(
        Message.CompletedWaitBeforeBoardLoadingNotice({
          boardId: 'another-board',
        }),
      ),
      model(model => {
        expect(model).toEqual(loadingRoadmap)
      }),
    )
  })

  test('stays hidden when the Board arrived first', () => {
    story(
      update,
      given(loadedRoadmap),
      message(
        Message.CompletedWaitBeforeBoardLoadingNotice({ boardId: roadmap.id }),
      ),
      model(model => {
        expect(model).toEqual(loadedRoadmap)
      }),
    )
  })
})
