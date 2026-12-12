import { given, message, model, story } from 'foldkit/story'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../../../api/client'
import { adaSession, roadmap, toDo } from '../../../testing/fixture'
import * as RemoteData from '../../../ui/remoteData'
import { Message } from './message'
import { init } from './model'
import { load, retry, update } from './update'

const loadingRoadmap = load(roadmap.id, adaSession.token).model

describe('loading a Board', () => {
  test('fetches the Board with its Columns and Tasks', () => {
    const load_ = load(roadmap.id, adaSession.token)
    expect(load_.model).toEqual(RemoteData.load(roadmap.id))
    expect(load_.commands?.map(command => command.args)).toEqual([
      { token: adaSession.token, boardId: roadmap.id },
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
        expect(model).toEqual(
          RemoteData.loaded(roadmap.id, {
            board: roadmap,
            boardColumns: [toDo],
          }),
        )
      }),
    )
  })

  test('ignores a Board that arrives after another Board was asked for', () => {
    story(
      update,
      given(load('another-board', adaSession.token).model),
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
        expect(model).toEqual(RemoteData.load('another-board'))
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
    const retry_ = retry(
      RemoteData.failed(roadmap.id, ApiError.ServerError()),
      adaSession.token,
    )
    expect(retry_.model).toEqual(RemoteData.load(roadmap.id))
    expect(retry_.commands?.map(command => command.args)).toEqual([
      { token: adaSession.token, boardId: roadmap.id },
    ])
  })

  test('retry does nothing unless a fetch failed', () => {
    expect(retry(init(), adaSession.token)).toEqual({ model: init() })
    expect(retry(loadingRoadmap, adaSession.token)).toEqual({
      model: loadingRoadmap,
    })
  })
})
