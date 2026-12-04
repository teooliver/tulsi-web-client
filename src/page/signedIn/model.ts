import { Schema } from 'effect'
import { defineTaggedUnion, taggedStruct } from 'foldkit/schema'

import { ApiError } from '../../api/client'
import { Board } from '../../api/generated'
import { BoardColumn } from '../../domain/board'
import { Session } from '../../domain/session'
import { SignedInRoute } from '../../route'

// MODEL

export const BoardList = defineTaggedUnion({
  NotAsked: {},
  Loading: {},
  Failed: { error: ApiError },
  Loaded: { boards: Schema.Array(Board) },
})
export type BoardList = typeof BoardList.Type

export const BoardDetail = defineTaggedUnion({
  NotAsked: {},
  Loading: {},
  Failed: { error: ApiError },
  Loaded: { board: Board, boardColumns: Schema.Array(BoardColumn) },
})
export type BoardDetail = typeof BoardDetail.Type

export const Model = taggedStruct('SignedIn', {
  route: SignedInRoute,
  session: Session,
  boardList: BoardList,
  boardDetail: BoardDetail,
})
export type Model = typeof Model.Type

// INIT

export const init = (route: SignedInRoute, session: Session): Model =>
  Model({
    route,
    session,
    boardList: BoardList.NotAsked(),
    boardDetail: BoardDetail.NotAsked(),
  })
