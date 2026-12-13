import { Option, Result } from 'effect'
import { AsyncData } from 'foldkit'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../api/client'
import {
  LoadingNotice,
  failed,
  failedKey,
  getData,
  idle,
  isLoadingFor,
  load,
  loaded,
  loading,
  loadingNoticeWait,
  mapData,
  reload,
  settle,
  settleFor,
  showLoadingNotice,
  showLoadingNoticeFor,
  unkeyed,
} from './remoteData'

describe('Remote', () => {
  test('starts with nothing loaded', () => {
    expect(idle()).toEqual({
      maybeKey: Option.none(),
      data: AsyncData.Idle(),
      loadingNotice: LoadingNotice.Hidden(),
    })
  })

  test('a load is waiting for its own key only', () => {
    const loading_ = load(idle(), 'board-1')
    expect(isLoadingFor(loading_, 'board-1')).toBe(true)
    expect(isLoadingFor(loading_, 'board-2')).toBe(false)
  })

  test('the response for the key being loaded settles it', () => {
    expect(settleFor(loading('board-1'), 'board-1', Result.succeed(3))).toEqual(
      loaded('board-1', 3),
    )
    expect(
      settleFor(
        loading<number>('board-1'),
        'board-1',
        Result.fail(ApiError.NotFound()),
      ),
    ).toEqual(failed('board-1', ApiError.NotFound()))
  })

  test('a response for another key is ignored', () => {
    const loading_ = loading<number>('board-2')
    expect(settleFor(loading_, 'board-1', Result.succeed(3))).toBe(loading_)
  })

  test('a response that arrives when nothing is loading is ignored', () => {
    const loaded_ = loaded('board-1', 3)
    expect(settleFor(loaded_, 'board-1', Result.succeed(4))).toBe(loaded_)
    expect(settle(loaded_, Result.succeed(4))).toBe(loaded_)
  })

  test('mapData changes the loaded data and keeps the key', () => {
    expect(mapData(loaded('board-1', 3), count => count + 1)).toEqual(
      loaded('board-1', 4),
    )
  })

  test('failedKey is the key of a failed load only', () => {
    expect(failedKey(failed('board-1', ApiError.ServerError()))).toEqual(
      Option.some('board-1'),
    )
    expect(failedKey(loading('board-1'))).toEqual(Option.none())
  })

  test('getData is the loaded data, if any', () => {
    expect(getData(loaded('board-1', 3))).toEqual(Option.some(3))
    expect(getData(loading('board-1'))).toEqual(Option.none())
  })
})

describe('loading again', () => {
  test('keeps the data loaded for the same key while it refreshes', () => {
    expect(load(loaded('board-1', 3), 'board-1').data).toEqual(
      AsyncData.Refreshing({ data: 3 }),
    )
  })

  test('drops the data loaded for another key', () => {
    expect(load(loaded('board-1', 3), 'board-2')).toEqual(loading('board-2'))
  })

  test('starts over after a failed load', () => {
    expect(load(failed('board-1', ApiError.ServerError()), 'board-1')).toEqual(
      loading('board-1'),
    )
  })

  test('reloads a list without a key, keeping its data', () => {
    expect(reload(unkeyed(AsyncData.Success({ data: [1] })))).toEqual(
      unkeyed(AsyncData.Refreshing({ data: [1] })),
    )
    expect(reload(idle())).toEqual(unkeyed(AsyncData.Loading()))
  })

  test('a failed refresh keeps the data', () => {
    expect(
      settle(
        reload(unkeyed(AsyncData.Success({ data: 3 }))),
        Result.fail(ApiError.NetworkError()),
      ),
    ).toEqual(
      unkeyed(AsyncData.Stale({ error: ApiError.NetworkError(), data: 3 })),
    )
  })
})

describe('the loading notice', () => {
  test('is waited for when a load starts waiting for data', () => {
    const toWait = () => 'wait'
    expect(loadingNoticeWait(idle(), loading('board-1'), toWait)).toEqual([
      'wait',
    ])
    expect(
      loadingNoticeWait(loading('board-1'), loading('board-2'), toWait),
    ).toEqual(['wait'])
  })

  test('is not waited for when refreshing shown data', () => {
    const loaded_ = loaded('board-1', 3)
    expect(
      loadingNoticeWait(loaded_, load(loaded_, 'board-1'), () => 'wait'),
    ).toEqual([])
  })

  test('is not waited for again while the same load is waiting', () => {
    const loading_ = unkeyed(AsyncData.Loading())
    expect(loadingNoticeWait(loading_, reload(loading_), () => 'wait')).toEqual(
      [],
    )
  })

  test('shows while there is nothing to show yet', () => {
    expect(showLoadingNotice(loading('board-1')).loadingNotice).toEqual(
      LoadingNotice.Shown(),
    )
  })

  test('stays hidden once the load has settled or is refreshing', () => {
    const loaded_ = loaded('board-1', 3)
    expect(showLoadingNotice(loaded_)).toBe(loaded_)
    const refreshing = load(loaded_, 'board-1')
    expect(showLoadingNotice(refreshing)).toBe(refreshing)
  })

  test('stays hidden when the wait was for another key', () => {
    const loading_ = loading('board-2')
    expect(showLoadingNoticeFor(loading_, 'board-1')).toBe(loading_)
  })

  test('hides again when a load settles', () => {
    expect(
      settle(showLoadingNotice(loading('board-1')), Result.succeed(3)),
    ).toEqual(loaded('board-1', 3))
  })

  test('stays shown when a slow first load is asked for again', () => {
    const shown = showLoadingNotice(unkeyed(AsyncData.Loading()))
    expect(reload(shown)).toBe(shown)
  })
})
