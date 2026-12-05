import { Schema } from 'effect'
import { defineTaggedUnion, taggedStruct } from 'foldkit/schema'

import { ApiError } from '../../api/client'
import { Board } from '../../api/generated'
import { Session } from '../../domain/session'
import { SignedInRoute } from '../../route'
import * as BoardPage from './board'

// MODEL

export const BoardList = defineTaggedUnion({
  NotAsked: {},
  Loading: {},
  Failed: { error: ApiError },
  Loaded: { boards: Schema.Array(Board) },
})
export type BoardList = typeof BoardList.Type

export const Model = taggedStruct('SignedIn', {
  route: SignedInRoute,
  session: Session,
  boardList: BoardList,
  boardPage: BoardPage.Model,
})
export type Model = typeof Model.Type

// INIT

export const init = (route: SignedInRoute, session: Session): Model =>
  Model({
    route,
    session,
    boardList: BoardList.NotAsked(),
    boardPage: BoardPage.init(),
  })
