import { Option, Result } from 'effect'
import { AsyncData } from 'foldkit'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../api/client'
import {
  failedKey,
  getData,
  idle,
  isLoadingFor,
  load,
  mapData,
  settleFor,
} from './remoteData'

describe('ForKey', () => {
  test('starts with nothing loaded', () => {
    expect(idle()).toEqual({ maybeKey: Option.none(), data: AsyncData.Idle() })
  })

  test('a load is waiting for its own key only', () => {
    const loading = load('board-1')
    expect(isLoadingFor(loading, 'board-1')).toBe(true)
    expect(isLoadingFor(loading, 'board-2')).toBe(false)
  })

  test('the response for the key being loaded settles it', () => {
    expect(settleFor(load('board-1'), 'board-1', Result.succeed(3))).toEqual({
      maybeKey: Option.some('board-1'),
      data: AsyncData.Success({ data: 3 }),
    })
    expect(
      settleFor(
        load<number>('board-1'),
        'board-1',
        Result.fail(ApiError.NotFound()),
      ),
    ).toEqual({
      maybeKey: Option.some('board-1'),
      data: AsyncData.Failure({ error: ApiError.NotFound() }),
    })
  })

  test('a response for another key is ignored', () => {
    const loading = load<number>('board-2')
    expect(settleFor(loading, 'board-1', Result.succeed(3))).toBe(loading)
  })

  test('a response that arrives when nothing is loading is ignored', () => {
    const loaded = settleFor(
      load<number>('board-1'),
      'board-1',
      Result.succeed(3),
    )
    expect(settleFor(loaded, 'board-1', Result.succeed(4))).toBe(loaded)
  })

  test('mapData changes the loaded data and keeps the key', () => {
    const loaded = settleFor(
      load<number>('board-1'),
      'board-1',
      Result.succeed(3),
    )
    expect(mapData(loaded, count => count + 1)).toEqual({
      maybeKey: Option.some('board-1'),
      data: AsyncData.Success({ data: 4 }),
    })
  })

  test('failedKey is the key of a failed load only', () => {
    const failed = settleFor(
      load<number>('board-1'),
      'board-1',
      Result.fail(ApiError.ServerError()),
    )
    expect(failedKey(failed)).toEqual(Option.some('board-1'))
    expect(failedKey(load<number>('board-1'))).toEqual(Option.none())
  })

  test('getData is the loaded data, if any', () => {
    const loaded = settleFor(
      load<number>('board-1'),
      'board-1',
      Result.succeed(3),
    )
    expect(getData(loaded)).toEqual(Option.some(3))
    expect(getData(load<number>('board-1'))).toEqual(Option.none())
  })
})
